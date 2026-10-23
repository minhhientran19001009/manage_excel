from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser
from django.utils import timezone
from django.db import transaction
from .models import Campaign, CampaignForm, CampaignFormAssignment
from .serializers import CampaignSerializer, CampaignFormSerializer, CampaignFormAssignmentSerializer
from apps.submissions.models import SubmissionRow
from apps.form_templates.models import FormTemplate, FormField
from apps.core.permissions import IsAdminUserRole
from apps.audit.models import AuditLog

from .google_services import sync_data_to_google_sheet, create_drive_folder, create_google_sheet, share_drive_object
from .tasks import create_campaign_drive_folder_task, create_campaign_form_sheet_task, sync_data_to_google_sheet_task
from .services import mark_overdue_assignments

class IsAdminOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return request.user and request.user.is_authenticated
        return request.user and request.user.is_authenticated and request.user.is_staff


class CampaignViewSet(viewsets.ModelViewSet):
    serializer_class = CampaignSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminUserRole]
    search_fields = ["title", "code"]
    filterset_fields = ["is_active"]

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return Campaign.objects.none()
        # Admin phụ chỉ xem và quản lý các đợt báo cáo do chính mình tạo ra
        if getattr(user, 'role', '') == 'SUB_ADMIN' and not user.is_superuser:
            return Campaign.objects.filter(created_by=user).order_by("-created_at")
        # Admin chính và superuser xem toàn bộ các đợt báo cáo trong hệ thống
        return Campaign.objects.all().order_by("-created_at")

    def list(self, request, *args, **kwargs):
        mark_overdue_assignments()
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        mark_overdue_assignments()
        return super().retrieve(request, *args, **kwargs)

    def perform_create(self, serializer):
        # Tự động gán created_by là người dùng hiện tại (Admin chính hoặc Admin phụ)
        campaign = serializer.save(created_by=self.request.user)
        from django.db import transaction
        import threading
        
        transaction.on_commit(lambda: threading.Thread(
            target=create_campaign_drive_folder_task,
            args=[campaign.id]
        ).start())


