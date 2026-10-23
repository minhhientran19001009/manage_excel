from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Notification
from .serializers import NotificationSerializer


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    """
    API ViewSet for user notifications.
    Only returns notifications belonging to the authenticated user.
    """

    serializer_class = NotificationSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None  # Return all recent notifications without pagination

    def get_queryset(self):
        return Notification.objects.filter(
            recipient=self.request.user
        ).select_related("sender")

    def list(self, request, *args, **kwargs):
        # Chỉ giới hạn bản ghi ở màn hình danh sách. Không cắt queryset trong
        # get_queryset vì các action detail (mark_read) cần tìm được bản ghi.
        queryset = self.filter_queryset(self.get_queryset())[:50]
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=["post"])
    def mark_read(self, request, pk=None):
        """Mark a single notification as read."""
        notification = self.get_object()
        if notification.recipient != request.user:
            return Response(
                {"error": "Không có quyền truy cập."},
                status=status.HTTP_403_FORBIDDEN,
            )
        notification.is_read = True
        notification.save(update_fields=["is_read"])
        return Response({"message": "Đã đánh dấu đã đọc."})

    @action(detail=False, methods=["post"])
    def mark_all_read(self, request):
        """Mark all notifications of the current user as read."""
        count = Notification.objects.filter(
            recipient=request.user, is_read=False
        ).update(is_read=True)
        return Response({
            "message": f"Đã đánh dấu {count} thông báo đã đọc.",
            "count": count,
        })

    @action(detail=False, methods=["get"])
    def unread_count(self, request):
        """Return the count of unread notifications."""
        count = Notification.objects.filter(
            recipient=request.user, is_read=False
        ).count()
        return Response({"unread_count": count})
