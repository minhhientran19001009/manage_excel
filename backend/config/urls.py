from django.contrib import admin
from django.urls import path, include
from django.http import JsonResponse
from django.db import connection
import redis
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView


def health_check(request):
    health_status = {
        "status": "healthy",
        "database": "unhealthy",
        "redis": "unhealthy",
    }
    
    # Kiểm tra Database
    try:
        connection.ensure_connection()
        health_status["database"] = "healthy"
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["database_error"] = str(e)
        
    # Kiểm tra Redis
    try:
        from django.conf import settings
        # Sử dụng Redis URL cấu hình trong Settings
        redis_url = getattr(settings, 'REDIS_URL', 'redis://redis:6379/0')
        r = redis.Redis.from_url(redis_url)
        r.ping()
        health_status["redis"] = "healthy"
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["redis_error"] = str(e)
        
    status_code = 200 if health_status["status"] == "healthy" else 500
    return JsonResponse(health_status, status=status_code)


urlpatterns = [
    path('admin/', admin.site.urls),
    # API Health Check
    path('api/health/', health_check, name='health_check'),
    
    # Custom business app APIs
    path('api/', include('apps.organizations.urls')),
    path('api/', include('apps.core.urls')),
    path('api/', include('apps.accounts.urls')),
    path('api/', include('apps.reports.urls')),
    path('api/', include('apps.audit.urls')),
    path('api/', include('apps.notifications.urls')),
    path('api/', include('apps.documents.urls')),
    
    # OpenAPI Schema & API Docs (Swagger / Redoc)
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
]

from django.conf import settings
from django.conf.urls.static import static

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
