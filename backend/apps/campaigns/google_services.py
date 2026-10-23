import os
import json
import urllib.request
import urllib.error
from apps.core.google_runtime import (
    build_google_services,
    call_apps_script,
    get_runtime_google_config,
)

def call_gas_api(action, *, raise_errors=False, timeout=None, **kwargs):
    """
    Gọi Google Apps Script Web App API làm proxy để tạo thư mục, tệp và đồng bộ dữ liệu.
    """
    return call_apps_script(
        action,
        raise_errors=raise_errors,
        timeout=timeout,
        **kwargs,
    )

def get_google_services():
    """
    Khởi tạo và trả về Google Drive API và Google Sheets API clients.
    Nếu không có file credentials hoặc lỗi, trả về (None, None).
    """
    try:
        services = build_google_services()
        if not services[0]:
            print('[GOOGLE SERVICE] Service Account chưa được cấu hình. Running in Mock Mode.')
        return services
    except Exception as e:
        print(f"[GOOGLE SERVICE] Error initializing Google API clients: {e}. Running in Mock Mode.")
        return None, None


def share_drive_object(file_id, email=None, role="writer", perm_type="user", send_notification_email=False):
    """
    Chia sẻ tệp hoặc thư mục Google Drive.
    - Mặc định perm_type="user", phân quyền chính xác theo email của cán bộ.
    - role: "writer" (Chỉnh sửa) hoặc "reader" (Chỉ xem).
    - Tự động kiểm tra nếu email đã có permission thì cập nhật role thay vì tạo trùng lặp.
    """
    if not file_id:
        return False

    drive_service, _ = get_google_services()
    if not drive_service:
        print(f"[MOCK GOOGLE SERVICE] Shared file/folder ID {file_id} to {email or perm_type} as {role}")
        return True

    try:
        # Nếu là perm_type="user" và có email
        if perm_type == "user" and email:
            email_lower = email.strip().lower()
            existing_perms = drive_service.permissions().list(
                fileId=file_id,
                fields="permissions(id, emailAddress, role, type)"
            ).execute().get("permissions", [])

            for p in existing_perms:
                p_email = (p.get("emailAddress") or "").lower()
                if p_email == email_lower:
                    # An owner already has every capability requested here.
                    # Google Drive rejects attempts to downgrade owner to writer.
                    if p.get("role") == "owner":
                        return True
                    if p.get("role") != role:
                        drive_service.permissions().update(
                            fileId=file_id,
                            permissionId=p["id"],
                            body={"role": role}
                        ).execute()
                        print(f"[GOOGLE SERVICE] Updated permission for {email_lower} on file {file_id} to role: {role}")
                    return True

            # Tạo mới permission cho email
            permission_data = {
                "type": "user",
                "role": role,
                "emailAddress": email_lower
            }
            drive_service.permissions().create(
                fileId=file_id,
                body=permission_data,
                sendNotificationEmail=send_notification_email,
                fields="id"
            ).execute()
            print(f"[GOOGLE SERVICE] Granted {role} permission to {email_lower} on file {file_id}")
            return True

        elif perm_type == "anyone":
            permission_data = {
                "type": "anyone",
                "role": role
            }
            drive_service.permissions().create(
                fileId=file_id,
                body=permission_data,
                fields="id"
            ).execute()
            print(f"[GOOGLE SERVICE] Granted {role} permission to anyone on file {file_id}")
            return True

        return False
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to set permission for file/folder ID {file_id} (email: {email}): {e}")
        return False


def remove_drive_permission(file_id, email):
    """
    Thu hồi (Xóa) quyền truy cập của một địa chỉ email khỏi tệp hoặc thư mục Google Drive.
    """
    if not file_id or not email:
        return False

    drive_service, _ = get_google_services()
    if not drive_service:
        print(f"[MOCK GOOGLE SERVICE] Removed permission of {email} on file/folder ID {file_id}")
        return True

    try:
        email_lower = email.strip().lower()
        existing_perms = drive_service.permissions().list(
            fileId=file_id,
            fields="permissions(id, emailAddress, role, type)"
        ).execute().get("permissions", [])

        for p in existing_perms:
            p_email = (p.get("emailAddress") or "").lower()
            if p_email == email_lower:
                drive_service.permissions().delete(
                    fileId=file_id,
                    permissionId=p["id"]
                ).execute()
                print(f"[GOOGLE SERVICE] Successfully revoked permission of {email_lower} on file {file_id}")
                return True

        return True
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to remove permission of {email} on file {file_id}: {e}")
        return False


