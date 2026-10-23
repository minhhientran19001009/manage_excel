import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass

from django.conf import settings
from django.core.mail import EmailMessage, get_connection
from google.oauth2 import service_account
from googleapiclient.discovery import build

from .models import GoogleSystemConfig


@dataclass(frozen=True)
class RuntimeGoogleConfig:
    admin_email: str = ''
    oauth_client_id: str = ''
    drive_root_folder_id: str = ''
    apps_script_url: str = ''
    apps_script_token: str = ''
    apps_script_timeout_seconds: int = 90
    service_account_info: dict | None = None
    smtp_host: str = ''
    smtp_port: int = 587
    smtp_use_tls: bool = True
    smtp_email: str = ''
    smtp_app_password: str = ''
    default_from_email: str = ''
    source: str = 'environment'


def runtime_config_from_model(config: GoogleSystemConfig) -> RuntimeGoogleConfig:
    service_info = None
    raw_service_json = config.service_account_json
    if raw_service_json:
        service_info = json.loads(raw_service_json)
    return RuntimeGoogleConfig(
        admin_email=config.admin_email.strip().lower(),
        oauth_client_id=config.oauth_client_id.strip(),
        drive_root_folder_id=config.drive_root_folder_id.strip(),
        apps_script_url=config.apps_script_url.strip(),
        apps_script_token=config.apps_script_token,
        apps_script_timeout_seconds=config.apps_script_timeout_seconds,
        service_account_info=service_info,
        smtp_host=config.smtp_host.strip(),
        smtp_port=config.smtp_port,
        smtp_use_tls=config.smtp_use_tls,
        smtp_email=config.smtp_email.strip(),
        smtp_app_password=config.smtp_app_password,
        default_from_email=(config.default_from_email or config.smtp_email).strip(),
        source='database',
    )


def get_runtime_google_config() -> RuntimeGoogleConfig:
    try:
        config = GoogleSystemConfig.objects.filter(pk=1, is_active=True).first()
    except Exception:
        config = None
    if config:
        return runtime_config_from_model(config)

    return RuntimeGoogleConfig(
        admin_email=getattr(settings, 'GOOGLE_SHARE_EMAIL', '').strip().lower(),
        oauth_client_id=getattr(settings, 'GOOGLE_OAUTH_CLIENT_ID', '').strip(),
        drive_root_folder_id=getattr(settings, 'GOOGLE_ROOT_FOLDER_ID', '').strip(),
        apps_script_url=getattr(settings, 'GOOGLE_GAS_URL', '').strip(),
        apps_script_token=getattr(settings, 'GOOGLE_GAS_TOKEN', '').strip(),
        apps_script_timeout_seconds=getattr(settings, 'GOOGLE_GAS_TIMEOUT_SECONDS', 90),
        smtp_host=getattr(settings, 'EMAIL_HOST', ''),
        smtp_port=getattr(settings, 'EMAIL_PORT', 587),
        smtp_use_tls=getattr(settings, 'EMAIL_USE_TLS', True),
        smtp_email=getattr(settings, 'EMAIL_HOST_USER', ''),
        smtp_app_password=getattr(settings, 'EMAIL_HOST_PASSWORD', ''),
        default_from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', ''),
    )


def build_google_services(runtime=None):
    runtime = runtime or get_runtime_google_config()
    if not runtime.service_account_info:
        return None, None
    scopes = [
        'https://www.googleapis.com/auth/drive',
        'https://www.googleapis.com/auth/spreadsheets',
    ]
    credentials = service_account.Credentials.from_service_account_info(
        runtime.service_account_info,
        scopes=scopes,
    )
    return (
        build('drive', 'v3', credentials=credentials, cache_discovery=False),
        build('sheets', 'v4', credentials=credentials, cache_discovery=False),
    )


