from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.utils import timezone
from django.db import transaction
from .models import SubmissionRow
from .serializers import SubmissionRowSerializer
from apps.campaigns.models import CampaignFormAssignment
from apps.audit.models import AuditLog

class SubmissionRowViewSet(viewsets.ModelViewSet):
    queryset = SubmissionRow.objects.all()
    serializer_class = SubmissionRowSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ["assignment"]
    pagination_class = None

    def get_queryset(self):
        """
        Phân quyền: Cán bộ chỉ xem được dữ liệu các dòng do mình gán.
        Admin (is_staff) xem được toàn bộ.
        """
        user = self.request.user
        if user.is_staff:
            return self.queryset
        return self.queryset.filter(assignment__user=user)

    @action(detail=False, methods=["post"])
    def bulk_save(self, request):
        """
        API lưu/cập nhật đồng thời nhiều dòng dữ liệu cho một nhiệm vụ.
        Kiểm tra thời hạn (Deadline) trước khi ghi.
        """
        assignment_id = request.data.get("assignment")
        rows_data = request.data.get("rows", [])

        if not assignment_id:
            return Response(
                {"error": "Trường 'assignment' (ID nhiệm vụ) là bắt buộc."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            assignment = CampaignFormAssignment.objects.get(id=assignment_id)
        except CampaignFormAssignment.DoesNotExist:
            return Response(
                {"error": "Nhiệm vụ không tồn tại."},
                status=status.HTTP_404_NOT_FOUND
            )

        # Phân quyền: Chỉ cán bộ được gán hoặc admin mới được sửa dữ liệu
        if assignment.user != request.user and not request.user.is_staff:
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
                {"error": "Đợt thu thập đã hết hạn nộp. Biểu mẫu này đã chuyển sang trạng thái Không hoàn thành và bị khóa, bạn không thể chỉnh sửa số liệu nữa."},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            with transaction.atomic():
                # 1. Tải các dòng hiện tại của assignment trong DB
                existing_rows = list(assignment.rows.all())
                existing_map = {str(row.row_uuid): row for row in existing_rows}
                
                # Bản đồ mapping code -> label
                fields_map = {field.code: field.label for field in assignment.campaign_form.form_template.fields.all()}
                
                # 2. Xóa toàn bộ các dòng cũ của assignment này để lưu đè dữ liệu mới
                assignment.rows.all().delete()
                
                # 3. Tạo mới các dòng dữ liệu
                created_rows = []
                audit_logs_to_create = []
                import uuid

                for idx, row in enumerate(rows_data):
                    # Lấy hoặc sinh mới UUID
                    row_uuid = row.get("row_uuid") or None
                    data_jsonb = row.get("data_jsonb", {})
                    row_order = row.get("row_order", idx)
                    
                    created_row = SubmissionRow(
                        assignment=assignment,
                        row_order=row_order,
                        data_jsonb=data_jsonb
                    )
                    
                    if row_uuid:
                        created_row.row_uuid = row_uuid
                    else:
                        created_row.row_uuid = uuid.uuid4()
                        
                    created_rows.append(created_row)
                    
                    # Đối chiếu để ghi log thay đổi (Tính năng nhật ký chỉnh sửa dòng/ô đã được loại bỏ theo yêu cầu)
                    row_uuid_str = str(created_row.row_uuid)
                    if row_uuid_str in existing_map:
                        existing_map.pop(row_uuid_str)
                
                # Sử dụng bulk_create để tối ưu hiệu năng ghi DB cho rows
                SubmissionRow.objects.bulk_create(created_rows)
                
                # Cập nhật trạng thái nhiệm vụ về Draft (Nháp) khi lưu
                if assignment.status != "DRAFT":
                    assignment.status = "DRAFT"
                    assignment.save()

            # Trả về danh sách rows mới tạo
            queryset = assignment.rows.all().order_by("row_order", "id")
            serializer = self.get_serializer(queryset, many=True)
            return Response({
                "message": "Lưu dữ liệu thành công.",
                "rows": serializer.data
            })
            
        except Exception as e:
            return Response(
                {"error": f"Lỗi khi lưu dữ liệu: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