def update_drive_user_role(file_id, email, role="reader"):
    """
    Cập nhật quyền của một người dùng trên tệp Google Drive (ví dụ: chuyển từ 'writer' sang 'reader' khi nộp báo cáo).
    """
    return share_drive_object(file_id, email=email, role=role, perm_type="user")


def create_drive_folder(name, parent_id=None):
    """
    Tạo thư mục trên Google Drive (Mặc định Riêng tư - Private).
    """
    runtime = get_runtime_google_config()
    if parent_id is None:
        parent_id = runtime.drive_root_folder_id

    drive_service, _ = get_google_services()
    if not drive_service:
        # Giả lập ID nếu ở chế độ Mock
        mock_id = f"mock_folder_{os.urandom(4).hex()}"
        print(f"[MOCK GOOGLE SERVICE] Created Mock Folder: '{name}' with ID: {mock_id} in parent: {parent_id}")
        share_email = runtime.admin_email
        if share_email:
            share_drive_object(mock_id, email=share_email, role="writer", perm_type="user")
        return mock_id

    try:
        file_metadata = {
            "name": name,
            "mimeType": "application/vnd.google-apps.folder"
        }
        if parent_id:
            file_metadata["parents"] = [parent_id]

        folder = drive_service.files().create(
            body=file_metadata, 
            fields="id"
        ).execute()
        folder_id = folder.get("id")
        print(f"[GOOGLE SERVICE] Created Private Folder: '{name}' with ID: {folder_id} inside parent: {parent_id}")

        # Tự động chia sẻ với email cá nhân của Admin nếu được cấu hình
        share_email = runtime.admin_email
        if share_email and folder_id:
            share_drive_object(folder_id, email=share_email, role="writer", perm_type="user")
            
        return folder_id
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to create folder '{name}': {e}")
        return f"mock_folder_{os.urandom(4).hex()}"


def create_google_sheet(name, parent_folder_id, headers):
    """
    Tạo tệp Google Sheets trong thư mục chỉ định và ghi tiêu đề dòng đầu tiên.
    Mặc định tệp được tạo ở chế độ Riêng tư (Private), chỉ phân quyền khi có cán bộ được giao việc.
    """
    full_headers = list(headers)
    runtime = get_runtime_google_config()

    drive_service, sheets_service = get_google_services()
    if not drive_service or not sheets_service:
        mock_id = f"mock_sheet_{os.urandom(4).hex()}"
        print(f"[MOCK GOOGLE SERVICE] Created Mock Sheet: '{name}' with ID: {mock_id} in parent: {parent_folder_id}")
        share_email = runtime.admin_email
        if share_email:
            share_drive_object(mock_id, email=share_email, role="writer", perm_type="user")
        return mock_id

    try:
        # 1. Tạo tệp Google Sheet trong thư mục cha (Private)
        file_metadata = {
            "name": name,
            "mimeType": "application/vnd.google-apps.spreadsheet",
            "parents": [parent_folder_id]
        }
        spreadsheet = drive_service.files().create(
            body=file_metadata, 
            fields="id"
        ).execute()
        spreadsheet_id = spreadsheet.get("id")
        print(f"[GOOGLE SERVICE] Created Private Google Sheet: '{name}' with ID: {spreadsheet_id}")

        # 2. Ghi tiêu đề cột vào dòng đầu tiên
        body = {
            "values": [full_headers]
        }
        sheets_service.spreadsheets().values().update(
            spreadsheetId=spreadsheet_id,
            range="Sheet1!A1",
            valueInputOption="RAW",
            body=body
        ).execute()
        print(f"[GOOGLE SERVICE] Written headers to Google Sheet ID: {spreadsheet_id}")

        # 3. Tự động chia sẻ với email cá nhân của Admin nếu được cấu hình
        share_email = runtime.admin_email
        if share_email and spreadsheet_id:
            share_drive_object(spreadsheet_id, email=share_email, role="writer", perm_type="user")
            
        return spreadsheet_id
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to create Google Sheet '{name}': {e}")
        return f"mock_sheet_{os.urandom(4).hex()}"