class CampaignFormViewSet(viewsets.ModelViewSet):
    serializer_class = CampaignFormSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminUserRole]
    filterset_fields = ["campaign"]

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return CampaignForm.objects.none()
        if getattr(user, 'role', '') == 'SUB_ADMIN' and not user.is_superuser:
            return CampaignForm.objects.filter(campaign__created_by=user)
        return CampaignForm.objects.all()

    def perform_create(self, serializer):
        campaign_form = serializer.save()
        if campaign_form.spreadsheet_id:
            try:
                from .google_services import sync_template_fields_from_sheet
                sync_template_fields_from_sheet(campaign_form.form_template, campaign_form.spreadsheet_id)
            except Exception as e:
                print(f"[CAMPAIGN FORM] Error syncing fields from sheet on create: {e}")

        from django.db import transaction
        import threading
        
        transaction.on_commit(lambda: threading.Thread(
            target=create_campaign_form_sheet_task,
            args=[campaign_form.id]
        ).start())

    def perform_update(self, serializer):
        old_sheet_id = serializer.instance.spreadsheet_id
        campaign_form = serializer.save()
        # Chỉ đồng bộ cấu trúc cột khi spreadsheet_id thực sự được thay đổi mới
        if campaign_form.spreadsheet_id and campaign_form.spreadsheet_id != old_sheet_id:
            try:
                from .google_services import sync_template_fields_from_sheet
                sync_template_fields_from_sheet(campaign_form.form_template, campaign_form.spreadsheet_id)
            except Exception as e:
                print(f"[CAMPAIGN FORM] Error syncing fields from sheet on update: {e}")

    @action(detail=True, methods=["get"], permission_classes=[permissions.IsAdminUser])
    def consolidated_data(self, request, pk=None):
        """
        API dành cho Admin: Gộp toàn bộ dữ liệu từ tất cả các đơn vị đã nộp.
        """
        mark_overdue_assignments()
        campaign_form = self.get_object()
        fields = campaign_form.form_template.fields.all().order_by("order", "id")
        
        # Lấy tất cả các assignment của CampaignForm này
        assignments = campaign_form.assignments.all()
        
        consolidated_rows = []
        for assignment in assignments:
            org_name = assignment.user.organization.name if assignment.user.organization else "N/A"
            reporter_name = f"{assignment.user.first_name} {assignment.user.last_name}".strip() or assignment.user.username
            
            # Lấy tất cả các dòng dữ liệu của assignment này
            rows = assignment.rows.all().order_by("row_order", "id")
            for row in rows:
                row_data = {
                    "id": row.id,
                    "organization_name": org_name,
                    "reporter_name": reporter_name,
                    "row_uuid": row.row_uuid,
                    "row_order": row.row_order,
                    "status": assignment.status,
                    "data": row.data_jsonb
                }
                consolidated_rows.append(row_data)

        return Response({
            "form_title": campaign_form.form_template.title,
            "campaign_title": campaign_form.campaign.title,
            "headers": [{"code": f.code, "label": f.label, "type": f.field_type} for f in fields],
            "rows": consolidated_rows
        })

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAdminUser])
    def sync_google_sheet(self, request, pk=None):
        """
        API dành cho Admin: Kích hoạt đồng bộ thủ công dữ liệu gộp lên Google Sheets.
        Tự động tạo Google Sheet nếu chưa tồn tại (Self-healing).
        """
        campaign_form = self.get_object()
        campaign = campaign_form.campaign
        
        # Self-healing: Tạo thư mục Drive nếu chưa có
        if not campaign.drive_folder_id:
            try:
                folder_id = create_drive_folder(campaign.title)
                if folder_id:
                    campaign.drive_folder_id = folder_id
                    campaign.save()
            except Exception as e:
                return Response(
                    {"error": f"Không có thư mục lưu trữ Drive và không thể tự động tạo mới: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
                
        # Self-healing: Tạo Google Sheet nếu chưa có
        if not campaign_form.spreadsheet_id:
            try:
                headers = [field.label for field in campaign_form.form_template.fields.all()]
                spreadsheet_id = create_google_sheet(
                    name=f"{campaign_form.form_template.title} - {campaign.title}",
                    parent_folder_id=campaign.drive_folder_id,
                    headers=headers
                )
                if spreadsheet_id:
                    campaign_form.spreadsheet_id = spreadsheet_id
                    campaign_form.save()
                    
                    # Phân quyền Google Sheet chính xác cho các cán bộ đã được gán
                    try:
                        from .google_services import share_drive_object
                        for asm in campaign_form.assignments.select_related("user"):
                            if asm.user.email:
                                role = "reader" if asm.status in ["SUBMITTED", "APPROVED", "UNCOMPLETED"] else "writer"
                                share_drive_object(spreadsheet_id, email=asm.user.email, role=role, perm_type="user")
                    except Exception as perm_err:
                        print(f"Error granting sheet permissions on self-heal: {perm_err}")
                else:
                    return Response(
                        {"error": "Không thể tự động tạo file Google Sheet mới."},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR
                    )
            except Exception as e:
                return Response(
                    {"error": f"Lỗi khởi tạo Google Sheet: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
        
        try:
            # Gọi Celery task chạy ngầm để đồng bộ bất đồng bộ
            sync_data_to_google_sheet_task.delay(campaign_form.spreadsheet_id, campaign_form.id)
            return Response({"message": "Đã bắt đầu tiến trình đồng bộ dữ liệu lên Google Sheets dưới nền."})
        except Exception as e:
            return Response(
                {"error": f"Lỗi khởi tạo tiến trình đồng bộ ngầm: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=True, methods=["post"], url_path="sync-columns", permission_classes=[permissions.IsAdminUser])
    def sync_columns(self, request, pk=None):
        """
        API dành cho Admin: Đọc lại tiêu đề hàng 1 từ Google Sheet và đồng bộ các cột cho mẫu biểu.
        """
        campaign_form = self.get_object()
        if not campaign_form.spreadsheet_id:
            return Response(
                {"error": "Mẫu biểu này chưa được đính kèm tệp Google Sheet."},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        from .google_services import sync_template_fields_from_sheet
        success = sync_template_fields_from_sheet(campaign_form.form_template, campaign_form.spreadsheet_id)
        if success:
            fields = campaign_form.form_template.fields.all().order_by("order", "id")
            field_data = [{"code": f.code, "label": f.label, "type": f.field_type} for f in fields]
            return Response({
                "message": f"Đã đồng bộ thành công {len(fields)} cột từ Google Sheet!",
                "fields": field_data
            })
        else:
            return Response(
                {"error": "Không thể đọc cột từ Google Sheet. Vui lòng kiểm tra quyền chia sẻ 'Bất kỳ ai có đường link đều có thể xem'."},
                status=status.HTTP_400_BAD_REQUEST
            )

    @action(detail=True, methods=["post"], url_path="sync-permissions", permission_classes=[permissions.IsAdminUser])
    def sync_permissions(self, request, pk=None):
        """
        API dành cho Admin: Kích hoạt đồng bộ lại quyền Google Drive cho toàn bộ cán bộ được phân công.
        """
        campaign_form = self.get_object()
        if not campaign_form.spreadsheet_id:
            return Response(
                {"error": "Mẫu biểu này chưa được đính kèm tệp Google Sheet."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Đặt trạng thái toàn bộ assignments về PENDING
        campaign_form.assignments.all().update(drive_permission_status="PENDING", drive_permission_error=None)

        # Kích hoạt Celery task ngầm
        try:
            from .tasks import sync_campaign_form_permissions_task
            sync_campaign_form_permissions_task.delay(campaign_form.id)
            return Response({"message": "Đã bắt đầu tiến trình đồng bộ lại quyền Google Drive cho các cán bộ dưới nền."})
        except Exception as e:
            return Response(
                {"error": f"Lỗi kích hoạt tiến trình phân quyền ngầm: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(
        detail=False, 
        methods=["post"], 
        url_path="import-excel", 
        permission_classes=[permissions.IsAdminUser],
        parser_classes=[MultiPartParser, FormParser]
    )
    def import_excel(self, request):
        """
        API dành cho Admin: Upload file Excel (.xlsx) từ máy tính để tự động tạo biểu mẫu
        và các cột dữ liệu tương ứng dựa trên dòng tiêu đề đầu tiên.
        """
        campaign_id = request.data.get("campaign")
        excel_file = request.FILES.get("file")
        title = request.data.get("title")
        
        if not campaign_id:
            return Response(
                {"error": "Trường campaign là bắt buộc."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if not excel_file:
            return Response(
                {"error": "Trường file là bắt buộc."},
                status=status.HTTP_400_BAD_REQUEST
            )
            
        try:
            campaign = Campaign.objects.get(id=campaign_id)
        except Campaign.DoesNotExist:
            return Response(
                {"error": "Không tìm thấy đợt báo cáo."},
                status=status.HTTP_404_NOT_FOUND
            )
            
        if not title:
            # Lấy tên file không có đuôi mở rộng làm tiêu đề mẫu biểu
            import os
            filename = excel_file.name
            title, _ = os.path.splitext(filename)
            
        try:
            import openpyxl
            wb = openpyxl.load_workbook(excel_file, read_only=True, data_only=True)
            if not wb.sheetnames:
                return Response(
                    {"error": "File Excel không có sheet nào."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            sheet = wb.active
            columns = []
            
            # Đọc dòng đầu tiên
            for row in sheet.iter_rows(max_row=1, max_col=100, values_only=True):
                for cell_value in row:
                    if cell_value is not None:
                        val = str(cell_value).strip()
                        if val:
                            # Bỏ qua cột STT ở đầu file excel mẫu nếu có để hệ thống tự động tăng STT
                            if len(columns) == 0 and val.lower() in ["stt", "số thứ tự", "sothutu", "so thu tu", "số tt", "stt."]:
                                continue
                            columns.append(val)
                break
                
            if not columns:
                return Response(
                    {"error": "Không tìm thấy cột nào ở hàng đầu tiên của file Excel."},
                    status=status.HTTP_400_BAD_REQUEST
                )
                
            # Tạo mã mẫu biểu ngẫu nhiên
            import uuid
            template_code = f"TPL_{uuid.uuid4().hex[:6].upper()}"
            
            # Chuẩn hóa tiếng Việt thành slug snake_case không dấu
            import unicodedata
            import re
            
            def slugify_vietnamese(text):
                normalized = unicodedata.normalize('NFKD', text)
                without_diacritics = "".join([c for c in normalized if not unicodedata.combining(c)])
                without_diacritics = without_diacritics.replace('đ', 'd').replace('Đ', 'D')
                slug = without_diacritics.lower().strip()
                slug = re.sub(r'[^a-z0-9_]', '_', slug)
                slug = re.sub(r'_+', '_', slug)
                slug = slug.strip('_')
                return slug
                
            with transaction.atomic():
                # Tạo FormTemplate
                form_template = FormTemplate.objects.create(
                    title=title,
                    code=template_code,
                    description=f"Được tạo tự động từ file Excel: {excel_file.name}"
                )
                
                # Tạo FormField
                seen_codes = set()
                for i, col_name in enumerate(columns):
                    code = slugify_vietnamese(col_name)
                    if not code:
                        code = f"cot_{i+1}"
                    base_code = code
                    counter = 1
                    while code in seen_codes:
                        code = f"{base_code}_{counter}"
                        counter += 1
                    seen_codes.add(code)
                    
                    FormField.objects.create(
                        template=form_template,
                        code=code,
                        label=col_name,
                        field_type="TEXT",
                        order=i + 1,
                        required=False
                    )
                    
                # Tạo CampaignForm
                campaign_form = CampaignForm.objects.create(
                    campaign=campaign,
                    form_template=form_template
                )
                
            # Tự động tạo Google Sheet cho CampaignForm mới này (Self-healing: tạo cả folder nếu chưa có)
            if not campaign.drive_folder_id:
                try:
                    folder_id = create_drive_folder(campaign.title)
                    if folder_id:
                        campaign.drive_folder_id = folder_id
                        campaign.save()
                        # Cấp quyền cho Admin phụ tạo đợt
                        if campaign.created_by and campaign.created_by.email:
                            try:
                                share_drive_object(folder_id, email=campaign.created_by.email, role="writer", perm_type="user")
                            except Exception as pe:
                                print(f"Error sharing folder with creator: {pe}")
                except Exception as e:
                    print(f"Error creating Drive folder for campaign during import: {e}")

            if campaign.drive_folder_id:
                try:
                    headers = [field.label for field in form_template.fields.all()]
                    spreadsheet_id = create_google_sheet(
                        name=f"{form_template.title} - {campaign.title}",
                        parent_folder_id=campaign.drive_folder_id,
                        headers=headers
                    )
                    if spreadsheet_id:
                        campaign_form.spreadsheet_id = spreadsheet_id
                        campaign_form.save()
                        print(f"[IMPORT EXCEL] Successfully created Google Sheet '{form_template.title}' with ID: {spreadsheet_id}")
                        
                        # Cấp quyền Google Sheet cho Admin phụ tạo đợt
                        if campaign.created_by and campaign.created_by.email:
                            try:
                                share_drive_object(spreadsheet_id, email=campaign.created_by.email, role="writer", perm_type="user")
                            except Exception as pe:
                                print(f"Error sharing imported sheet with creator: {pe}")
                except Exception as e:
                    print(f"Error creating Google Sheet for imported form: {e}")
                    
            serializer = self.get_serializer(campaign_form)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
            
        except Exception as e:
            return Response(
                {"error": f"Lỗi xử lý file Excel: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )



class CampaignFormAssignmentViewSet(viewsets.ModelViewSet):
    queryset = CampaignFormAssignment.objects.all()
    serializer_class = CampaignFormAssignmentSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ["campaign_form", "user"]

    def get_queryset(self):
        """
        Admin có thể xem toàn bộ assignments.
        Cán bộ thông thường chỉ xem được assignments của chính mình.
        Tự động cập nhật các biểu mẫu quá hạn sang trạng thái Không hoàn thành.
        """
        mark_overdue_assignments()
        user = self.request.user
        if user.is_authenticated and (user.role == 'ADMIN' or user.is_superuser):
            return self.queryset
        return self.queryset.filter(user=user)

    def retrieve(self, request, *args, **kwargs):
        mark_overdue_assignments()
        instance = self.get_object()
        if instance.campaign_form and instance.campaign_form.spreadsheet_id:
            tpl = instance.campaign_form.form_template
            if tpl and tpl.fields.count() <= 1:
                try:
                    from .google_services import sync_template_fields_from_sheet
                    sync_template_fields_from_sheet(tpl, instance.campaign_form.spreadsheet_id)
                except Exception as e:
                    print(f"[ASSIGNMENT RETRIEVE] Error auto-syncing fields: {e}")

        serializer = self.get_serializer(instance)
        return Response(serializer.data)

    @action(detail=False, methods=["get"])
    def my_assignments(self, request):
        """
        API dành cho Cán bộ: Lấy danh sách nhiệm vụ được gán của chính mình.
        """
        mark_overdue_assignments()
        user = request.user
        queryset = self.queryset.filter(user=user)
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        """
        API dành cho Cán bộ: Nộp báo cáo dữ liệu.
        Kiểm tra hạn Deadline trước khi nộp.
        """
        assignment = self.get_object()
        
        # Chỉ chính cán bộ được gán mới được nộp
        if assignment.user != request.user and not (request.user.role == 'ADMIN' or request.user.is_superuser):
            return Response(
                {"error": "Bạn không có quyền thực hiện hành động này."},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Kiểm tra Deadline & Trạng thái không hoàn thành
        campaign = assignment.campaign_form.campaign
        if timezone.now() > campaign.end_date or assignment.status == "UNCOMPLETED":
            if assignment.status != "UNCOMPLETED":
                assignment.status = "UNCOMPLETED"
                assignment.save(update_fields=["status"])
            return Response(
                {"error": "Đợt thu thập đã hết hạn nộp. Biểu mẫu này đã chuyển sang trạng thái Không hoàn thành và bị khóa, bạn không thể nộp báo cáo nữa."},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Kiểm tra nếu là báo cáo bằng Google Sheet ngoài
        code = assignment.campaign_form.form_template.code if assignment.campaign_form.form_template else ""
        is_external = getattr(assignment.campaign_form, 'is_external_sheet', False) or (code and code.startswith('EXT_SHEET_'))

        # 1. Tự động kéo dữ liệu mới nhất từ Google Sheet về DB PostgreSQL để đồng bộ và lưu vết.
        # Với Sheet ngoài, đây là nguồn dữ liệu chính nên không được bỏ qua lỗi.
        if assignment.campaign_form.spreadsheet_id:
            try:
                from .google_services import pull_data_from_google_sheet_to_db
                pulled_rows = pull_data_from_google_sheet_to_db(assignment)
                if is_external and pulled_rows is False:
                    return Response(
                        {"error": "Không thể đọc dữ liệu từ Google Sheet. Vui lòng kiểm tra quyền truy cập Sheet và thử lại."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                if is_external and pulled_rows == 0:
                    return Response(
                        {"error": "Không tìm thấy dòng dữ liệu nào của cán bộ hiện tại trên Google Sheet. Vui lòng nhập dữ liệu và thử lại."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except Exception as e:
                print(f"[SUBMIT] Failed to pull data from Google Sheet on submit: {e}")
                if is_external:
                    return Response(
                        {"error": "Không thể đồng bộ dữ liệu từ Google Sheet khi nộp báo cáo."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

        template = assignment.campaign_form.form_template
        fields = template.fields.all() if template else []
        required_fields = [f for f in fields if f.required]
        number_fields = [f for f in fields if f.field_type == "NUMBER"]
        rows = assignment.rows.all().order_by("row_order")

        if not is_external:
            # 1. Nếu biểu mẫu có trường bắt buộc nhưng chưa có dòng nào
            if required_fields and not rows.exists():
                return Response(
                    {"error": "Biểu mẫu chưa có dữ liệu. Vui lòng nhập ít nhất một dòng dữ liệu và điền đầy đủ các cột bắt buộc."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
        # 2. Kiểm tra chi tiết từng dòng dữ liệu
        for idx, row in enumerate(rows):
            data = row.data_jsonb or {}
            
            # Kiểm tra trường bắt buộc
            for rf in required_fields:
                val = data.get(rf.code)
                if val is None or str(val).strip() == "":
                    return Response(
                        {"error": f"Dòng số {idx + 1}: Cột \"{rf.label}\" không được để trống."},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            # Kiểm tra định dạng số
            for nf in number_fields:
                val = data.get(nf.code)
                if val is not None and str(val).strip() != "":
                    try:
                        float(val)
                    except ValueError:
                        return Response(
                            {"error": f"Dòng số {idx + 1}: Cột \"{nf.label}\" bắt buộc phải nhập số."},
                            status=status.HTTP_400_BAD_REQUEST
                        )
            
        old_status = assignment.status
        with transaction.atomic():
            assignment.status = "APPROVED"
            assignment.submitted_at = timezone.now()
            assignment.comment = ""  # Xóa phản hồi cũ khi nộp lại
            assignment.save()
            
            AuditLog.objects.create(
                assignment=assignment,
                user=request.user,
                action="SUBMIT",
                old_value=old_status,
                new_value="APPROVED"
            )

        # Gọi đồng bộ chạy ngầm lên Google Sheet cho biểu mẫu nội bộ.
        # Sheet ngoài do cán bộ nhập trực tiếp nên không ghi đè ngược lên Sheet sau khi nộp.
        if assignment.campaign_form.spreadsheet_id and not is_external:
            try:
                from django.db import connection
                connection.on_commit(
                    lambda: sync_data_to_google_sheet_task.delay(
                        assignment.campaign_form.spreadsheet_id, 
                        assignment.campaign_form.id
                    )
                )
            except Exception as e:
                print(f"Error triggering background sync on submit: {e}")

        # Chuyển quyền Google Sheet của cán bộ sang reader (Chỉ xem) sau khi nộp
        if assignment.campaign_form.spreadsheet_id and assignment.user.email:
            try:
                from .google_services import update_drive_user_role
                update_drive_user_role(assignment.campaign_form.spreadsheet_id, email=assignment.user.email, role="reader")
            except Exception as e:
                print(f"Error switching Google Sheet permission to reader on submit: {e}")

        # Send notification to all Admins
        try:
            from apps.notifications.services import create_notification
            from django.contrib.auth import get_user_model
            User = get_user_model()
            reporter_name = f"{request.user.first_name} {request.user.last_name}".strip() or request.user.username
            form_title = assignment.campaign_form.form_template.title
            campaign_title = assignment.campaign_form.campaign.title
            admins = User.objects.filter(role='ADMIN', is_active=True)
            for admin_user in admins:
                create_notification(
                    recipient=admin_user,
                    notification_type="SUBMISSION_SUBMITTED",
                    title=f"📥 Báo cáo mới (Đã tự động duyệt): {form_title}",
                    message=(
                        f"Cán bộ {reporter_name} vừa nộp báo cáo biểu mẫu \"{form_title}\" "
                        f"trong đợt \"{campaign_title}\". Hệ thống đã tự động phê duyệt."
                    ),
                    link=f"/campaigns/{assignment.campaign_form.campaign.id}",
                    sender=request.user,
                    send_email=False,
                )
        except Exception as e:
            print(f"Error sending submit notification: {e}")

        return Response({
            "message": "Nộp báo cáo thành công và đã được tự động phê duyệt!",
            "status": assignment.status,
            "submitted_at": assignment.submitted_at
        })

    @action(detail=True, methods=["post"])
    def reject_revision(self, request, pk=None):
        """
        API dành cho Admin: Yêu cầu sửa đổi/bổ sung số liệu.
        """
        user = request.user
        if not (user.role == 'ADMIN' or user.is_superuser):
            return Response(
                {"error": "Bạn không có quyền thực hiện hành động này."},
                status=status.HTTP_403_FORBIDDEN
            )
            
        assignment = self.get_object()
        comment = request.data.get("comment", "").strip()
        
        # Không cho phép yêu cầu sửa đổi khi đợt báo cáo đã quá hạn
        if timezone.now() > assignment.campaign_form.campaign.end_date:
            return Response(
                {"error": "Đợt báo cáo này đã quá hạn nộp, không thể gửi yêu cầu sửa đổi."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not comment:
            return Response(
                {"error": "Vui lòng nhập ý kiến phản hồi hoặc lý do yêu cầu sửa đổi."},
                status=status.HTTP_400_BAD_REQUEST
            )
            
        old_status = assignment.status
        with transaction.atomic():
            assignment.status = "REVISION_REQUIRED"
            assignment.comment = comment
            assignment.save()
            
            AuditLog.objects.create(
                assignment=assignment,
                user=request.user,
                action="REJECT_REVISION",
                old_value=old_status,
                new_value=comment
            )

        # Khôi phục quyền Google Sheet của cán bộ sang writer (Chỉnh sửa) khi yêu cầu sửa đổi
        if assignment.campaign_form.spreadsheet_id and assignment.user.email:
            try:
                from .google_services import update_drive_user_role
                update_drive_user_role(assignment.campaign_form.spreadsheet_id, email=assignment.user.email, role="writer")
            except Exception as e:
                print(f"Error switching Google Sheet permission to writer on reject_revision: {e}")
            
        # Send notification to the assigned officer with revision details
        try:
            from apps.notifications.services import create_notification
            form_title = assignment.campaign_form.form_template.title
            campaign_title = assignment.campaign_form.campaign.title
            create_notification(
                recipient=assignment.user,
                notification_type="REVISION_REQUIRED",
                title=f"🔄 Yêu cầu sửa đổi: {form_title}",
                message=(
                    f"Báo cáo biểu mẫu \"{form_title}\" trong đợt \"{campaign_title}\" "
                    f"cần được sửa đổi.\n\nÝ kiến phản hồi: {comment}"
                ),
                link=f"/fill-form/{assignment.id}",
                sender=request.user,
                send_email=False,
            )
        except Exception as e:
            print(f"Error sending revision notification: {e}")

        return Response({
            "message": "Đã gửi yêu cầu sửa đổi thành công!",
            "status": assignment.status,
            "comment": assignment.comment
        })

    @action(detail=False, methods=["get"], url_path="dashboard_summary")
    def dashboard_summary(self, request):
        """
        Thống kê các chỉ số tổng quan cho Dashboard:
        - Số đơn vị hành chính
        - Số cán bộ (USER)
        - Số quản trị viên phụ (SUB_ADMIN)
        - Số quản trị viên cấp cao (ADMIN)
        - Số mẫu biểu Excel
        - Số đợt báo cáo (Folder tổng)
        """
        from apps.organizations.models import Organization
        from apps.form_templates.models import FormTemplate
        from django.contrib.auth import get_user_model
        User = get_user_model()
        user = request.user

        orgs_count = Organization.objects.count()
        users_count = User.objects.filter(role='USER').count()
        sub_admins_count = User.objects.filter(role='SUB_ADMIN').count()
        admins_count = User.objects.filter(role='ADMIN').count()
        templates_count = FormTemplate.objects.count()

        if getattr(user, 'role', '') == 'SUB_ADMIN' and not user.is_superuser:
            campaigns_count = Campaign.objects.filter(created_by=user).count()
        else:
            campaigns_count = Campaign.objects.count()

        return Response({
            "orgs_count": orgs_count,
            "users_count": users_count,
            "sub_admins_count": sub_admins_count,
            "admins_count": admins_count,
            "templates_count": templates_count,
            "campaigns_count": campaigns_count,
        })

    @action(detail=False, methods=["get"], url_path="late_report_stats")
    def late_report_stats(self, request):
        """
        Thống kê danh sách các cán bộ thường xuyên nộp báo cáo chậm hoặc không nộp
        kèm bộ lọc khoảng thời gian (all, 30d, 90d, 180d, 365d, custom).
        """
        import datetime
        from django.db.models import F, Q, Count, Case, When, IntegerField
        from django.contrib.auth import get_user_model
        User = get_user_model()

        time_range = request.query_params.get("time_range", "all")
        start_date_param = request.query_params.get("start_date")
        end_date_param = request.query_params.get("end_date")
        now = timezone.now()

        # Quét quá hạn trước khi tổng hợp
        mark_overdue_assignments()

        qs = CampaignFormAssignment.objects.select_related(
            "user", "user__organization", "campaign_form__campaign"
        )

        # Nếu là Sub-Admin: chỉ thống kê các đợt do mình tạo
        if getattr(request.user, 'role', '') == 'SUB_ADMIN' and not request.user.is_superuser:
            qs = qs.filter(campaign_form__campaign__created_by=request.user)

        # Lọc theo khoảng thời gian dựa trên ngày tạo hoặc deadline của đợt
        filter_start = None
        filter_end = None

        if time_range == "30d":
            filter_start = now - datetime.timedelta(days=30)
        elif time_range == "90d":
            filter_start = now - datetime.timedelta(days=90)
        elif time_range == "180d":
            filter_start = now - datetime.timedelta(days=180)
        elif time_range == "365d":
            filter_start = now - datetime.timedelta(days=365)
        elif time_range == "custom":
            if start_date_param:
                try:
                    filter_start = timezone.make_aware(datetime.datetime.strptime(start_date_param, "%Y-%m-%d"))
                except Exception:
                    pass
            if end_date_param:
                try:
                    filter_end = timezone.make_aware(
                        datetime.datetime.strptime(end_date_param, "%Y-%m-%d").replace(hour=23, minute=59, second=59)
                    )
                except Exception:
                    pass

        if filter_start:
            qs = qs.filter(campaign_form__campaign__created_at__gte=filter_start)
        if filter_end:
            qs = qs.filter(campaign_form__campaign__created_at__lte=filter_end)

        # Tổng hợp thống kê theo từng Cán bộ (User)
        user_stats = qs.values(
            "user__id",
            "user__username",
            "user__first_name",
            "user__last_name",
            "user__email",
            "user__organization__name"
        ).annotate(
            total_assigned=Count("id"),
            uncompleted_count=Count(
                Case(When(status="UNCOMPLETED", then=1), output_field=IntegerField())
            ),
            late_count=Count(
                Case(
                    When(
                        submitted_at__gt=F("campaign_form__campaign__end_date"),
                        then=1
                    ),
                    output_field=IntegerField()
                )
            )
        )

        results = []
        total_uncompleted_all = 0
        total_late_all = 0

        for item in user_stats:
            u_id = item["user__id"]
            if not u_id:
                continue

            total_assigned = item["total_assigned"]
            uncompleted = item["uncompleted_count"] or 0
            late = item["late_count"] or 0
            violation_count = uncompleted + late

            total_uncompleted_all += uncompleted
            total_late_all += late

            # Chỉ đưa vào danh sách nếu có ít nhất 1 lần vi phạm
            if violation_count > 0 and total_assigned > 0:
                first = item["user__first_name"] or ""
                last = item["user__last_name"] or ""
                full_name = f"{first} {last}".strip() or item["user__username"]

                violation_rate = round((violation_count / total_assigned) * 100, 1)

                results.append({
                    "user_id": u_id,
                    "username": item["user__username"],
                    "full_name": full_name,
                    "email": item["user__email"] or "",
                    "organization_name": item["user__organization__name"] or "Không trực thuộc",
                    "total_assigned": total_assigned,
                    "uncompleted_count": uncompleted,
                    "late_count": late,
                    "violation_count": violation_count,
                    "violation_rate": violation_rate,
                })

        # Sắp xếp giảm dần theo tổng vi phạm, sau đó là tỷ lệ vi phạm
        results.sort(key=lambda x: (x["violation_count"], x["violation_rate"]), reverse=True)

        return Response({
            "time_range": time_range,
            "filter_start": filter_start.isoformat() if filter_start else None,
            "filter_end": filter_end.isoformat() if filter_end else None,
            "total_violators": len(results),
            "total_uncompleted": total_uncompleted_all,
            "total_late": total_late_all,
            "violators": results
        })


