from io import BytesIO
from django.db import transaction
from django.http import HttpResponse
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_protect
from rest_framework import viewsets, filters, status, permissions
from rest_framework.views import APIView
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django_filters.rest_framework import DjangoFilterBackend
import openpyxl
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from apps.core.permissions import IsAdminUserRole
from apps.core.google_runtime import get_runtime_google_config
from apps.organizations.models import Organization
from .models import User
from .serializers import UserSerializer


class UserViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing Users.
    - Admin has full CRUD access to all users.
    - Authenticated users can retrieve and update their own profile via '/me/'.
    """
    queryset = User.objects.all().order_by('id')
    serializer_class = UserSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['role', 'organization', 'is_active']
    search_fields = ['username', 'email', 'first_name', 'last_name', 'phone_number']
    ordering_fields = ['id', 'username', 'date_joined']

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return User.objects.none()
        # Admin phụ chỉ nhìn thấy danh sách cán bộ (USER), không thấy ADMIN hay SUB_ADMIN khác
        if getattr(user, 'role', '') == 'SUB_ADMIN' and not user.is_superuser:
            return User.objects.filter(role='USER').order_by('id')
        # Admin chính và superuser xem toàn bộ
        return User.objects.all().order_by('id')

    def create(self, request, *args, **kwargs):
        # Nếu là SUB_ADMIN: chỉ cho phép tạo cán bộ (USER), không được tạo ADMIN hoặc SUB_ADMIN
        if getattr(request.user, 'role', '') == 'SUB_ADMIN' and not request.user.is_superuser:
            role = request.data.get('role', User.USER)
            if role in [User.ADMIN, User.SUB_ADMIN]:
                return Response(
                    {'error': 'Quản trị viên phụ không có quyền tạo tài khoản Quản trị viên.'},
                    status=status.HTTP_403_FORBIDDEN
                )
        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        target_user = self.get_object()
        # Nếu là SUB_ADMIN: không được sửa tài khoản ADMIN hoặc SUB_ADMIN khác
        if getattr(request.user, 'role', '') == 'SUB_ADMIN' and not request.user.is_superuser:
            if target_user != request.user and target_user.role in [User.ADMIN, User.SUB_ADMIN]:
                return Response(
                    {'error': 'Quản trị viên phụ không có quyền chỉnh sửa tài khoản Quản trị viên.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            if 'role' in request.data and request.data['role'] in [User.ADMIN, User.SUB_ADMIN] and target_user.role == User.USER:
                return Response(
                    {'error': 'Quản trị viên phụ không thể nâng cấp vai trò Quản trị viên.'},
                    status=status.HTTP_403_FORBIDDEN
                )
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        target_user = self.get_object()
        if getattr(request.user, 'role', '') == 'SUB_ADMIN' and not request.user.is_superuser:
            if target_user.role in [User.ADMIN, User.SUB_ADMIN]:
                return Response(
                    {'error': 'Quản trị viên phụ không có quyền xóa tài khoản Quản trị viên.'},
                    status=status.HTTP_403_FORBIDDEN
                )
        return super().destroy(request, *args, **kwargs)

    @action(detail=False, methods=['get'], url_path='download_template')
    def download_template(self, request):
        """
        Download Excel template for importing officers / users.
        """
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Danh sách cán bộ"

        # Headers
        headers = ["Họ và tên", "Email Google", "Mã đơn vị"]
        ws.append(headers)

        # Column widths
        ws.column_dimensions['A'].width = 30
        ws.column_dimensions['B'].width = 35
        ws.column_dimensions['C'].width = 20

        output = BytesIO()
        wb.save(output)
        output.seek(0)

        response = HttpResponse(
            output.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        response['Content-Disposition'] = 'attachment; filename="Mau_Import_Can_Bo.xlsx"'
        return response

    @action(detail=False, methods=['post'], url_path='import_excel')
    def import_excel(self, request):
        """
        Import users in bulk from an .xlsx file.
        Officers sign in with their pre-authorized Google account; no password is created.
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
                {'detail': f'Không thể mở tệp Excel. Vui lòng sử dụng đúng tệp .xlsx: {str(e)}'},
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

        name_idx = -1
        email_idx = -1
        org_idx = -1

        for idx, col in enumerate(header):
            if 'đơn vị' in col or 'organization' in col or 'công tác' in col:
                org_idx = idx
            elif 'mã đơn vị' in col or 'unit code' in col:
                org_idx = idx
            elif 'email' in col:
                email_idx = idx
            elif 'họ' in col or 'tên' in col or 'name' in col or 'cán bộ' in col:
                name_idx = idx

        # Hỗ trợ thứ tự của mẫu mới (3 cột) và mẫu cũ (4 cột, có số điện thoại).
        if name_idx == -1:
            name_idx = 0
        if email_idx == -1 and len(header) > 1:
            email_idx = 1
        if org_idx == -1:
            if len(header) >= 4:
                org_idx = 3
            elif len(header) > 2:
                org_idx = 2

        created_count = 0
        skipped_count = 0
        errors = []
        seen_emails = set()

        # Cache existing emails/usernames and organizations once for O(1) lookup.
        existing_emails = {
            email.strip().lower()
            for email in User.objects.exclude(email='').values_list('email', flat=True)
        }
        existing_usernames = {
            username.strip().lower()
            for username in User.objects.values_list('username', flat=True)
        }
        all_orgs = list(Organization.objects.all())
        org_by_code = {o.code.strip().lower(): o for o in all_orgs if o.code}
        org_by_name = {o.name.lower(): o for o in all_orgs if o.name}

        def as_text(value):
            if value is None:
                return ''
            if isinstance(value, float) and value.is_integer():
                return str(int(value))
            return str(value).strip()

        with transaction.atomic():
            for row_idx, row in enumerate(rows[1:], start=2):
                if not row or all(c is None or str(c).strip() == '' for c in row):
                    continue

                raw_name = row[name_idx] if name_idx != -1 and name_idx < len(row) else None
                raw_email = row[email_idx] if email_idx != -1 and email_idx < len(row) else None
                raw_org = row[org_idx] if org_idx != -1 and org_idx < len(row) else None

                name_str = as_text(raw_name)
                email_str = User.objects.normalize_email(
                    as_text(raw_email)
                ).lower()
                org_str = as_text(raw_org)

                if not name_str:
                    errors.append(f'Dòng {row_idx}: Họ và tên không được để trống.')
                    continue

                try:
                    validate_email(email_str)
                except ValidationError:
                    errors.append(f'Dòng {row_idx}: Email Google không hợp lệ hoặc đang để trống.')
                    continue

                if not org_str:
                    errors.append(f'Dòng {row_idx} ({email_str}): Mã đơn vị không được để trống.')
                    continue

                # Email is both the pre-authorized Google identity and username.
                if email_str in seen_emails:
                    skipped_count += 1
                    errors.append(f'Dòng {row_idx}: Email "{email_str}" bị trùng lặp trong tệp Excel (bỏ qua).')
                    continue
                seen_emails.add(email_str)

                if email_str in existing_emails or email_str in existing_usernames:
                    skipped_count += 1
                    errors.append(f'Dòng {row_idx}: Email "{email_str}" đã tồn tại trong hệ thống (bỏ qua).')
                    continue

                org_obj = org_by_code.get(org_str.lower()) or org_by_name.get(org_str.lower())
                if not org_obj:
                    errors.append(
                        f'Dòng {row_idx} ({email_str}): Mã đơn vị "{org_str}" không tồn tại trong hệ thống.'
                    )
                    continue

                user = User(
                    username=email_str,
                    first_name=name_str,
                    email=email_str,
                    role=User.USER,
                    organization=org_obj,
                    is_active=True
                )
                user.set_unusable_password()
                user.save()
                created_count += 1
                existing_emails.add(email_str)
                existing_usernames.add(email_str)

        summary_msg = f'Đã tạo mới {created_count} tài khoản cán bộ đăng nhập bằng Google'
        if skipped_count > 0:
            summary_msg += f', bỏ qua {skipped_count} dòng email bị trùng hoặc đã tồn tại'
        summary_msg += '.'

        return Response({
            'detail': summary_msg,
            'created_count': created_count,
            'skipped_count': skipped_count,
            'errors': errors,
        }, status=status.HTTP_200_OK)

    def get_permissions(self):
        # Allow 'me' action for all authenticated users
        if self.action == 'me':
            permission_classes = [IsAuthenticated]
        else:
            permission_classes = [IsAuthenticated, IsAdminUserRole]
        return [permission() for permission in permission_classes]

    def perform_update(self, serializer):
        user = serializer.save()
        if user == self.request.user:
            update_session_auth_hash(self.request, user)

    @action(detail=False, methods=['get', 'put', 'patch'], url_path='me')
    def me(self, request):
        """
        Endpoint to retrieve or update current logged-in user's profile.
        """
        user = request.user
        if request.method == 'GET':
            serializer = self.get_serializer(user)
            return Response(serializer.data)
            
        elif request.method in ['PUT', 'PATCH']:
            # Do not allow users to change their own role or organization via 'me' endpoint
            data = request.data.copy()
            data.pop('role', None)
            data.pop('organization', None)
            data.pop('is_active', None)
            
            partial = (request.method == 'PATCH')
            serializer = self.get_serializer(user, data=data, partial=partial)
            serializer.is_valid(raise_exception=True)
            updated_user = serializer.save()
            update_session_auth_hash(request, updated_user)
            return Response(serializer.data)
            
        return Response(status=status.HTTP_405_METHOD_NOT_ALLOWED)


