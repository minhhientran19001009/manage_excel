from rest_framework import serializers
from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    """Serializer for Notification model."""

    sender_name = serializers.SerializerMethodField()
    time_ago = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "recipient",
            "sender",
            "sender_name",
            "notification_type",
            "title",
            "message",
            "link",
            "is_read",
            "created_at",
            "time_ago",
        ]
        read_only_fields = fields

    def get_sender_name(self, obj):
        if obj.sender:
            name = f"{obj.sender.first_name} {obj.sender.last_name}".strip()
            return name or obj.sender.username
        return "Hệ thống"

    def get_time_ago(self, obj):
        """Return a human-readable relative time string in Vietnamese."""
        from django.utils import timezone

        now = timezone.now()
        diff = now - obj.created_at
        seconds = int(diff.total_seconds())

        if seconds < 60:
            return "Vừa xong"
        elif seconds < 3600:
            minutes = seconds // 60
            return f"{minutes} phút trước"
        elif seconds < 86400:
            hours = seconds // 3600
            return f"{hours} giờ trước"
        else:
            days = seconds // 86400
            if days == 1:
                return "Hôm qua"
            return f"{days} ngày trước"
