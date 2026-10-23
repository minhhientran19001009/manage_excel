from celery import shared_task
import time
from .models import Campaign, CampaignForm
from .google_services import create_drive_folder, create_google_sheet

@shared_task
def create_campaign_drive_folder_task(campaign_id):
    """
    Tác vụ chạy ngầm tạo thư mục đợt báo cáo trên Google Drive.
    Tự động cấp quyền cho Admin phụ tạo đợt (nếu có email).
    """
    try:
        from .google_services import share_drive_object
        campaign = Campaign.objects.select_related("created_by").get(id=campaign_id)
        if not campaign.drive_folder_id:
            folder_id = create_drive_folder(campaign.title)
            if folder_id:
                campaign.drive_folder_id = folder_id
                campaign.save()
                print(f"[CELERY TASK] Successfully created Drive folder for Campaign '{campaign.title}' (ID: {folder_id})")
                
                # Cấp quyền cho Admin phụ tạo đợt
                if campaign.created_by and campaign.created_by.email:
                    try:
                        share_drive_object(folder_id, email=campaign.created_by.email, role="writer", perm_type="user")
                    except Exception as pe:
                        print(f"[CELERY TASK] Error sharing folder with creator {campaign.created_by.email}: {pe}")
    except Exception as e:
        print(f"[CELERY TASK] Error creating Drive folder for Campaign {campaign_id}: {e}")

@shared_task
def create_campaign_form_sheet_task(campaign_form_id):
    """
    Tác vụ chạy ngầm tạo Google Sheet cho biểu mẫu trong đợt báo cáo.
    Tự động cấp quyền cho Admin phụ tạo đợt (nếu có email).
    """
    try:
        from .google_services import share_drive_object
        campaign_form = CampaignForm.objects.select_related("campaign__created_by").get(id=campaign_form_id)
        campaign = campaign_form.campaign
        
        # Chờ tối đa 10 giây nếu thư mục cha của chiến dịch đang được tạo ở task khác
        for _ in range(5):
            if campaign.drive_folder_id:
                break
            time.sleep(2)
            campaign.refresh_from_db()
            
        # Tự động sửa lỗi: Nếu Campaign chưa có thư mục Drive, tạo ngay lập tức
        if not campaign.drive_folder_id:
            print(f"[TASK] Campaign '{campaign.title}' does not have a Drive folder. Creating one now...")
            folder_id = create_drive_folder(campaign.title)
            if folder_id:
                campaign.drive_folder_id = folder_id
                campaign.save()
                campaign.refresh_from_db()
                if campaign.created_by and campaign.created_by.email:
                    try:
                        share_drive_object(folder_id, email=campaign.created_by.email, role="writer", perm_type="user")
                    except Exception as pe:
                        print(f"[TASK] Error sharing folder with creator: {pe}")

        if campaign.drive_folder_id and not campaign_form.spreadsheet_id:
            headers = [field.label for field in campaign_form.form_template.fields.all()]
            spreadsheet_id = create_google_sheet(
                name=f"{campaign_form.form_template.title} - {campaign.title}",
                parent_folder_id=campaign.drive_folder_id,
                headers=headers
            )
            if spreadsheet_id:
                campaign_form.spreadsheet_id = spreadsheet_id
                campaign_form.save()
                print(f"[TASK] Successfully created spreadsheet for CampaignForm {campaign_form.id} (ID: {spreadsheet_id})")
                
                # Cấp quyền cho Admin phụ tạo đợt
                if campaign.created_by and campaign.created_by.email:
                    try:
                        share_drive_object(spreadsheet_id, email=campaign.created_by.email, role="writer", perm_type="user")
                    except Exception as pe:
                        print(f"[TASK] Error sharing sheet with creator: {pe}")
    except Exception as e:
        print(f"[TASK] Error creating spreadsheet for CampaignForm {campaign_form_id}: {e}")


@shared_task
def sync_data_to_google_sheet_task(spreadsheet_id, campaign_form_id):
    """
    Tác vụ chạy ngầm gộp dữ liệu và đồng bộ ghi đè lên Google Sheet.
    """
    try:
        from .google_services import sync_data_to_google_sheet
        print(f"[CELERY TASK] Starting background sync for CampaignForm {campaign_form_id} to Sheet {spreadsheet_id}")
        success = sync_data_to_google_sheet(spreadsheet_id, campaign_form_id)
        if success:
            print(f"[CELERY TASK] Successfully synced CampaignForm {campaign_form_id}")
        else:
            print(f"[CELERY TASK] Failed to sync CampaignForm {campaign_form_id}")
        return success
    except Exception as e:
        print(f"[CELERY TASK] Error in sync task for CampaignForm {campaign_form_id}: {e}")
        return False


