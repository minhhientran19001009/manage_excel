"""Cấu hình an toàn cho môi trường production.

Chỉ kích hoạt module này thông qua biến môi trường
``DJANGO_SETTINGS_MODULE=config.settings.production``.  Cấu hình local vẫn
giữ nguyên ở ``config.settings.local``.
"""

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403
from .base import env


DEBUG = False


def _required(name: str) -> str:
    value = env.str(name, default='').strip()
    if not value:
        raise ImproperlyConfigured(f'Biến môi trường {name} là bắt buộc khi chạy production.')
    return value


SECRET_KEY = _required('SECRET_KEY')
if SECRET_KEY.startswith('django-insecure-'):
    raise ImproperlyConfigured('SECRET_KEY production không được dùng giá trị mặc định của Django.')

SYSTEM_CONFIG_ENCRYPTION_KEY = _required('SYSTEM_CONFIG_ENCRYPTION_KEY')
if len(SYSTEM_CONFIG_ENCRYPTION_KEY) < 32:
    raise ImproperlyConfigured('SYSTEM_CONFIG_ENCRYPTION_KEY phải có ít nhất 32 ký tự.')

PUBLIC_ALLOWED_HOSTS = env.list('ALLOWED_HOSTS', default=[])
if not PUBLIC_ALLOWED_HOSTS:
    raise ImproperlyConfigured('ALLOWED_HOSTS phải chứa domain production.')
# Hai host này chỉ phục vụ health check bên trong container; backend không được
# publish trực tiếp ra Internet trong docker-compose.production.yml.
ALLOWED_HOSTS = list(dict.fromkeys([
    *PUBLIC_ALLOWED_HOSTS,
    'localhost',
    '127.0.0.1',
]))

FRONTEND_URL = _required('FRONTEND_URL').rstrip('/')
CORS_ALLOWED_ORIGINS = env.list('CORS_ALLOWED_ORIGINS', default=[FRONTEND_URL])
CSRF_TRUSTED_ORIGINS = env.list('CSRF_TRUSTED_ORIGINS', default=[FRONTEND_URL])

# Nginx tại host kết thúc TLS và chuyển tiếp giao thức gốc vào Docker.
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SECURE_SSL_REDIRECT = env.bool('SECURE_SSL_REDIRECT', default=True)
SECURE_HSTS_SECONDS = env.int('SECURE_HSTS_SECONDS', default=31536000)
SECURE_HSTS_INCLUDE_SUBDOMAINS = env.bool('SECURE_HSTS_INCLUDE_SUBDOMAINS', default=False)
SECURE_HSTS_PRELOAD = False
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = 'same-origin'
X_FRAME_OPTIONS = 'DENY'

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'
