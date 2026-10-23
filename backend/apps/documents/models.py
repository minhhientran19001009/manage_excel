import os
from django.db import models
from django.conf import settings


class DocumentFolder(models.Model):
    name = models.CharField(max_length=255, verbose_name="Tên thư mục")
    parent = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='subfolders',
        verbose_name="Thư mục cha"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_folders',
        verbose_name="Người tạo"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày tạo")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Ngày cập nhật")

    class Meta:
        verbose_name = "Thư mục tài liệu"
        verbose_name_plural = "Các thư mục tài liệu"
        ordering = ['name']

    def __str__(self):
        return self.name

    def get_ancestors(self):
        """Trả về danh sách breadcrumb từ thư mục gốc đến thư mục hiện tại"""
        ancestors = []
        curr = self
        while curr:
            ancestors.insert(0, {"id": curr.id, "name": curr.name})
            curr = curr.parent
        return ancestors


class DocumentFile(models.Model):
    name = models.CharField(max_length=255, verbose_name="Tên tài liệu")
    folder = models.ForeignKey(
        DocumentFolder,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='files',
        verbose_name="Thư mục"
    )
    file = models.FileField(upload_to='documents/%Y/%m/', verbose_name="Tệp đính kèm")
    file_size = models.BigIntegerField(default=0, verbose_name="Kích thước tệp (bytes)")
    file_type = models.CharField(max_length=50, blank=True, verbose_name="Loại tệp")
    description = models.TextField(blank=True, null=True, verbose_name="Mô tả / Ghi chú")
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='uploaded_documents',
        verbose_name="Người tải lên"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày tải lên")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Ngày cập nhật")

    class Meta:
        verbose_name = "Tài liệu văn bản"
        verbose_name_plural = "Các tài liệu văn bản"
        ordering = ['-created_at']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if self.file and not self.file_size:
            try:
                self.file_size = self.file.size
            except Exception:
                pass
        if self.file and not self.file_type:
            ext = os.path.splitext(self.file.name)[1].lower().replace('.', '')
            self.file_type = ext
        if not self.name and self.file:
            self.name = os.path.basename(self.file.name)
        super().save(*args, **kwargs)
