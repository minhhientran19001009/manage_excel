from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .google_runtime import (
    get_runtime_google_config,
    runtime_config_from_model,
    send_system_email,
    test_runtime_config,
)
from .models import GoogleSystemConfig, SystemConfigAuditLog
from .permissions import IsSuperAdminRole
from .serializers import GoogleSystemConfigSerializer


class GoogleSystemConfigView(APIView):
    permission_classes = [IsSuperAdminRole]

    def get(self, request):
        return Response(GoogleSystemConfigSerializer(GoogleSystemConfig.get_solo()).data)

    def put(self, request):
        config = GoogleSystemConfig.get_solo()
        serializer = GoogleSystemConfigSerializer(config, data=request.data)
        serializer.is_valid(raise_exception=True)
        changed_fields = sorted(serializer.validated_data.keys())
        saved = serializer.save(updated_by=request.user)
        SystemConfigAuditLog.objects.create(
            actor=request.user,
            action='UPDATE',
            changed_fields=[field for field in changed_fields if field not in {
                'apps_script_token', 'service_account_json', 'smtp_app_password',
            }],
        )
        return Response(GoogleSystemConfigSerializer(saved).data)


class GoogleSystemConfigTestView(APIView):
    permission_classes = [IsSuperAdminRole]

    def post(self, request):
        config = GoogleSystemConfig.get_solo()
        runtime = runtime_config_from_model(config)
        success, results = test_runtime_config(runtime)
        config.last_test_success = success
        config.last_tested_at = timezone.now()
        config.last_test_result = results
        config.updated_by = request.user
        config.save(update_fields=[
            'last_test_success', 'last_tested_at', 'last_test_result',
            'updated_by', 'updated_at',
        ])
        SystemConfigAuditLog.objects.create(
            actor=request.user, action='TEST', success=success,
        )
        return Response(
            {'success': success, 'results': results},
            status=status.HTTP_200_OK if success else status.HTTP_400_BAD_REQUEST,
        )


class GoogleSystemConfigActivateView(APIView):
    permission_classes = [IsSuperAdminRole]

    def post(self, request):
        config = GoogleSystemConfig.get_solo()
        if not config.last_test_success or not config.last_tested_at:
            return Response(
                {'detail': 'Hãy kiểm tra kết nối thành công trước khi kích hoạt.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        config.is_active = True
        config.updated_by = request.user
        config.save(update_fields=['is_active', 'updated_by', 'updated_at'])
        SystemConfigAuditLog.objects.create(actor=request.user, action='ACTIVATE')
        return Response(GoogleSystemConfigSerializer(config).data)


class GoogleSystemConfigTestEmailView(APIView):
    permission_classes = [IsSuperAdminRole]

    def post(self, request):
        config = GoogleSystemConfig.get_solo()
        recipient = (request.data.get('recipient') or config.admin_email).strip()
        if not recipient:
            return Response({'detail': 'Thiếu email nhận thư thử.'}, status=status.HTTP_400_BAD_REQUEST)
        runtime = runtime_config_from_model(config)
        send_system_email(
            'ManageExcel - Kiểm tra cấu hình email',
            'Cấu hình gửi email của hệ thống ManageExcel đang hoạt động.',
            [recipient],
            runtime=runtime,
        )
        return Response({'detail': f'Đã gửi email thử tới {recipient}.'})


class GoogleSystemConfigStatusView(APIView):
    """Thông tin công khai tối thiểu cho màn hình đăng nhập Google."""

    authentication_classes = []
    permission_classes = []

    def get(self, request):
        runtime = get_runtime_google_config()
        return Response({
            'enabled': bool(runtime.oauth_client_id),
            'client_id': runtime.oauth_client_id,
        })