@shared_task
def sync_campaign_form_permissions_task(campaign_form_id):
    """
    Tác vụ chạy ngầm phân quyền Google Drive cho tất cả cán bộ được phân công trong CampaignForm:
    - Quét danh sách quyền hiện tại trên Google Sheet 1 lần duy nhất.
    - Cấp quyền cho email các cán bộ được gán và cập nhật drive_permission_status.
    - Thu hồi quyền của các email không còn trong danh sách phân công (bảo vệ quyền Admin chính và Admin phụ tạo đợt).
    """
    try:
        from .models import CampaignForm, CampaignFormAssignment
        from .google_services import get_google_services, share_drive_object
        from apps.core.google_runtime import get_runtime_google_config

        campaign_form = CampaignForm.objects.select_related("campaign__created_by").get(id=campaign_form_id)
        spreadsheet_id = campaign_form.spreadsheet_id
        if not spreadsheet_id:
            print(f"[PERMISSION TASK] CampaignForm {campaign_form_id} has no spreadsheet_id, skipping.")
            return True

        assignments = campaign_form.assignments.select_related("user").all()
        drive_service, _ = get_google_services()
        
        # 1. Lấy danh sách quyền hiện có trên Google Sheet
        existing_perms_map = {}
        if drive_service:
            try:
                perms_list = drive_service.permissions().list(
                    fileId=spreadsheet_id,
                    fields="permissions(id, emailAddress, role, type)"
                ).execute().get("permissions", [])
                for p in perms_list:
                    if p.get("emailAddress"):
                        existing_perms_map[p["emailAddress"].lower()] = p
            except Exception as e:
                print(f"[PERMISSION TASK] Error listing existing perms for sheet {spreadsheet_id}: {e}")

        assigned_emails = set()
        admin_share_email = get_runtime_google_config().admin_email
        creator_email = (campaign_form.campaign.created_by.email or "").strip().lower() if campaign_form.campaign.created_by else ""

        # Đảm bảo creator luôn có quyền writer
        if creator_email:
            assigned_emails.add(creator_email)
            try:
                share_drive_object(spreadsheet_id, email=creator_email, role="writer", perm_type="user")
            except Exception as pe:
                print(f"[PERMISSION TASK] Error granting permission to creator {creator_email}: {pe}")

        # 2. Xử lý cấp quyền cho từng cán bộ
        for asm in assignments:
            user = asm.user
            email = (user.email or "").strip().lower()

            if not email:
                asm.drive_permission_status = "FAILED"
                asm.drive_permission_error = "Tài khoản cán bộ chưa có địa chỉ Email"
                asm.save(update_fields=["drive_permission_status", "drive_permission_error"])
                continue

            assigned_emails.add(email)
            target_role = "reader" if asm.status in ["SUBMITTED", "APPROVED", "UNCOMPLETED"] else "writer"

            # Cấp quyền Google Drive
            try:
                success = share_drive_object(spreadsheet_id, email=email, role=target_role, perm_type="user")
                if success:
                    asm.drive_permission_status = "GRANTED"
                    asm.drive_permission_error = None
                else:
                    asm.drive_permission_status = "FAILED"
                    asm.drive_permission_error = "Email này chưa đăng ký hoặc không tồn tại tài khoản Google"
                
                # Tự động tạo Sheet con (Tab) riêng và thiết lập khóa bảo vệ (Protected Sheet) cho cán bộ
                tab_id, tab_name = None, None
                try:
                    from .google_services import setup_user_sheet_tab
                    tab_id, tab_name = setup_user_sheet_tab(
                        spreadsheet_id=spreadsheet_id,
                        user=user,
                        admin_email=admin_share_email,
                        creator_email=creator_email
                    )
                    if tab_id is not None:
                        asm.sheet_tab_id = tab_id
                        asm.sheet_tab_name = tab_name
                except Exception as tab_err:
                    print(f"[PERMISSION TASK] Error setting up user sheet tab for {user.username}: {tab_err}")

                if success:
                    if asm.sheet_tab_id is not None:
                        asm.drive_permission_status = "GRANTED"
                        asm.drive_permission_error = None
                    else:
                        # Quyền Drive đã cấp nhưng tab chưa tạo xong (ví dụ do mạng timeout) -> giữ PENDING để quét tạo bù
                        asm.drive_permission_status = "PENDING"
                        asm.drive_permission_error = "Đang tạo Sheet con riêng..."
                else:
                    asm.drive_permission_status = "FAILED"
                    asm.drive_permission_error = "Email này chưa đăng ký hoặc không tồn tại tài khoản Google"

                asm.save(update_fields=["drive_permission_status", "drive_permission_error", "sheet_tab_id", "sheet_tab_name"])
            except Exception as e:
                asm.drive_permission_status = "FAILED"
                asm.drive_permission_error = "Email này chưa đăng ký hoặc không tồn tại tài khoản Google"
                asm.save(update_fields=["drive_permission_status", "drive_permission_error"])

        # 3. Thu hồi quyền của các email người dùng cũ không còn được phân công (tránh xóa nhầm Admin, Creator hoặc Service Account)
        if drive_service and existing_perms_map:
            for p_email, p_data in existing_perms_map.items():
                if p_data.get("type") == "user" and p_email not in assigned_emails:
                    if admin_share_email and p_email == admin_share_email:
                        continue  # Giữ nguyên quyền của Admin chính
                    if creator_email and p_email == creator_email:
                        continue  # Giữ nguyên quyền của Admin phụ tạo đợt
                    if "gserviceaccount.com" in p_email:
                        continue  # Không bao giờ xóa Service Account Robot
                    try:
                        drive_service.permissions().delete(
                            fileId=spreadsheet_id,
                            permissionId=p_data["id"]
                        ).execute()
                        print(f"[PERMISSION TASK] Revoked unassigned permission for {p_email} on sheet {spreadsheet_id}")
                    except Exception as rev_err:
                        print(f"[PERMISSION TASK] Error revoking permission for {p_email}: {rev_err}")

        print(f"[PERMISSION TASK] Finished syncing permissions for CampaignForm {campaign_form_id}")
        return True
    except Exception as e:
        print(f"[PERMISSION TASK] Critical error syncing permissions for CampaignForm {campaign_form_id}: {e}")
        return False
