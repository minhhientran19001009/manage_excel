from rest_framework import viewsets, permissions
from django_filters import rest_framework as filters
from .models import AuditLog
from .serializers import AuditLogSerializer

class AuditLogFilter(filters.FilterSet):
    campaign_form = filters.NumberFilter(field_name="assignment__campaign_form_id")

    class Meta:
        model = AuditLog
        fields = ["assignment", "campaign_form"]

class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """
    API ViewSet để Admin đọc nhật ký kiểm toán.
    Chỉ cho phép đọc (ReadOnly) và chỉ Admin mới được quyền truy cập.
    """
    queryset = AuditLog.objects.all().select_related("user", "user__organization", "assignment")
    serializer_class = AuditLogSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = (filters.DjangoFilterBackend,)
    filterset_class = AuditLogFilter
    pagination_class = None  # Trả về toàn bộ log để vẽ timeline dễ dàng

    def get_queryset(self):
        user = self.request.user
        if user.role == 'ADMIN' or user.is_superuser or user.is_staff:
            return self.queryset.order_by("-created_at")
        return self.queryset.none()