@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    """
    API View to authenticate and login user.
    Uses Django's session framework.
    """
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        username = request.data.get('username')
        password = request.data.get('password')
        
        user = authenticate(request, username=username, password=password)
        if user is not None:
            if user.is_active:
                if user.role == User.USER and get_runtime_google_config().oauth_client_id:
                    return Response(
                        {"detail": "Cán bộ vui lòng sử dụng nút Đăng nhập bằng Google."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                login(request, user)
                serializer = UserSerializer(user)
                return Response(serializer.data, status=status.HTTP_200_OK)
            else:
                return Response(
                    {"detail": "Tài khoản của bạn đã bị khóa."}, 
                    status=status.HTTP_403_FORBIDDEN
                )
        return Response(
            {"detail": "Tên đăng nhập hoặc mật khẩu không chính xác."}, 
            status=status.HTTP_400_BAD_REQUEST
        )


class GoogleAuthConfigView(APIView):
    """Expose the public Google Web Client ID required to render GIS."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        client_id = get_runtime_google_config().oauth_client_id
        return Response({
            "enabled": bool(client_id),
            "client_id": client_id,
        })


@method_decorator(csrf_protect, name='dispatch')
class GoogleLoginView(APIView):
    """Verify a Google ID token and create the existing user's Django session."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        runtime = get_runtime_google_config()
        client_id = runtime.oauth_client_id
        credential = request.data.get("credential", "")

        if not client_id:
            return Response(
                {"detail": "Đăng nhập Google chưa được cấu hình trên máy chủ."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if not credential:
            return Response(
                {"detail": "Thiếu Google ID token."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            token_info = google_id_token.verify_oauth2_token(
                credential,
                google_requests.Request(),
                client_id,
            )
        except ValueError:
            return Response(
                {"detail": "Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        except Exception:
            return Response(
                {"detail": "Không thể xác minh tài khoản với Google. Vui lòng thử lại."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        email = str(token_info.get("email", "")).strip().lower()
        subject = str(token_info.get("sub", "")).strip()
        hosted_domain = str(token_info.get("hd", "")).strip().lower()
        email_domain = email.rsplit("@", 1)[-1] if "@" in email else ""
        email_verified = token_info.get("email_verified") is True

        # Google is authoritative for Gmail, or for a verified Workspace account
        # whose hosted-domain claim matches the email domain.
        is_google_authoritative = email_domain in {"gmail.com", "googlemail.com"} or (
            email_verified and hosted_domain and hosted_domain == email_domain
        )
        if not subject or not email or not email_verified or not is_google_authoritative:
            return Response(
                {"detail": "Hệ thống chỉ chấp nhận tài khoản Gmail hoặc Google Workspace đã xác minh."},
                status=status.HTTP_403_FORBIDDEN,
            )

        user = User.objects.filter(google_sub=subject).first()
        if user is None:
            email_matches = User.objects.filter(email__iexact=email)
            if email_matches.count() > 1:
                return Response(
                    {"detail": "Email đang bị trùng trong hệ thống. Vui lòng liên hệ quản trị viên."},
                    status=status.HTTP_409_CONFLICT,
                )
            user = email_matches.first()

        if user is None:
            return Response(
                {"detail": "Email Google này chưa được quản trị viên cấp tài khoản trong hệ thống."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not user.is_active:
            return Response(
                {"detail": "Tài khoản của bạn đã bị khóa."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if user.google_sub and user.google_sub != subject:
            return Response(
                {"detail": "Tài khoản hệ thống đã được liên kết với một Google Account khác."},
                status=status.HTTP_409_CONFLICT,
            )
        if user.email.lower() != email:
            return Response(
                {"detail": "Email Google không khớp với email đã được quản trị viên khai báo."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not user.google_sub:
            user.google_sub = subject
            user.save(update_fields=["google_sub"])

        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response(UserSerializer(user).data, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """
    API View to logout user.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response({"detail": "Đăng xuất thành công."}, status=status.HTTP_200_OK)


class CSRFTokenView(APIView):
    """
    API View to get CSRF token and set it in cookie.
    Used by frontend SPA (React) before submitting POST/PUT requests.
    """
    permission_classes = [permissions.AllowAny]

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        return Response({"detail": "CSRF cookie set successfully."})
