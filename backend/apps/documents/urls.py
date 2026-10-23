from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import DocumentFolderViewSet, DocumentFileViewSet

router = DefaultRouter()
router.register(r'document-folders', DocumentFolderViewSet, basename='document-folder')
router.register(r'document-files', DocumentFileViewSet, basename='document-file')

urlpatterns = [
    path('', include(router.urls)),
]
