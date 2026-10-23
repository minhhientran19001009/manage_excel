from .base import *

# Cấu hình riêng cho môi trường phát triển local
DEBUG = True

# Email: Cho phép override từ biến môi trường (ưu tiên SMTP nếu đã cấu hình)
# Mặc định sử dụng console backend khi chạy local để kiểm thử
import os
EMAIL_BACKEND = os.getenv('EMAIL_BACKEND', 'django.core.mail.backends.console.EmailBackend')

# Cho phép debug SQL query (nếu cần log)
# LOGGING = {
#     'version': 1,
#     'disable_existing_loggers': False,
#     'handlers': {
#         'console': {
#             'class': 'logging.StreamHandler',
#         },
#     },
#     'loggers': {
#         'django.db.backends': {
#             'handlers': ['console'],
#             'level': 'DEBUG',
#         },
#     },
# }
