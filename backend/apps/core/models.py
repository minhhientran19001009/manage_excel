from django.conf import settings
from django.db import models

from .crypto import decrypt_secret, encrypt_secret


class GoogleSystemConfig(models.Model):
    """Cấu hình Google/SMTP duy nhất do quản trị viên cấp cao quản lý."""

    admin_email = models.EmailField(blank=True, verbose_name='Gmail quản trị')
    oauth_client_id = models.CharField(max_length=255, blank=True)
    drive_root_folder_id = models.CharField(max_length=255, blank=True)
    apps_script_url = models.URLField(max_length=1000, blank=True)
    apps_script_token_encrypted = models.TextField(blank=True)
    apps_script_timeout_seconds = models.PositiveIntegerField(default=90)
    service_account_json_encrypted = models.TextField(blank=True)
    service_account_email = models.EmailField(blank=True)

    smtp_host = models.CharField(max_length=255, default='smtp.gmail.com')
    smtp_port = models.PositiveIntegerField(default=587)
    smtp_use_tls = models.BooleanField(default=True)
    smtp_email = models.EmailField(blank=True)
    smtp_app_password_encrypted = models.TextField(blank=True)
    default_from_email = models.EmailField(blank=True)

    is_active = models.BooleanField(default=False)
    last_test_success = models.BooleanField(default=False)
    last_tested_at = models.DateTimeField(null=True, blank=True)
    last_test_result = models.JSONField(default=dict, blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='google_system_config_updates',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'google_system_config'
        verbose_name = 'Cấu hình Google hệ thống'
        verbose_name_plural = 'Cấu hình Google hệ thống'

    def save(self, *args, **kwargs):
        # Đây là singleton. Mọi môi trường chỉ có đúng một cấu hình hệ thống.
        self.pk = 1
        return super().save(*args, **kwargs)

    @classmethod
    def get_solo(cls):
        config, _ = cls.objects.get_or_create(pk=1)
        return config

    @property
    def apps_script_token(self):
        return decrypt_secret(self.apps_script_token_encrypted)

    def set_apps_script_token(self, value):
        if value:
            self.apps_script_token_encrypted = encrypt_secret(value.strip())

    @property
    def service_account_json(self):
        return decrypt_secret(self.service_account_json_encrypted)

    def set_service_account_json(self, value):
        if value:
            self.service_account_json_encrypted = encrypt_secret(value)

    @property
    def smtp_app_password(self):
        return decrypt_secret(self.smtp_app_password_encrypted)

    def set_smtp_app_password(self, value):
        if value:
            self.smtp_app_password_encrypted = encrypt_secret(value.replace(' ', ''))

    def __str__(self):
        state = 'Đang hoạt động' if self.is_active else 'Bản nháp'
        return f'{self.admin_email or "Chưa cấu hình"} - {state}'


class SystemConfigAuditLog(models.Model):
    ACTION_CHOICES = (
        ('UPDATE', 'Cập nhật'),
        ('TEST', 'Kiểm tra'),
        ('ACTIVATE', 'Kích hoạt'),
    )

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='system_config_audit_logs',
    )
    action = models.CharField(max_length=20, choices=ACTION_CHOICES)
    changed_fields = models.JSONField(default=list, blank=True)
    success = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'system_config_audit_logs'
        ordering = ['-created_at']
