from django.contrib import admin

from .models import GoogleSystemConfig, SystemConfigAuditLog


@admin.register(GoogleSystemConfig)
class GoogleSystemConfigAdmin(admin.ModelAdmin):
    list_display = ('admin_email', 'service_account_email', 'is_active', 'last_test_success', 'updated_at')
    readonly_fields = (
        'apps_script_token_encrypted', 'service_account_json_encrypted',
        'smtp_app_password_encrypted', 'last_test_result', 'created_at', 'updated_at',
    )


@admin.register(SystemConfigAuditLog)
class SystemConfigAuditLogAdmin(admin.ModelAdmin):
    list_display = ('action', 'actor', 'success', 'created_at')
    readonly_fields = ('actor', 'action', 'changed_fields', 'success', 'created_at')
