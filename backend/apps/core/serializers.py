import json
import re

from rest_framework import serializers

from .models import GoogleSystemConfig


def extract_drive_id(value):
    value = (value or '').strip()
    match = re.search(r'/folders/([a-zA-Z0-9_-]+)', value)
    return match.group(1) if match else value


class GoogleSystemConfigSerializer(serializers.ModelSerializer):
    apps_script_token = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=True)
    service_account_json = serializers.CharField(write_only=True, required=False, allow_blank=True)
    smtp_app_password = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=True)
    has_apps_script_token = serializers.SerializerMethodField()
    has_service_account = serializers.SerializerMethodField()
    has_smtp_app_password = serializers.SerializerMethodField()
    class Meta:
        model = GoogleSystemConfig
        fields = [
            'admin_email', 'oauth_client_id',
            'drive_root_folder_id', 'apps_script_url', 'apps_script_token',
            'apps_script_timeout_seconds', 'service_account_json', 'service_account_email',
            'smtp_host', 'smtp_port', 'smtp_use_tls', 'smtp_email',
            'smtp_app_password', 'default_from_email', 'has_apps_script_token',
            'has_service_account', 'has_smtp_app_password', 'is_active',
            'last_test_success', 'last_tested_at', 'last_test_result', 'updated_at',
        ]
        read_only_fields = [
            'service_account_email', 'is_active', 'last_test_success',
            'last_tested_at', 'last_test_result', 'updated_at',
        ]

    def get_has_apps_script_token(self, obj):
        return bool(obj.apps_script_token_encrypted)

    def get_has_service_account(self, obj):
        return bool(obj.service_account_json_encrypted)

    def get_has_smtp_app_password(self, obj):
        return bool(obj.smtp_app_password_encrypted)

    def validate_oauth_client_id(self, value):
        value = value.strip()
        if value and not value.endswith('.apps.googleusercontent.com'):
            raise serializers.ValidationError('OAuth Client ID phải kết thúc bằng .apps.googleusercontent.com.')
        return value

    def validate_drive_root_folder_id(self, value):
        return extract_drive_id(value)

    def validate_service_account_json(self, value):
        if not value:
            return value
        try:
            parsed = json.loads(value)
        except (TypeError, json.JSONDecodeError) as exc:
            raise serializers.ValidationError('Service Account JSON không hợp lệ.') from exc
        required = {'type', 'project_id', 'private_key', 'client_email', 'token_uri'}
        if parsed.get('type') != 'service_account' or not required.issubset(parsed):
            raise serializers.ValidationError('Tệp phải là khóa JSON của Google Service Account.')
        return json.dumps(parsed, ensure_ascii=False)

    def validate(self, attrs):
        instance = self.instance
        required_text = ['admin_email', 'oauth_client_id', 'drive_root_folder_id', 'apps_script_url', 'smtp_email']
        errors = {}
        for field in required_text:
            value = attrs.get(field, getattr(instance, field, '') if instance else '')
            if not str(value or '').strip():
                errors[field] = 'Trường này là bắt buộc.'

        secret_fields = (
            ('apps_script_token', 'apps_script_token_encrypted'),
            ('service_account_json', 'service_account_json_encrypted'),
            ('smtp_app_password', 'smtp_app_password_encrypted'),
        )
        for input_name, stored_name in secret_fields:
            incoming = attrs.get(input_name)
            existing = getattr(instance, stored_name, '') if instance else ''
            if not incoming and not existing:
                errors[input_name] = 'Trường bí mật này là bắt buộc.'
        admin_email = str(attrs.get('admin_email', getattr(instance, 'admin_email', '') if instance else '')).strip().lower()
        smtp_email = str(attrs.get('smtp_email', getattr(instance, 'smtp_email', '') if instance else '')).strip().lower()
        if admin_email and smtp_email and admin_email != smtp_email:
            errors['smtp_email'] = 'Gmail gửi thông báo phải trùng với Gmail quản lý Google.'
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    def update(self, instance, validated_data):
        token = validated_data.pop('apps_script_token', '')
        service_json = validated_data.pop('service_account_json', '')
        smtp_password = validated_data.pop('smtp_app_password', '')
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if token:
            instance.set_apps_script_token(token)
        if service_json:
            parsed = json.loads(service_json)
            instance.set_service_account_json(service_json)
            instance.service_account_email = parsed['client_email'].strip().lower()
        if smtp_password:
            instance.set_smtp_app_password(smtp_password)
        if not instance.default_from_email:
            instance.default_from_email = instance.smtp_email

        instance.is_active = False
        instance.last_test_success = False
        instance.last_tested_at = None
        instance.last_test_result = {}
        instance.save()
        return instance

    def create(self, validated_data):
        return self.update(GoogleSystemConfig(pk=1), validated_data)
