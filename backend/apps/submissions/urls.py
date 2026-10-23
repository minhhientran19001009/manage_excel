from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import SubmissionRowViewSet

router = DefaultRouter()
router.register(r'submission-rows', SubmissionRowViewSet, basename='submission-row')

urlpatterns = [
    path('', include(router.urls)),
]
