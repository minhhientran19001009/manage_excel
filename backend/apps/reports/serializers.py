import uuid

from django.contrib.auth import get_user_model
from rest_framework import serializers
from django.utils import timezone

from apps.organizations.models import Organization
from .google_services import extract_spreadsheet_id
from .models import OrganizationReport, OrganizationReportEditor, ReportBatch, ReportSyncRun

User = get_user_model()


class ReportEditorSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    email = serializers.EmailField(source='user.email', read_only=True)

    class Meta:
        model = OrganizationReportEditor
        fields = ['id', 'user', 'name', 'email', 'permission_status', 'permission_error']
        read_only_fields = ['id', 'permission_status', 'permission_error']

    def get_name(self, obj):
        return f'{obj.user.first_name} {obj.user.last_name}'.strip() or obj.user.username


class OrganizationReportSerializer(serializers.ModelSerializer):
    batch_title = serializers.CharField(source='batch.title', read_only=True)
    batch_code = serializers.CharField(source='batch.code', read_only=True)
    start_date = serializers.DateTimeField(source='batch.start_date', read_only=True)
    end_date = serializers.DateTimeField(source='batch.end_date', read_only=True)
    organization_name = serializers.CharField(source='organization.name', read_only=True)
    organization_code = serializers.CharField(source='organization.code', read_only=True)
    spreadsheet_url = serializers.ReadOnlyField()
    editors = ReportEditorSerializer(many=True, read_only=True)
    late_days = serializers.SerializerMethodField()
    reminder_acknowledged_at = serializers.SerializerMethodField()

    class Meta:
        model = OrganizationReport
        fields = [
            'id', 'batch', 'batch_title', 'batch_code', 'start_date', 'end_date',
            'organization', 'organization_name', 'organization_code',
            'spreadsheet_id', 'spreadsheet_url', 'status', 'progress_percent',
            'completed_at', 'last_synced_at', 'sync_error', 'directory_row',
            'access_lock_status', 'access_locked_at', 'access_lock_error',
            'late_days', 'reminder_acknowledged_at', 'editors', 'created_at', 'updated_at',
        ]
        read_only_fields = fields

    def get_late_days(self, obj):
        from .google_services import _late_days
        return _late_days(obj)

    def get_reminder_acknowledged_at(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return None

        # ``editors`` đã được prefetch trong queryset, tránh thêm một truy vấn
        # cho mỗi báo cáo khi cán bộ mở danh sách thông báo.
        editor = next((item for item in obj.editors.all() if item.user_id == user.id), None)
        return editor.reminder_acknowledged_at if editor else None


class ReportSyncRunSerializer(serializers.ModelSerializer):
    progress_percent = serializers.ReadOnlyField()

    class Meta:
        model = ReportSyncRun
        fields = [
            'id', 'batch', 'trigger', 'status', 'total_reports', 'processed_reports',
            'succeeded_reports', 'failed_reports', 'progress_percent', 'error_message',
            'started_at', 'completed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ReportBatchSerializer(serializers.ModelSerializer):
    template_spreadsheet_url = serializers.ReadOnlyField(source='template_url')
    drive_folder_url = serializers.ReadOnlyField()
    organization_reports = OrganizationReportSerializer(many=True, read_only=True)
    reports_count = serializers.SerializerMethodField()
    completed_count = serializers.SerializerMethodField()
    selected_organization_ids = serializers.PrimaryKeyRelatedField(
        source='selected_organizations', many=True, read_only=True,
    )

    class Meta:
        model = ReportBatch
        fields = [
            'id', 'title', 'code', 'description', 'template_spreadsheet_id',
            'template_spreadsheet_url', 'drive_folder_id', 'drive_folder_url', 'directory_sheet_name',
            'journal_sheet_name', 'completion_named_range', 'start_date', 'end_date',
            'status', 'created_by', 'reports_count', 'completed_count',
            'selected_organization_ids', 'organization_reports', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'code', 'template_spreadsheet_id', 'drive_folder_id', 'drive_folder_url', 'status', 'created_by', 'reports_count',
            'completed_count', 'organization_reports', 'created_at', 'updated_at',
            'selected_organization_ids',
        ]
        extra_kwargs = {
            'start_date': {'required': True, 'allow_null': False},
            'end_date': {'required': True, 'allow_null': False},
        }

    def validate(self, attrs):
        if attrs.get('directory_sheet_name', 'DS') != 'DS':
            raise serializers.ValidationError({'directory_sheet_name': 'Tab danh sách phải có tên chính xác là DS.'})
        if attrs.get('journal_sheet_name', 'Nhật ký') != 'Nhật ký':
            raise serializers.ValidationError({'journal_sheet_name': 'Tab trạng thái phải có tên chính xác là Nhật ký.'})
        if attrs.get('completion_named_range', 'MANAGEEXCEL_HOAN_THANH') != 'MANAGEEXCEL_HOAN_THANH':
            raise serializers.ValidationError({'completion_named_range': 'Tên vùng checkbox phải là MANAGEEXCEL_HOAN_THANH.'})
        start_date = attrs.get('start_date')
        end_date = attrs.get('end_date')
        if start_date and end_date and end_date <= start_date:
            raise serializers.ValidationError({'end_date': 'Hạn hoàn thành phải sau thời gian bắt đầu.'})
        return attrs

    def create(self, validated_data):
        # The technical code and Drive folder are generated by the system.
        validated_data['code'] = f'DOT-{timezone.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:4].upper()}'
        return super().create(validated_data)

    def get_reports_count(self, obj):
        return obj.organization_reports.count()

    def get_completed_count(self, obj):
        return obj.organization_reports.filter(status='COMPLETED').count()


class TemplateConfigurationSerializer(serializers.Serializer):
    """Bind the master Sheet only after the Drive folder/report period exists."""

    template_url = serializers.URLField()
    start_date = serializers.DateTimeField(required=False, allow_null=True)
    end_date = serializers.DateTimeField(required=False, allow_null=True)

    def validate_template_url(self, value):
        spreadsheet_id = extract_spreadsheet_id(value)
        if not spreadsheet_id:
            raise serializers.ValidationError('Link Google Sheet tổng không hợp lệ.')
        return spreadsheet_id

    def validate(self, attrs):
        start_date = attrs.get('start_date')
        end_date = attrs.get('end_date')
        if start_date and end_date and end_date <= start_date:
            raise serializers.ValidationError({'end_date': 'Thời gian kết thúc phải sau thời gian bắt đầu.'})
        return attrs


class SkeletonTemplateSerializer(serializers.Serializer):
    organization_ids = serializers.PrimaryKeyRelatedField(
        queryset=Organization.objects.all(), many=True, source='organizations'
    )

    def validate_organization_ids(self, organizations):
        if not organizations:
            raise serializers.ValidationError('Hãy chọn ít nhất một đơn vị báo cáo.')
        ids = [organization.id for organization in organizations]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError('Mỗi đơn vị chỉ được chọn một lần.')
        return organizations


class DeploymentItemSerializer(serializers.Serializer):
    organization_id = serializers.PrimaryKeyRelatedField(queryset=Organization.objects.all(), source='organization')
    editor_ids = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), many=True, source='editors')

    def validate(self, attrs):
        organization = attrs['organization']
        editors = attrs['editors']
        if not editors:
            raise serializers.ValidationError({'editor_ids': 'Mỗi đơn vị cần ít nhất một Gmail được chỉnh sửa.'})
        invalid = [user.email or user.username for user in editors if user.organization_id != organization.id or not user.email]
        if invalid:
            raise serializers.ValidationError({'editor_ids': 'Người chỉnh sửa phải thuộc đúng đơn vị và có Gmail.'})
        return attrs


class DeploymentSerializer(serializers.Serializer):
    assignments = DeploymentItemSerializer(many=True)

    def validate_assignments(self, assignments):
        ids = [item['organization'].id for item in assignments]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError('Mỗi đơn vị chỉ được khai báo một lần.')
        return assignments
