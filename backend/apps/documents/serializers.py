from rest_framework import serializers
from .models import DocumentFolder, DocumentFile


class DocumentFolderSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    subfolders_count = serializers.SerializerMethodField()
    files_count = serializers.SerializerMethodField()
    ancestors = serializers.SerializerMethodField()

    class Meta:
        model = DocumentFolder
        fields = [
            'id',
            'name',
            'parent',
            'created_by',
            'created_by_name',
            'subfolders_count',
            'files_count',
            'ancestors',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        if obj.created_by:
            name = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return name or obj.created_by.username
        return None

    def get_subfolders_count(self, obj):
        return obj.subfolders.count()

    def get_files_count(self, obj):
        return obj.files.count()

    def get_ancestors(self, obj):
        return obj.get_ancestors()


class DocumentFileSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.SerializerMethodField()
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = DocumentFile
        fields = [
            'id',
            'name',
            'folder',
            'file',
            'file_url',
            'file_size',
            'file_type',
            'description',
            'uploaded_by',
            'uploaded_by_name',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'file_size', 'file_type', 'uploaded_by', 'created_at', 'updated_at']

    def get_uploaded_by_name(self, obj):
        if obj.uploaded_by:
            name = f"{obj.uploaded_by.first_name} {obj.uploaded_by.last_name}".strip()
            return name or obj.uploaded_by.username
        return None

    def get_file_url(self, obj):
        if obj.file:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.file.url)
            return obj.file.url
        return None
