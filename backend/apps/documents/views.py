import os
import mimetypes
from django.http import FileResponse, Http404
from django.db.models import Q
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser

from .models import DocumentFolder, DocumentFile
from .serializers import DocumentFolderSerializer, DocumentFileSerializer


class IsAdminOrReadOnly(permissions.BasePermission):
    """
    Cho phép cán bộ (USER) chỉ đọc (GET, HEAD, OPTIONS).
    Chỉ Quản trị viên (ADMIN, SUB_ADMIN, is_staff) mới được tạo, sửa, xóa.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        user_role = getattr(request.user, 'role', '')
        return user_role in ['ADMIN', 'SUB_ADMIN'] or request.user.is_staff or request.user.is_superuser


class DocumentFolderViewSet(viewsets.ModelViewSet):
    queryset = DocumentFolder.objects.all()
    serializer_class = DocumentFolderSerializer
    permission_classes = [IsAdminOrReadOnly]
    parser_classes = [JSONParser, FormParser, MultiPartParser]

    def get_queryset(self):
        qs = super().get_queryset()
        parent_param = self.request.query_params.get('parent')
        if parent_param == 'null' or parent_param == 'root':
            qs = qs.filter(parent__isnull=True)
        elif parent_param and parent_param.isdigit():
            qs = qs.filter(parent_id=int(parent_param))
        
        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(name__icontains=search.strip())
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'])
    def explorer(self, request):
        """
        API chính cho giao diện File Explorer máy tính:
        Nhận `folder_id` (nếu không truyền hoặc null nghĩa là Root).
        Trả về thư mục hiện tại + danh sách thư mục con + danh sách tệp.
        """
        folder_id_param = request.query_params.get('folder_id')
        search_param = request.query_params.get('search', '').strip()

        current_folder = None
        ancestors = []

        if folder_id_param and folder_id_param.isdigit():
            try:
                current_folder_obj = DocumentFolder.objects.get(id=int(folder_id_param))
                current_folder = DocumentFolderSerializer(current_folder_obj, context={'request': request}).data
                ancestors = current_folder_obj.get_ancestors()
            except DocumentFolder.DoesNotExist:
                return Response({"detail": "Thư mục không tồn tại."}, status=status.HTTP_404_NOT_FOUND)

        # Lọc thư mục con và tệp
        if current_folder:
            subfolders_qs = DocumentFolder.objects.filter(parent_id=current_folder['id'])
            files_qs = DocumentFile.objects.filter(folder_id=current_folder['id'])
        else:
            subfolders_qs = DocumentFolder.objects.filter(parent__isnull=True)
            files_qs = DocumentFile.objects.filter(folder__isnull=True)

        if search_param:
            # Nếu có tìm kiếm: tìm trong toàn bộ hệ thống hoặc trong thư mục hiện tại
            subfolders_qs = DocumentFolder.objects.filter(name__icontains=search_param)
            files_qs = DocumentFile.objects.filter(
                Q(name__icontains=search_param) | Q(description__icontains=search_param)
            )

        subfolders_data = DocumentFolderSerializer(subfolders_qs, many=True, context={'request': request}).data
        files_data = DocumentFileSerializer(files_qs, many=True, context={'request': request}).data

        return Response({
            "current_folder": current_folder,
            "ancestors": ancestors,
            "subfolders": subfolders_data,
            "files": files_data,
            "stats": {
                "subfolders_count": len(subfolders_data),
                "files_count": len(files_data)
            }
        })


class DocumentFileViewSet(viewsets.ModelViewSet):
    queryset = DocumentFile.objects.all()
    serializer_class = DocumentFileSerializer
    permission_classes = [IsAdminOrReadOnly]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        qs = super().get_queryset()
        folder_param = self.request.query_params.get('folder')
        if folder_param == 'null' or folder_param == 'root':
            qs = qs.filter(folder__isnull=True)
        elif folder_param and folder_param.isdigit():
            qs = qs.filter(folder_id=int(folder_param))
        
        file_type = self.request.query_params.get('file_type')
        if file_type:
            qs = qs.filter(file_type__iexact=file_type.strip())

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(Q(name__icontains=search.strip()) | Q(description__icontains=search.strip()))
        return qs

    def perform_create(self, serializer):
        serializer.save(uploaded_by=self.request.user)

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        """Tải tệp về máy tính"""
        doc = self.get_object()
        if not doc.file or not os.path.exists(doc.file.path):
            raise Http404("Tệp gốc không còn trên máy chủ. Vui lòng tải lên lại tệp này.")

        file_handle = open(doc.file.path, 'rb')
        mime_type, _ = mimetypes.guess_type(doc.file.path)
        mime_type = mime_type or 'application/octet-stream'

        ext = os.path.splitext(doc.file.name)[1]
        download_name = doc.name
        if not download_name.endswith(ext):
            download_name += ext

        response = FileResponse(file_handle, content_type=mime_type)
        response['Content-Disposition'] = f'attachment; filename="{download_name}"'
        return response

    @action(detail=True, methods=['get'])
    def preview(self, request, pk=None):
        """Xem trước tệp (PDF, hình ảnh) trực tiếp trong trình duyệt"""
        doc = self.get_object()
        if not doc.file or not os.path.exists(doc.file.path):
            raise Http404("Tệp gốc không còn trên máy chủ. Vui lòng tải lên lại tệp này.")

        file_handle = open(doc.file.path, 'rb')
        mime_type, _ = mimetypes.guess_type(doc.file.path)
        mime_type = mime_type or 'application/octet-stream'

        response = FileResponse(file_handle, content_type=mime_type)
        response['Content-Disposition'] = f'inline; filename="{doc.name}"'
        return response
