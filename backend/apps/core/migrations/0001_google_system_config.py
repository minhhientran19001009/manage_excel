from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='GoogleSystemConfig',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('admin_email', models.EmailField(blank=True, max_length=254, verbose_name='Gmail quản trị')),
                ('oauth_client_id', models.CharField(blank=True, max_length=255)),
                ('allowed_email_domains', models.TextField(blank=True)),
                ('drive_root_folder_id', models.CharField(blank=True, max_length=255)),
                ('apps_script_url', models.URLField(blank=True, max_length=1000)),
                ('apps_script_token_encrypted', models.TextField(blank=True)),
                ('apps_script_timeout_seconds', models.PositiveIntegerField(default=90)),
                ('service_account_json_encrypted', models.TextField(blank=True)),
                ('service_account_email', models.EmailField(blank=True, max_length=254)),
                ('smtp_host', models.CharField(default='smtp.gmail.com', max_length=255)),
                ('smtp_port', models.PositiveIntegerField(default=587)),
                ('smtp_use_tls', models.BooleanField(default=True)),
                ('smtp_email', models.EmailField(blank=True, max_length=254)),
                ('smtp_app_password_encrypted', models.TextField(blank=True)),
                ('default_from_email', models.EmailField(blank=True, max_length=254)),
                ('is_active', models.BooleanField(default=False)),
                ('last_test_success', models.BooleanField(default=False)),
                ('last_tested_at', models.DateTimeField(blank=True, null=True)),
                ('last_test_result', models.JSONField(blank=True, default=dict)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('updated_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='google_system_config_updates', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'verbose_name': 'Cấu hình Google hệ thống',
                'verbose_name_plural': 'Cấu hình Google hệ thống',
                'db_table': 'google_system_config',
            },
        ),
        migrations.CreateModel(
            name='SystemConfigAuditLog',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('action', models.CharField(choices=[('UPDATE', 'Cập nhật'), ('TEST', 'Kiểm tra'), ('ACTIVATE', 'Kích hoạt')], max_length=20)),
                ('changed_fields', models.JSONField(blank=True, default=list)),
                ('success', models.BooleanField(default=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('actor', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='system_config_audit_logs', to=settings.AUTH_USER_MODEL)),
            ],
            options={'db_table': 'system_config_audit_logs', 'ordering': ['-created_at']},
        ),
    ]
