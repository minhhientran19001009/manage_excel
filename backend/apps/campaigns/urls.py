from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import CampaignViewSet, CampaignFormViewSet, CampaignFormAssignmentViewSet

router = DefaultRouter()
router.register(r'campaigns', CampaignViewSet, basename='campaign')
router.register(r'campaign-forms', CampaignFormViewSet, basename='campaign-form')
router.register(r'assignments', CampaignFormAssignmentViewSet, basename='assignment')

urlpatterns = [
    path('', include(router.urls)),
]