def sync_data_to_google_sheet(spreadsheet_id, campaign_form_id):
    """
    Gộp dữ liệu từ DB PostgreSQL nội bộ và đồng bộ ghi đè lên Google Sheet.
    """
    from .models import CampaignForm
    
    gas_url = get_runtime_google_config().apps_script_url
    
    # Thử qua Google Apps Script trước (nếu được cấu hình và không phải ID giả lập)
    if gas_url and not spreadsheet_id.startswith("mock_"):
        try:
            campaign_form = CampaignForm.objects.get(id=campaign_form_id)
            fields = campaign_form.form_template.fields.all().order_by("order", "id")
            
            headers = [f.label for f in fields]
            field_codes = [f.code for f in fields]
            
            values_to_write = [headers]
            
            assignments = campaign_form.assignments.all()
            for assignment in assignments:
                rows = assignment.rows.all().order_by("row_order", "id")
                for row in rows:
                    data = row.data_jsonb or {}
                    row_values = []
                    for code in field_codes:
                        row_values.append(data.get(code, ""))
                    values_to_write.append(row_values)
            
            res = call_gas_api("sync_data", spreadsheet_id=spreadsheet_id, values=values_to_write)
            if res and res.get("success"):
                print(f"[GAS SERVICE] Successfully synced {len(values_to_write) - 1} rows to Google Sheet ID: {spreadsheet_id}")
                return True
            return False
        except Exception as e:
            print(f"[GAS SERVICE] Failed to sync via GAS: {e}")
            return False

    # Ở chế độ Mock, chỉ in log giả lập và trả về True
    drive_service, sheets_service = get_google_services()
    if not sheets_service or spreadsheet_id.startswith("mock_"):
        print(f"[MOCK GOOGLE SERVICE] Synced data of CampaignForm ID: {campaign_form_id} to Google Sheet ID: {spreadsheet_id}")
        return True

    try:
        campaign_form = CampaignForm.objects.get(id=campaign_form_id)
        fields = campaign_form.form_template.fields.all().order_by("order", "id")
        
        # 1. Chuẩn bị tiêu đề
        headers = [f.label for f in fields]
        field_codes = [f.code for f in fields]

        values_to_write = [headers]

        # 2. Truy vấn dữ liệu từ DB
        assignments = campaign_form.assignments.all()
        for assignment in assignments:
            # Lấy tất cả dòng đã nhập
            rows = assignment.rows.all().order_by("row_order", "id")
            for row in rows:
                data = row.data_jsonb or {}
                row_values = []
                for code in field_codes:
                    row_values.append(data.get(code, ""))
                values_to_write.append(row_values)

        # 3. Ghi đè toàn bộ dữ liệu vào Google Sheet (từ A1)
        body = {
            "values": values_to_write
        }
        
        # Trước khi ghi đè, ta nên xóa (clear) vùng dữ liệu cũ để tránh việc dư thừa dòng khi dữ liệu mới ít hơn
        sheets_service.spreadsheets().values().clear(
            spreadsheetId=spreadsheet_id,
            range="Sheet1!A1:Z1000",
            body={}
        ).execute()

        sheets_service.spreadsheets().values().update(
            spreadsheetId=spreadsheet_id,
            range="Sheet1!A1",
            valueInputOption="RAW",
            body=body
        ).execute()
        
        print(f"[GOOGLE SERVICE] Successfully synced {len(values_to_write) - 1} rows to Google Sheet ID: {spreadsheet_id}")
        return True
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to sync data to Google Sheet ID {spreadsheet_id}: {e}")
        return False


