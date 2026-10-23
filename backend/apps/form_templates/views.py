from rest_framework import viewsets, permissions
from .models import FormTemplate, FormField
from .serializers import FormTemplateSerializer, FormFieldSerializer

class IsAdminOrReadOnly(permissions.BasePermission):
    """
    Quyền truy cập: Chỉ Admin (is_staff) được chỉnh sửa.
    Cán bộ bình thường chỉ có quyền xem (Read-only).
    """
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return request.user and request.user.is_authenticated
        return request.user and request.user.is_authenticated and request.user.is_staff


class FormTemplateViewSet(viewsets.ModelViewSet):
    queryset = FormTemplate.objects.all()
    serializer_class = FormTemplateSerializer
    permission_classes = [IsAdminOrReadOnly]
    search_fields = ["title", "code"]
    filterset_fields = ["code"]


class FormFieldViewSet(viewsets.ModelViewSet):
    queryset = FormField.objects.all()
    serializer_class = FormFieldSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["template"]
    ordering_fields = ["order"]
