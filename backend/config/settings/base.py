from pathlib import Path
import environ
import os

# BASE_DIR trỏ tới thư mục backend/
BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env()

# Đọc file .env ở thư mục gốc ngoài backend/ hoặc trong backend/
env_file = os.path.join(BASE_DIR.parent, '.env')
if os.path.exists(env_file):
    environ.Env.read_env(env_file)
else:
    environ.Env.read_env(os.path.join(BASE_DIR, '.env'))

SECRET_KEY = env.str('SECRET_KEY', default='django-insecure-development-secret-key-replace-this-in-production-12345')
DEBUG = env.bool('DEBUG', default=False)
ALLOWED_HOSTS = env.list('ALLOWED_HOSTS', default=['localhost', '127.0.0.1', 'backend'])

# Định nghĩa các ứng dụng cài đặt
DJANGO_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
]

THIRD_PARTY_APPS = [
    'rest_framework',
    'corsheaders',
    'django_filters',
    'django_celery_beat',
    'drf_spectacular',
]

LOCAL_APPS = [
    'apps.core',
    'apps.accounts',
    'apps.organizations',
    'apps.form_templates',
    'apps.campaigns',
    'apps.submissions',
    'apps.approvals',
    'apps.notifications',
    'apps.reports',
    'apps.audit',
    'apps.documents',
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',  # Đặt đầu tiên để xử lý CORS
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'
ASGI_APPLICATION = 'config.asgi.application'

# Cơ sở dữ liệu PostgreSQL
DATABASES = {
    'default': env.db(
        'DATABASE_URL', 
        default=f"postgres://{env.str('POSTGRES_USER', 'postgres_user')}:{env.str('POSTGRES_PASSWORD', 'postgres_secure_pass_123')}@{env.str('POSTGRES_HOST', 'postgres')}:{env.int('POSTGRES_PORT', 5432)}/{env.str('POSTGRES_DB', 'dynamic_form_db')}"
    )
}

# Xác thực mật khẩu
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Đa ngôn ngữ và Múi giờ
LANGUAGE_CODE = 'vi'
TIME_ZONE = 'Asia/Ho_Chi_Minh'
USE_I18N = True
USE_TZ = True

# Static & Media Files
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

MEDIA_URL = '/media/'
# Lưu trực tiếp vào storage/uploads mount từ Host máy tính ngoài
# Docker mounts the persistent storage directory at /app/storage.  BASE_DIR is
# /app inside the backend container, so using BASE_DIR.parent would write to
# /storage (the container filesystem) and uploaded files would disappear after
# a container restart.
MEDIA_ROOT = BASE_DIR / 'storage' / 'uploads'

# Sử dụng Custom User Model trong app accounts
AUTH_USER_MODEL = 'accounts.User'

# Cấu hình Django REST Framework
REST_FRAMEWORK = {
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_FILTER_BACKENDS': [
        'django_filters.rest_framework.DjangoFilterBackend',
    ],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 20,
}

# OpenAPI Specification / Swagger Document
SPECTACULAR_SETTINGS = {
    'TITLE': 'Dynamic Form System API',
    'DESCRIPTION': 'Hệ thống quản lý biểu mẫu động và báo cáo số liệu hành chính',
    'VERSION': '1.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
}

# CORS Configuration
CORS_ALLOWED_ORIGINS = env.list('CORS_ALLOWED_ORIGINS', default=[
    'http://localhost:5173',
    'http://127.0.0.1:5173',
])
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env.list('CSRF_TRUSTED_ORIGINS', default=[
    'http://localhost:5173',
    'http://127.0.0.1:5173',
])

# Redis & Caching Configuration
REDIS_URL = env.str('REDIS_URL', default='redis://redis:6379/0')
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': REDIS_URL,
    }
}

# Celery Configuration
CELERY_BROKER_URL = env.str('CELERY_BROKER_URL', default='redis://redis:6379/1')
CELERY_RESULT_BACKEND = env.str('CELERY_RESULT_BACKEND', default='redis://redis:6379/2')
CELERY_TIMEZONE = TIME_ZONE
CELERY_TASK_TRACK_STARTED = True
CELERY_TASK_TIME_LIMIT = 30 * 60  # 30 phút

# Celery Beat Periodic Tasks Schedule
CELERY_BEAT_SCHEDULE = {
    'sync-organization-report-progress': {
        'task': 'apps.reports.tasks.sync_all_report_progress_task',
        'schedule': 600.0,  # Run every 10 minutes
    },
    'lock-expired-report-access': {
        'task': 'apps.reports.tasks.lock_expired_report_access_task',
        'schedule': 60.0,
    },
    'send-report-expiring-reminders': {
        'task': 'apps.reports.tasks.send_report_expiring_reminders_task',
        'schedule': 3600.0,
    },
}

