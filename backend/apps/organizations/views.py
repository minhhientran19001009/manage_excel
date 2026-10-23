from io import BytesIO
from django.db import transaction
from django.http import HttpResponse
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
import openpyxl
from openpyxl.styles import Font

from rest_framework.pagination import PageNumberPagination

from apps.core.permissions import IsAdminUserRole, IsSuperAdminRole
from .models import Organization
from .serializers import OrganizationSerializer


class OrganizationPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 1000

    def get_page_size(self, request):
        if 'limit' in request.query_params:
            try:
                return min(int(request.query_params['limit']), self.max_page_size)
            except (ValueError, TypeError):
                pass
        return super().get_page_size(request)


class OrganizationViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing Organizations.
    - Admin chính: Toàn quyền CRUD.
    - Admin phụ: Chỉ được xem danh sách (GET), không được tạo/sửa/xóa.
    """
    queryset = Organization.objects.all().order_by('id')
    serializer_class = OrganizationSerializer
    pagination_class = OrganizationPagination
    permission_classes = [IsAuthenticated, IsAdminUserRole]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'code']
    ordering_fields = ['id', 'name', 'code', 'created_at']

    def get_permissions(self):
        # Các action thay đổi dữ liệu chỉ cho Admin chính
        if self.action in ['create', 'update', 'partial_update', 'destroy', 'import_excel']:
            return [IsAuthenticated(), IsSuperAdminRole()]
        return [IsAuthenticated(), IsAdminUserRole()]

    @action(detail=False, methods=['get'], url_path='download_template')
    def download_template(self, request):
        """
        Download Excel template for importing administrative units (organizations).
        Headers: Mã đơn vị, Tên đơn vị.
        """
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Danh sách đơn vị"

        # Headers (2 cột: Mã đơn vị, Tên đơn vị)
        headers = ["Mã đơn vị", "Tên đơn vị"]
        ws.append(headers)

        # Định dạng in đậm cho dòng tiêu đề
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.font = Font(bold=True)

        # Column widths
        ws.column_dimensions['A'].width = 25
        ws.column_dimensions['B'].width = 45

        output = BytesIO()
        wb.save(output)
        output.seek(0)

        response = HttpResponse(
            output.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        response['Content-Disposition'] = 'attachment; filename="Mau_Import_Don_Vi_Hanh_Chinh.xlsx"'
        return response

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        """
        Import organizations in bulk from uploaded Excel file (.xlsx / .xls).
        Supports columns: Mã đơn vị, Tên đơn vị (bắt buộc).
        """
        excel_file = request.FILES.get('file')
        if not excel_file:
            return Response(
                {'detail': 'Vui lòng chọn tệp Excel (.xlsx) để tải lên.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            wb = openpyxl.load_workbook(excel_file, data_only=True)
        except Exception as e:
            return Response(
                {'detail': f'Không thể mở tệp Excel. Vui lòng kiểm tra lại định dạng tệp (.xlsx): {str(e)}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        if not rows or len(rows) < 2:
            return Response(
                {'detail': 'Tệp Excel không chứa dữ liệu hoặc thiếu dòng tiêu đề.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        header = [str(cell).strip().lower() if cell is not None else '' for cell in rows[0]]

        # Map header columns
        name_idx = -1
        code_idx = -1
        address_idx = -1
        parent_idx = -1

        for idx, col in enumerate(header):
            if 'mã' in col or 'code' in col:
                code_idx = idx
            elif 'tên' in col or 'name' in col:
                name_idx = idx
            elif 'địa chỉ' in col or 'address' in col:
                address_idx = idx
            elif 'cấp trên' in col or 'parent' in col:
                parent_idx = idx

        # Fallback if headers are not explicitly matched
        if code_idx == -1 and name_idx == -1:
            if len(header) >= 2:
                code_idx = 0
                name_idx = 1
            else:
                name_idx = 0
        elif name_idx == -1:
            name_idx = 1 if code_idx == 0 else 0
        elif code_idx == -1 and len(header) > 1:
            code_idx = 0 if name_idx == 1 else 1

        created_count = 0
        updated_count = 0
        skipped_count = 0
        errors = []

        parent_map = {}  # org_id -> parent identifier string

        with transaction.atomic():
            for row_idx, row in enumerate(rows[1:], start=2):
                if not row or all(c is None or str(c).strip() == '' for c in row):
                    continue

                raw_name = row[name_idx] if name_idx != -1 and name_idx < len(row) else None
                raw_code = row[code_idx] if code_idx != -1 and code_idx < len(row) else None
                raw_address = row[address_idx] if address_idx != -1 and address_idx < len(row) else None
                raw_parent = row[parent_idx] if parent_idx != -1 and parent_idx < len(row) else None

                name_str = str(raw_name).strip() if raw_name is not None else ''
                if isinstance(raw_code, float) and raw_code.is_integer():
                    code_str = str(int(raw_code)).strip()
                elif raw_code is not None:
                    code_str = str(raw_code).strip()
                else:
                    code_str = ''
                address_str = str(raw_address).strip() if raw_address is not None else ''
                parent_str = str(raw_parent).strip() if raw_parent is not None else ''

                if not name_str:
                    errors.append(f'Dòng {row_idx}: Tên đơn vị không được để trống.')
                    continue

                org = None
                if code_str:
                    org = Organization.objects.filter(code=code_str).first()
                if not org:
                    org = Organization.objects.filter(name__iexact=name_str).first()

                if org:
                    changed = False
                    if org.name != name_str:
                        org.name = name_str
                        changed = True
                    if address_str and org.address != address_str:
                        org.address = address_str
                        changed = True
                    if code_str and org.code != code_str:
                        if not Organization.objects.filter(code=code_str).exclude(pk=org.pk).exists():
                            org.code = code_str
                            changed = True
                    if changed:
                        org.save()
                        updated_count += 1
                    else:
                        skipped_count += 1
                else:
                    create_data = {'name': name_str, 'address': address_str}
                    if code_str:
                        create_data['code'] = code_str
                    org = Organization.objects.create(**create_data)
                    created_count += 1

                if parent_str:
                    parent_map[org.id] = parent_str

            # Pass 2: Update parent relationships if present
            for org_id, p_str in parent_map.items():
                parent_org = Organization.objects.filter(code=p_str).first()
                if not parent_org:
                    parent_org = Organization.objects.filter(name__iexact=p_str).first()
                if parent_org and parent_org.id != org_id:
                    Organization.objects.filter(id=org_id).update(parent=parent_org)

        summary_msg = f'Đã nhập thành công {created_count} đơn vị mới'
        if updated_count > 0:
            summary_msg += f', cập nhật {updated_count} đơn vị'
        if skipped_count > 0:
            summary_msg += f', bỏ qua {skipped_count} đơn vị đã tồn tại'
        summary_msg += '.'

        return Response({
            'detail': summary_msg,
            'created_count': created_count,
            'updated_count': updated_count,
            'skipped_count': skipped_count,
            'errors': errors
        }, status=status.HTTP_200_OK)

