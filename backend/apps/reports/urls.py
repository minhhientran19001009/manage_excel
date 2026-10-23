from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import OrganizationReportViewSet, ReportBatchViewSet

router = DefaultRouter()
router.register(r'report-batches', ReportBatchViewSet, basename='report-batch')
router.register(r'organization-reports', OrganizationReportViewSet, basename='organization-report')

urlpatterns = [path('', include(router.urls))]
