import os
from celery import Celery

# Thiết lập cài đặt Django mặc định cho celery command line
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.local')

app = Celery('dynamic_form_system')

# Sử dụng chuỗi cấu hình giúp worker không phải serialize đối tượng cấu hình
app.config_from_object('django.conf:settings', namespace='CELERY')

# Tự động tìm kiếm các task trong các file tasks.py của từng ứng dụng Django
app.autodiscover_tasks()


@app.task(bind=True, ignore_result=True)
def debug_task(self):
    print(f'Request: {self.request!r}')
