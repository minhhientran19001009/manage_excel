from django.db import models
from django.conf import settings

class AuditLog(models.Model):
    ACTION_CHOICES = [
        ("CREATE_ROW", "Thêm dòng mới"),
        ("UPDATE_CELL", "Sửa ô dữ liệu"),
        ("DELETE_ROW", "Xóa dòng"),
        ("SUBMIT", "Nộp báo cáo"),
        ("APPROVE", "Duyệt báo cáo"),
        ("REJECT_REVISION", "Yêu cầu chỉnh sửa"),
        ("SYNC_GSHEET", "Đồng bộ Google Sheets"),
    ]

    assignment = models.ForeignKey(
        'campaigns.CampaignFormAssignment',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
        verbose_name="Nhiệm vụ gán"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
        verbose_name="Người thực hiện"
    )
    action = models.CharField(
        max_length=50, 
        choices=ACTION_CHOICES,
        verbose_name="Hành động"
    )
    row_uuid = models.UUIDField(
        null=True, 
        blank=True, 
        verbose_name="UUID dòng"
    )
    row_order = models.IntegerField(
        null=True, 
        blank=True, 
        verbose_name="Thứ tự dòng"
    )
    column_code = models.CharField(
        max_length=100, 
        null=True, 
        blank=True, 
        verbose_name="Mã cột"
    )
    column_label = models.CharField(
        max_length=255, 
        null=True, 
        blank=True, 
        verbose_name="Tên cột"
    )
    old_value = models.TextField(
        null=True, 
        blank=True, 
        verbose_name="Giá trị cũ"
    )
    new_value = models.TextField(
        null=True, 
        blank=True, 
        verbose_name="Giá trị mới"
    )
    created_at = models.DateTimeField(
        auto_now_add=True, 
        verbose_name="Thời gian tạo"
    )

    class Meta:
        db_table = "audit_logs"
        verbose_name = "Nhật ký kiểm toán"
        verbose_name_plural = "Nhật ký kiểm toán"
        ordering = ["-created_at"]

    def __str__(self):
        user_str = self.user.username if self.user else "System"
        return f"{user_str} - {self.get_action_display()} - {self.created_at}"
