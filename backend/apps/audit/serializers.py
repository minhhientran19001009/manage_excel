from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import AuditLog

User = get_user_model()

class UserSimpleSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "organization_name"]

class AuditLogSerializer(serializers.ModelSerializer):
    user_detail = UserSimpleSerializer(source="user", read_only=True)
    action_display = serializers.CharField(source="get_action_display", read_only=True)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "assignment",
            "user",
            "user_detail",
            "action",
            "action_display",
            "row_uuid",
            "row_order",
            "column_code",
            "column_label",
            "old_value",
            "new_value",
            "created_at",
        ]
        read_only_fields = fields
