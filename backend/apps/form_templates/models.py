from django.db import models

class FormTemplate(models.Model):
    title = models.CharField(max_length=255, verbose_name="Tên mẫu biểu")
    code = models.CharField(max_length=100, unique=True, verbose_name="Mã mẫu biểu")
    description = models.TextField(blank=True, null=True, verbose_name="Mô tả")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày tạo")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Ngày cập nhật")

    class Meta:
        db_table = "form_templates"
        verbose_name = "Mẫu biểu"
        verbose_name_plural = "Danh sách mẫu biểu"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({self.code})"


class FormField(models.Model):
    FIELD_TYPES = [
        ("TEXT", "Văn bản (Text)"),
        ("NUMBER", "Số (Number)"),
        ("DATE", "Ngày (Date)"),
        ("BOOLEAN", "Đúng/Sai (Boolean)"),
        ("SELECT", "Danh sách lựa chọn (Select)"),
    ]

    template = models.ForeignKey(
        FormTemplate, 
        related_name="fields", 
        on_delete=models.CASCADE,
        verbose_name="Mẫu biểu"
    )
    code = models.CharField(max_length=100, verbose_name="Mã cột (snake_case)")
    label = models.CharField(max_length=255, verbose_name="Tên cột hiển thị")
    field_type = models.CharField(
        max_length=50, 
        choices=FIELD_TYPES, 
        default="TEXT",
        verbose_name="Kiểu dữ liệu"
    )
    placeholder = models.CharField(
        max_length=255, 
        blank=True, 
        null=True, 
        verbose_name="Gợi ý nhập liệu (Placeholder)"
    )
    required = models.BooleanField(default=False, verbose_name="Bắt buộc nhập")
    order = models.IntegerField(default=0, verbose_name="Thứ tự hiển thị")
    options = models.JSONField(
        blank=True, 
        null=True, 
        help_text="Danh sách các tùy chọn cho kiểu dữ liệu SELECT (ví dụ: ['Tùy chọn 1', 'Tùy chọn 2'])",
        verbose_name="Tùy chọn cấu hình"
    )
    validation_rules = models.JSONField(
        blank=True, 
        null=True, 
        help_text="Các ràng buộc validation bổ sung (ví dụ: min, max)",
        verbose_name="Quy tắc kiểm tra dữ liệu"
    )

    class Meta:
        db_table = "form_fields"
        verbose_name = "Cột mẫu biểu"
        verbose_name_plural = "Cột mẫu biểu"
        ordering = ["order", "id"]
        unique_together = ("template", "code")

    def __str__(self):
        return f"{self.label} ({self.code}) - {self.template.title}"