def call_apps_script(action, *, runtime=None, raise_errors=False, timeout=None, **kwargs):
    runtime = runtime or get_runtime_google_config()
    url = runtime.apps_script_url
    token = runtime.apps_script_token
    if not url or not token:
        error = RuntimeError('Google Apps Script chưa được cấu hình đầy đủ.')
        if raise_errors:
            raise error
        return None

    timestamp = str(int(time.time()))
    nonce = uuid.uuid4().hex
    canonical_params = json.dumps(kwargs, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    payload_to_sign = f'{timestamp}.{nonce}.{action}.{canonical_params}'.encode('utf-8')
    signature = hmac.new(token.encode('utf-8'), payload_to_sign, hashlib.sha256).hexdigest()
    payload = {
        'action': action,
        'token': token,
        'timestamp': timestamp,
        'nonce': nonce,
        'signature': signature,
        **kwargs,
    }
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout or runtime.apps_script_timeout_seconds) as response:
            result = json.loads(response.read().decode('utf-8'))
        if result.get('error') or result.get('success') is False:
            raise RuntimeError(str(result.get('error') or 'Apps Script trả về lỗi.'))
        return result
    except Exception:
        if raise_errors:
            raise
        return None


def get_dynamic_email_connection(runtime=None):
    runtime = runtime or get_runtime_google_config()
    if runtime.smtp_host and runtime.smtp_email and runtime.smtp_app_password:
        return get_connection(
            backend='django.core.mail.backends.smtp.EmailBackend',
            host=runtime.smtp_host,
            port=runtime.smtp_port,
            username=runtime.smtp_email,
            password=runtime.smtp_app_password,
            use_tls=runtime.smtp_use_tls,
            fail_silently=False,
        )
    return get_connection(fail_silently=False)


def send_system_email(subject, message, recipients, *, runtime=None, fail_silently=False):
    runtime = runtime or get_runtime_google_config()
    email = EmailMessage(
        subject=subject,
        body=message,
        from_email=runtime.default_from_email or None,
        to=recipients,
        connection=get_dynamic_email_connection(runtime),
    )
    return email.send(fail_silently=fail_silently)


def test_runtime_config(runtime: RuntimeGoogleConfig):
    results = {}
    errors = []

    oauth_ok = bool(
        runtime.oauth_client_id
        and runtime.oauth_client_id.endswith('.apps.googleusercontent.com')
    )
    results['oauth'] = {'success': oauth_ok, 'message': 'OAuth Client ID hợp lệ.' if oauth_ok else 'OAuth Client ID không hợp lệ.'}
    if not oauth_ok:
        errors.append(results['oauth']['message'])

    try:
        drive, _ = build_google_services(runtime)
        if not drive:
            raise RuntimeError('Chưa có Service Account JSON.')
        folder = drive.files().get(
            fileId=runtime.drive_root_folder_id,
            fields='id,name,mimeType',
            supportsAllDrives=True,
        ).execute()
        if folder.get('mimeType') != 'application/vnd.google-apps.folder':
            raise RuntimeError('Drive Root ID không phải là thư mục.')
        results['drive'] = {'success': True, 'message': f'Đã truy cập thư mục “{folder.get("name", "Google Drive")}”.'}
    except Exception as exc:
        results['drive'] = {'success': False, 'message': f'Không truy cập được Drive: {exc}'}
        errors.append(results['drive']['message'])

    try:
        response = call_apps_script('health_check', runtime=runtime, raise_errors=True)
        owner_email = (response or {}).get('owner_email', '').strip().lower()
        if owner_email and owner_email != runtime.admin_email:
            raise RuntimeError(
                f'Apps Script đang chạy bằng {owner_email}, không phải Gmail quản lý Google {runtime.admin_email}.'
            )
        message = 'Kết nối Apps Script thành công.'
        if owner_email:
            message = f'Apps Script hoạt động dưới tài khoản {owner_email}.'
        results['apps_script'] = {'success': True, 'message': message}
    except Exception as exc:
        results['apps_script'] = {'success': False, 'message': f'Apps Script không kết nối được: {exc}'}
        errors.append(results['apps_script']['message'])

    try:
        connection = get_dynamic_email_connection(runtime)
        connection.open()
        connection.close()
        results['smtp'] = {'success': True, 'message': 'Xác thực SMTP thành công.'}
    except Exception as exc:
        results['smtp'] = {'success': False, 'message': f'Không xác thực được SMTP: {exc}'}
        errors.append(results['smtp']['message'])

    return not errors, results
