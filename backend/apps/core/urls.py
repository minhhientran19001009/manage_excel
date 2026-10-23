from django.urls import path

from .views import (
    GoogleSystemConfigActivateView,
    GoogleSystemConfigStatusView,
    GoogleSystemConfigTestEmailView,
    GoogleSystemConfigTestView,
    GoogleSystemConfigView,
)


urlpatterns = [
    path('system-settings/google/', GoogleSystemConfigView.as_view(), name='google-system-config'),
    path('system-settings/google/test/', GoogleSystemConfigTestView.as_view(), name='google-system-config-test'),
    path('system-settings/google/activate/', GoogleSystemConfigActivateView.as_view(), name='google-system-config-activate'),
    path('system-settings/google/test-email/', GoogleSystemConfigTestEmailView.as_view(), name='google-system-config-test-email'),
    path('system-settings/google/public/', GoogleSystemConfigStatusView.as_view(), name='google-system-config-public'),
]
