from django.db import models
from django.utils.text import slugify


class Organization(models.Model):
    name = models.CharField(max_length=255, verbose_name="Tên đơn vị")
    code = models.CharField(max_length=50, unique=True, blank=True, verbose_name="Mã đơn vị")
    address = models.CharField(max_length=500, blank=True, default='', verbose_name="Địa chỉ")
    
    # Quan hệ cha-con tự liên kết (self-referencing) cho cấu trúc cây đơn vị
    parent = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='children',
        verbose_name="Đơn vị cấp trên"
    )
    
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày tạo")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Ngày cập nhật")

    class Meta:
        verbose_name = "Đơn vị"
        verbose_name_plural = "Danh sách đơn vị"
        db_table = "organizations"

    def save(self, *args, **kwargs):
        if not self.code:
            # Generate unique code from name
            base_code = slugify(self.name).upper().replace('-', '_')
            if not base_code:
                base_code = "ORG"
            code = base_code
            counter = 1
            while Organization.objects.filter(code=code).exists():
                code = f"{base_code}_{counter}"
                counter += 1
            self.code = code
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name
