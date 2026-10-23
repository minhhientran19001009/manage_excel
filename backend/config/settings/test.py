from .base import *

# Cấu hình riêng cho chạy kiểm thử (Unit test/Integration test)
DEBUG = False
TESTING = True

# Sử dụng SQLite in-memory để các bài kiểm tra chạy siêu nhanh
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}

# Unit test không phụ thuộc Redis/Docker đang chạy trên máy phát triển.
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'manageexcel-tests',
    }
}

# Sử dụng bộ băm mật khẩu nhanh hơn (giảm chi phí CPU khi tạo/đăng nhập User test)
PASSWORD_HASHERS = [
    'django.contrib.auth.hashers.MD5PasswordHasher',
]

# Tắt Celery chạy ngầm, chạy đồng bộ (synchronous) khi chạy test
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