# Google Sheets progress synchronization is globally paced to stay below the
# per-minute write/read quota, including when several reporting periods exist.
REPORT_SYNC_CHUNK_SIZE = env.int('REPORT_SYNC_CHUNK_SIZE', default=40)
REPORT_SYNC_WINDOW_SECONDS = env.int('REPORT_SYNC_WINDOW_SECONDS', default=60)
REPORT_SYNC_MAX_ATTEMPTS = env.int('REPORT_SYNC_MAX_ATTEMPTS', default=3)
REPORT_SYNC_RESULT_TTL = env.int('REPORT_SYNC_RESULT_TTL', default=900)
REPORT_ACCESS_LOCK_CHUNK_SIZE = env.int('REPORT_ACCESS_LOCK_CHUNK_SIZE', default=40)
REPORT_DEPLOY_CHUNK_SIZE = env.int('REPORT_DEPLOY_CHUNK_SIZE', default=8)
REPORT_DEPLOY_WINDOW_SECONDS = env.int('REPORT_DEPLOY_WINDOW_SECONDS', default=60)
REPORT_DEPLOY_CONCURRENCY = env.int('REPORT_DEPLOY_CONCURRENCY', default=3)
REPORT_DEPLOY_MAX_ATTEMPTS = env.int('REPORT_DEPLOY_MAX_ATTEMPTS', default=5)
REPORT_DEPLOY_RESULT_TTL = env.int('REPORT_DEPLOY_RESULT_TTL', default=900)
REPORT_EXPIRING_REMINDER_DAYS = env.int('REPORT_EXPIRING_REMINDER_DAYS', default=2)

# Google Integration Configuration
GOOGLE_SHARE_EMAIL = env.str('GOOGLE_SHARE_EMAIL', default='')
GOOGLE_ROOT_FOLDER_ID = env.str('GOOGLE_ROOT_FOLDER_ID', default='')
GOOGLE_GAS_URL = env.str('GOOGLE_GAS_URL', default='')
GOOGLE_GAS_TOKEN = env.str('GOOGLE_GAS_TOKEN', default='')
GOOGLE_GAS_TIMEOUT_SECONDS = env.int('GOOGLE_GAS_TIMEOUT_SECONDS', default=90)

# Google Identity Services (Sign in with Google)
# This is a public OAuth Web Client ID, not a client secret.
GOOGLE_OAUTH_CLIENT_ID = env.str('GOOGLE_OAUTH_CLIENT_ID', default='').strip()

# Khóa gốc để mã hóa Apps Script token, Service Account JSON và Gmail App
# Password được nhập từ trang quản trị. Production bắt buộc cấu hình khóa riêng.
SYSTEM_CONFIG_ENCRYPTION_KEY = env.str('SYSTEM_CONFIG_ENCRYPTION_KEY', default='')

# Frontend Configuration
FRONTEND_URL = env.str('FRONTEND_URL', default='http://localhost:5173')

# --- CẤU HÌNH EMAIL SMTP ---
EMAIL_BACKEND = env.str('EMAIL_BACKEND', default='django.core.mail.backends.smtp.EmailBackend')
EMAIL_HOST = env.str('EMAIL_HOST', default='')
EMAIL_PORT = env.int('EMAIL_PORT', default=587)
EMAIL_USE_TLS = env.bool('EMAIL_USE_TLS', default=True)
EMAIL_HOST_USER = env.str('EMAIL_HOST_USER', default='')
EMAIL_HOST_PASSWORD = env.str('EMAIL_HOST_PASSWORD', default='')
DEFAULT_FROM_EMAIL = env.str('DEFAULT_FROM_EMAIL', default=EMAIL_HOST_USER or 'noreply@manageexcel.local')


# --- CẤU HÌNH BẢO MẬT SESSION ---
# Hết hạn session ngay khi người dùng đóng trình duyệt
SESSION_EXPIRE_AT_BROWSER_CLOSE = True

# Thời gian sống tối đa của session cookie (30 phút = 1800 giây)
SESSION_COOKIE_AGE = 1800

# Tự động gia hạn session khi người dùng hoạt động (gửi request)
SESSION_SAVE_EVERY_REQUEST = True

# Bảo vệ cookie chống tấn công XSS và CSRF
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
# Nếu chạy HTTPS trong sản xuất, nên bật thêm:
# Cấu hình Default Auto Field
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