def delete_drive_object(object_id):
    """
    Xóa (hoặc chuyển vào thùng rác) một thư mục hoặc tệp trên Google Drive.
    """
    if not object_id or object_id.startswith("mock_"):
        print(f"[MOCK GOOGLE SERVICE] Deleted mock object: {object_id}")
        return True

    # Thử qua Google Apps Script trước (nếu được cấu hình)
    gas_url = get_runtime_google_config().apps_script_url
    if gas_url:
        try:
            res = call_gas_api("delete_object", id=object_id)
            if res and res.get("success"):
                print(f"[GAS SERVICE] Trashed object ID: {object_id}")
                return True
        except Exception as e:
            print(f"[GAS SERVICE] Failed to delete object {object_id} via GAS: {e}")

    # Fallback về Service Account
    drive_service, _ = get_google_services()
    if not drive_service:
        return False

    try:
        # Move to trash instead of permanent delete for safety
        drive_service.files().update(
            fileId=object_id,
            body={"trashed": True}
        ).execute()
        print(f"[GOOGLE SERVICE] Trashed object ID: {object_id}")
        return True
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to trash object {object_id}: {e}")
import csv
import io
import urllib.request
import re
import unicodedata

def fetch_google_sheet_headers(spreadsheet_id):
    """
    Tự động đọc danh sách tên các cột ở hàng 1 từ tệp Google Sheet.
    Thử bằng Google Sheets API trước, nếu không được thì đọc qua CSV export URL.
    """
    if not spreadsheet_id or str(spreadsheet_id).startswith("mock_"):
        return []

    # Trích xuất ID thuần túy nếu truyền vào toàn bộ URL
    clean_id = str(spreadsheet_id).strip()
    match = re.search(r'/spreadsheets/d/([a-zA-Z0-9-_]+)', clean_id)
    if match:
        clean_id = match.group(1)

    # 1. Thử qua Google Sheets API nếu có credentials
    try:
        _, sheets_service = get_google_services()
        if sheets_service:
            sheet_title = get_first_sheet_title(sheets_service, clean_id)
            result = sheets_service.spreadsheets().values().get(
                spreadsheetId=clean_id,
                range=_sheet_range(sheet_title, "1:1")
            ).execute()
            values = result.get("values", [])
            if values and len(values) > 0:
                headers = [str(c).strip() for c in values[0] if c is not None and str(c).strip() != ""]
                if headers:
                    return headers
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to fetch headers via Sheets API: {e}")

    # 2. Thử qua URL CSV Export công khai
    try:
        csv_url = f"https://docs.google.com/spreadsheets/d/{clean_id}/export?format=csv"
        req = urllib.request.Request(
            csv_url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            csv_text = response.read().decode("utf-8-sig", errors="ignore")
            reader = csv.reader(io.StringIO(csv_text))
            for row in reader:
                if row:
                    headers = [c.strip() for c in row if c and c.strip() != ""]
                    if headers:
                        return headers
                break
    except Exception as e:
        print(f"[GOOGLE SERVICE] Failed to fetch headers via CSV export: {e}")

    return []


def sync_template_fields_from_sheet(form_template, spreadsheet_id):
    """
    Đọc các tên cột từ tệp Google Sheet và tự động khởi tạo/cập nhật FormField cho FormTemplate.
    """
    if not spreadsheet_id or not form_template:
        return False

    headers = fetch_google_sheet_headers(spreadsheet_id)
    if not headers:
        return False

    from apps.form_templates.models import FormField

    def slugify(text):
        normalized = unicodedata.normalize('NFKD', text)
        without_diacritics = "".join([c for c in normalized if not unicodedata.combining(c)])
        without_diacritics = without_diacritics.replace('đ', 'd').replace('Đ', 'D')
        slug = re.sub(r'[^a-z0-9_]', '_', without_diacritics.lower().strip()).strip('_')
        return slug or 'col'

    # Xóa các cột cũ nếu có
    form_template.fields.all().delete()

    created_fields = []
    for idx, header_label in enumerate(headers, start=1):
        # Bỏ qua cột STT ở đầu nếu có
        if idx == 1 and header_label.lower() in ["stt", "số thứ tự", "sothutu", "so thu tu", "stt."]:
            continue

        # Bỏ qua các cột Đơn vị và Người báo cáo vì đây là các cột hệ thống tự động chèn và quản lý
        label_lower = header_label.lower().strip()
        if any(k in label_lower for k in [
            "đơn vị", "don vi", "địa phương", "dia phuong", 
            "người báo cáo", "nguoi bao cao", "cán bộ", "can bo", 
            "người lập biểu", "nguoi lap bieu"
        ]):
            continue

        col_code = slugify(header_label)
        existing_codes = [f.code for f in created_fields]
        orig_code = col_code
        c_count = 1
        while col_code in existing_codes:
            col_code = f"{orig_code}_{c_count}"
            c_count += 1

        field = FormField.objects.create(
            template=form_template,
            label=header_label,
            code=col_code,
            field_type='TEXT',
            required=False,
            order=len(created_fields) + 1
        )
        created_fields.append(field)

    print(f"[GOOGLE SERVICE] Successfully synced {len(created_fields)} fields from Google Sheet to FormTemplate ID {form_template.id}")
    return True


def _sheet_col_letter(index):
    result = ""
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        result = chr(65 + rem) + result
    return result


def _quote_sheet_title(title):
    return f"'{str(title).replace(chr(39), chr(39) + chr(39))}'"


def _sheet_range(sheet_title, cell_range):
    return f"{_quote_sheet_title(sheet_title)}!{cell_range}"


def get_first_sheet_title(sheets_service, spreadsheet_id):
    metadata = sheets_service.spreadsheets().get(
        spreadsheetId=spreadsheet_id,
        fields="sheets(properties(title,index))"
    ).execute()
    sheets = metadata.get("sheets", [])
    if not sheets:
        return "Sheet1"
    first_sheet = sorted(sheets, key=lambda s: s.get("properties", {}).get("index", 0))[0]
    return first_sheet.get("properties", {}).get("title") or "Sheet1"


def _is_system_column_header(header):
    h_lower = str(header or "").lower().strip()
    if any(k in h_lower for k in ["đơn vị", "don vi", "địa phương", "dia phuong"]):
        return "org"
    if any(k in h_lower for k in ["người báo cáo", "nguoi bao cao", "cán bộ", "can bo"]):
        return "reporter"
    return ""


def _row_has_user_data(row, org_col_idx, rep_col_idx):
    system_indices = {idx for idx in [org_col_idx, rep_col_idx] if idx != -1}
    for idx, value in enumerate(row):
        if idx in system_indices:
            continue
        if str(value or "").strip():
            return True
    return False


def ensure_assignment_system_columns(sheets_service, spreadsheet_id, sheet_title, values, assignment):
    return values


def pull_data_from_google_sheet_to_db(assignment):
    """
    Kéo dữ liệu từ Google Sheet về DB PostgreSQL của assignment tương ứng.
    Nhận diện các dòng dữ liệu thuộc về Đơn vị hoặc Người báo cáo của assignment này để lưu trữ.
    """
    from .models import CampaignFormAssignment
    from apps.submissions.models import SubmissionRow
    from django.db import transaction
    import uuid

    spreadsheet_id = assignment.campaign_form.spreadsheet_id
    if not spreadsheet_id or spreadsheet_id.startswith("mock_"):
        return False

    clean_id = str(spreadsheet_id).strip()
    match = re.search(r'/spreadsheets/d/([a-zA-Z0-9-_]+)', clean_id)
    if match:
        clean_id = match.group(1)

    try:
        # 1. Đọc toàn bộ dữ liệu từ Sheet
        _, sheets_service = get_google_services()
        if not sheets_service:
            return False
        sheet_title = getattr(assignment, 'sheet_tab_name', None) or get_first_sheet_title(sheets_service, clean_id)

        result = sheets_service.spreadsheets().values().get(
            spreadsheetId=clean_id,
            range=_sheet_range(sheet_title, "A1:Z1000")
        ).execute()

        values = result.get("values", [])
        if not values or len(values) < 2:
            return False

        values = ensure_assignment_system_columns(sheets_service, clean_id, sheet_title, values, assignment)
        if not values or len(values) < 2:
            return False

        headers = [str(h).strip() for h in values[0]]
        rows_data = values[1:]

        # Tìm vị trí cột Đơn vị và cột Người báo cáo để đối khớp
        org_col_idx = -1
        rep_col_idx = -1
        for idx, h in enumerate(headers):
            h_lower = h.lower().strip()
            if any(k in h_lower for k in ["đơn vị", "don vi", "địa phương", "dia phuong"]):
                org_col_idx = idx
            if any(k in h_lower for k in ["người báo cáo", "nguoi bao cao", "cán bộ", "can bo"]):
                rep_col_idx = idx

        target_org = assignment.user.organization.name if assignment.user.organization else "N/A"
        target_rep = f"{assignment.user.first_name} {assignment.user.last_name}".strip() or assignment.user.username

        # Lấy danh sách các trường (fields) của form template
        template = assignment.campaign_form.form_template
        fields = template.fields.all().order_by("order", "id")
        filtered_fields = [f for f in fields if f.code.lower() != 'stt' and f.label.strip().lower() not in ["stt", "số thứ tự", "sothutu", "so thu tu", "số tt", "stt."]]

        # Tìm vị trí tương ứng của từng field trong header của sheet
        field_indices = {}
        for f in filtered_fields:
            for idx, h in enumerate(headers):
                if h.strip().lower() == f.label.strip().lower():
                    field_indices[f.code] = idx
                    break

        # Lọc các dòng thuộc về Cán bộ/Đơn vị đang thực hiện
        matching_rows = []
        for r_data in rows_data:
            r_padded = r_data + [""] * (len(headers) - len(r_data))
            
            is_match = False
            if org_col_idx != -1 and rep_col_idx != -1:
                org_val = r_padded[org_col_idx].strip()
                rep_val = r_padded[rep_col_idx].strip()
                if org_val.lower() == target_org.lower() or rep_val.lower() == target_rep.lower():
                    is_match = True
            elif org_col_idx != -1:
                org_val = r_padded[org_col_idx].strip()
                if org_val.lower() == target_org.lower():
                    is_match = True
            elif rep_col_idx != -1:
                rep_val = r_padded[rep_col_idx].strip()
                if rep_val.lower() == target_rep.lower():
                    is_match = True
            else:
                is_match = True

            if is_match:
                row_json = {}
                for f_code, idx in field_indices.items():
                    if idx < len(r_padded):
                        row_json[f_code] = r_padded[idx].strip()
                if not any(str(value or "").strip() for value in row_json.values()):
                    continue
                matching_rows.append(row_json)

        # 2. Lưu dữ liệu đã lọc vào PostgreSQL
        with transaction.atomic():
            # Xóa các hàng cũ trước khi nạp mới
            assignment.rows.all().delete()
            for idx, row_json in enumerate(matching_rows):
                SubmissionRow.objects.create(
                    assignment=assignment,
                    row_uuid=str(uuid.uuid4()),
                    row_order=idx,
                    data_jsonb=row_json
                )
        print(f"[GOOGLE SERVICE] Pulled {len(matching_rows)} rows from Google Sheet to PostgreSQL for assignment {assignment.id}")
        return len(matching_rows)
    except Exception as e:
        print(f"[GOOGLE SERVICE] Error pulling Google Sheet data to DB: {e}")
        return False


def sanitize_sheet_name(name):
    """
    Chuẩn hóa tên trang tính theo quy định của Google Sheets:
    - Không chứa ký tự đặc biệt: * ? : / \ [ ] '
    - Độ dài không vượt quá 100 ký tự.
    - Không để trống.
    """
    import re
    if not name:
        return "Can_bo"
    # Thay thế các ký tự bị cấm bởi khoảng trắng hoặc dấu gạch ngang
    sanitized = re.sub(r"[*?:/\\\[\]']", "-", str(name).strip())
    # Rút gọn khoảng trắng thừa
    sanitized = re.sub(r"\s+", " ", sanitized).strip()
    if len(sanitized) > 95:
        sanitized = sanitized[:95]
    return sanitized or "Can_bo"


def setup_user_sheet_tab(spreadsheet_id, user, admin_email=None, creator_email=None):
    """
    Tự động tạo Sheet con (Tab) riêng cho cán bộ và thiết lập khóa bảo vệ (Protected Sheet):
    1. Đọc metadata để lấy template sheet (sheet đầu tiên).
    2. Tạo tên Tab dựa trên: [Họ và tên hoặc Username] - [Đơn vị].
    3. Kiểm tra nếu Tab đã tồn tại thì lấy sheet_id, nếu chưa có thì gọi duplicateSheet.
    4. Thiết lập addProtectedRange để khóa Tab đó, chỉ cấp quyền chỉnh sửa cho:
       user.email, admin_email, creator_email.
    5. Khóa bảo vệ cả Tab mẫu gốc (Template Sheet) chỉ cho Admin / Creator chỉnh sửa.
    Trả về: (sheet_tab_id, sheet_tab_name) hoặc (None, None).
    """
    if not spreadsheet_id:
        return None, None

    user_name = f"{user.first_name} {user.last_name}".strip() or user.username
    org_name = user.organization.name if getattr(user, 'organization', None) else ""
    raw_title = f"{user_name} - {org_name}" if org_name else user_name
    desired_sheet_name = sanitize_sheet_name(raw_title)

    drive_service, sheets_service = get_google_services()
    if not sheets_service:
        # Chế độ Mock Mode
        mock_tab_id = int(os.urandom(4).hex(), 16) % 1000000000
        print(f"[MOCK GOOGLE SERVICE] Created Mock Sheet Tab '{desired_sheet_name}' (ID: {mock_tab_id}) in Spreadsheet {spreadsheet_id}")
        return mock_tab_id, desired_sheet_name

    try:
        # 1. Lấy thông tin hiện tại của spreadsheet
        spreadsheet = sheets_service.spreadsheets().get(
            spreadsheetId=spreadsheet_id,
            fields="sheets(properties(sheetId,title,index),protectedRanges)"
        ).execute()

        sheets = spreadsheet.get("sheets", [])
        if not sheets:
            print(f"[GOOGLE SERVICE] Spreadsheet {spreadsheet_id} has no sheets!")
            return None, None

        template_sheet = sheets[0]
        template_sheet_id = template_sheet["properties"]["sheetId"]
        template_sheet_title = template_sheet["properties"]["title"]

        # 2. Kiểm tra xem Tab cho cán bộ này đã tồn tại chưa
        existing_sheet = None
        for s in sheets:
            if s["properties"]["title"].lower() == desired_sheet_name.lower():
                existing_sheet = s
                break

        target_sheet_id = None
        target_sheet_name = desired_sheet_name

        if existing_sheet:
            target_sheet_id = existing_sheet["properties"]["sheetId"]
            target_sheet_name = existing_sheet["properties"]["title"]
            print(f"[GOOGLE SERVICE] Tab '{target_sheet_name}' already exists (ID: {target_sheet_id})")
        else:
            # 3. Nhân bản từ Template Sheet (có cơ chế Retry 3 lần chống timeout mạng)
            dup_request = {
                "duplicateSheet": {
                    "sourceSheetId": template_sheet_id,
                    "insertSheetIndex": len(sheets),
                    "newSheetName": desired_sheet_name
                }
            }
            res = None
            for attempt in range(3):
                try:
                    res = sheets_service.spreadsheets().batchUpdate(
                        spreadsheetId=spreadsheet_id,
                        body={"requests": [dup_request]}
                    ).execute()
                    break
                except Exception as dup_err:
                    print(f"[GOOGLE SERVICE] duplicateSheet attempt {attempt+1} failed for '{desired_sheet_name}': {dup_err}")
                    if attempt < 2:
                        import time
                        time.sleep(2)

            replies = res.get("replies", []) if res else []
            if replies and "duplicateSheet" in replies[0]:
                target_sheet_id = replies[0]["duplicateSheet"]["properties"]["sheetId"]
                target_sheet_name = replies[0]["duplicateSheet"]["properties"]["title"]
                print(f"[GOOGLE SERVICE] Successfully duplicated tab '{target_sheet_name}' (ID: {target_sheet_id})")
            else:
                print(f"[GOOGLE SERVICE] Duplicate sheet failed for '{desired_sheet_name}'")
                return None, None

        # 4. Lấy danh sách các email đã được cấp quyền thực tế trên Google Drive (để tránh lỗi 400 Invalid user)
        valid_drive_emails = set()
        if drive_service:
            try:
                perms_list = drive_service.permissions().list(
                    fileId=spreadsheet_id,
                    fields="permissions(emailAddress)"
                ).execute().get("permissions", [])
                for p in perms_list:
                    if p.get("emailAddress"):
                        valid_drive_emails.add(p["emailAddress"].strip().lower())
            except Exception as de:
                print(f"[GOOGLE SERVICE] Error getting valid drive emails: {de}")

        # Lấy email của Service Account đang gọi API
        runtime = get_runtime_google_config()
        sa_email = (
            (runtime.service_account_info or {}).get('client_email', '').strip().lower()
        )

        # Lọc danh sách editor hợp lệ cho Tab của cán bộ
        user_email = (user.email or "").strip().lower()
        candidate_emails = set()
        
        # BẮT BUỘC: Service account gọi API phải có tên trong editors.users
        if sa_email:
            candidate_emails.add(sa_email)

        if user_email and not user_email.endswith("@example.com"):
            # Nếu có danh sách valid_drive_emails thì kiểm tra, nếu không thì cứ thử email này
            if not valid_drive_emails or user_email in valid_drive_emails:
                candidate_emails.add(user_email)

        for e in [admin_email, creator_email]:
            if e and not e.endswith("@example.com"):
                e_clean = e.strip().lower()
                if not valid_drive_emails or e_clean in valid_drive_emails:
                    candidate_emails.add(e_clean)

        editor_list = list(candidate_emails)

        # Kiểm tra xem target_sheet_id đã có protected range nào chưa
        already_protected = False
        if existing_sheet and "protectedRanges" in existing_sheet:
            for pr in existing_sheet["protectedRanges"]:
                if pr.get("range", {}).get("sheetId") == target_sheet_id:
                    already_protected = True
                    break

        if not already_protected and editor_list:
            try:
                protect_tab_body = {
                    "requests": [{
                        "addProtectedRange": {
                            "protectedRange": {
                                "range": {
                                    "sheetId": target_sheet_id
                                },
                                "description": f"Chỉ cho phép cán bộ {user_name} và Admin chỉnh sửa",
                                "warningOnly": False,
                                "requestingUserCanEdit": True,
                                "editors": {
                                    "users": editor_list
                                }
                            }
                        }
                    }]
                }
                sheets_service.spreadsheets().batchUpdate(
                    spreadsheetId=spreadsheet_id,
                    body=protect_tab_body
                ).execute()
                print(f"[GOOGLE SERVICE] Successfully protected Tab '{target_sheet_name}' for editors: {editor_list}")
            except Exception as pe:
                print(f"[GOOGLE SERVICE] Warning: could not protect tab '{target_sheet_name}' with editors {editor_list}: {pe}")

        # 5. Khóa bảo vệ Tab Mẫu gốc (Template Sheet) để cán bộ không vào sửa đè form mẫu
        admin_valid_editors = set()
        if sa_email:
            admin_valid_editors.add(sa_email)
        for e in [admin_email, creator_email]:
            if e and not e.endswith("@example.com"):
                e_clean = e.strip().lower()
                if not valid_drive_emails or e_clean in valid_drive_emails:
                    admin_valid_editors.add(e_clean)

        admin_valid_list = list(admin_valid_editors)
        template_protected = False
        if "protectedRanges" in template_sheet:
            for pr in template_sheet["protectedRanges"]:
                if pr.get("range", {}).get("sheetId") == template_sheet_id:
                    template_protected = True
                    break

        if not template_protected and admin_valid_list:
            try:
                protect_template_body = {
                    "requests": [{
                        "addProtectedRange": {
                            "protectedRange": {
                                "range": {
                                    "sheetId": template_sheet_id
                                },
                                "description": "Tab Mẫu biểu gốc (Chỉ Admin được chỉnh sửa)",
                                "warningOnly": False,
                                "requestingUserCanEdit": True,
                                "editors": {
                                    "users": admin_valid_list
                                }
                            }
                        }
                    }]
                }
                sheets_service.spreadsheets().batchUpdate(
                    spreadsheetId=spreadsheet_id,
                    body=protect_template_body
                ).execute()
                print(f"[GOOGLE SERVICE] Successfully protected Template Tab (ID: {template_sheet_id})")
            except Exception as tpe:
                print(f"[GOOGLE SERVICE] Warning: could not protect template tab: {tpe}")

        return target_sheet_id, target_sheet_name

    except Exception as e:
        print(f"[GOOGLE SERVICE] Error setting up user sheet tab for {user_name}: {e}")
        return None, None
