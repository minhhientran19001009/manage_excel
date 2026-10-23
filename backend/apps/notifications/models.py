from django.db import models
from django.conf import settings


class Notification(models.Model):
    """Model representing an in-app notification."""

    TYPE_CHOICES = [
        ("ASSIGNMENT_CREATED", "Nhiệm vụ mới được phân công"),
        ("SUBMISSION_SUBMITTED", "Báo cáo đã được nộp"),
        ("SUBMISSION_APPROVED", "Báo cáo đã được phê duyệt"),
        ("REVISION_REQUIRED", "Yêu cầu sửa đổi báo cáo"),
        ("CAMPAIGN_EXPIRING", "Đợt báo cáo sắp hết hạn"),
        ("REPORT_EXPIRING", "Báo cáo theo đơn vị sắp hết hạn"),
    ]

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="notifications",
        on_delete=models.CASCADE,
        verbose_name="Người nhận",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name="sent_notifications",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        verbose_name="Người gửi",
    )
    notification_type = models.CharField(
        max_length=50,
        choices=TYPE_CHOICES,
        verbose_name="Loại thông báo",
    )
    title = models.CharField(max_length=255, verbose_name="Tiêu đề")
    message = models.TextField(verbose_name="Nội dung chi tiết")
    link = models.CharField(
        max_length=512,
        blank=True,
        default="",
        verbose_name="Đường dẫn Frontend",
    )
    is_read = models.BooleanField(default=False, verbose_name="Đã đọc")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Thời gian tạo")

    class Meta:
        db_table = "notifications"
        verbose_name = "Thông báo"
        verbose_name_plural = "Danh sách thông báo"
        ordering = ["-created_at"]

    def __str__(self):
        return f"[{self.notification_type}] {self.title} -> {self.recipient.username}"
