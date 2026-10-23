from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import Campaign, CampaignForm, CampaignFormAssignment
from apps.form_templates.serializers import FormTemplateSerializer
from apps.form_templates.models import FormTemplate

User = get_user_model()

class UserSimpleSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "organization_name"]


class CampaignFormAssignmentSerializer(serializers.ModelSerializer):
    user_detail = UserSimpleSerializer(source="user", read_only=True)
    campaign_form_detail = serializers.SerializerMethodField()
    user_sheet_url = serializers.SerializerMethodField()

    class Meta:
        model = CampaignFormAssignment
        fields = [
            "id", 
            "campaign_form", 
            "campaign_form_detail", 
            "user", 
            "user_detail", 
            "status", 
            "drive_permission_status",
            "drive_permission_error",
            "sheet_tab_id",
            "sheet_tab_name",
            "user_sheet_url",
            "comment",
            "assigned_at", 
            "submitted_at"
        ]
        read_only_fields = [
            "id", 
            "status", 
            "drive_permission_status", 
            "drive_permission_error", 
            "sheet_tab_id", 
            "sheet_tab_name", 
            "user_sheet_url", 
            "comment", 
            "assigned_at", 
            "submitted_at"
        ]

    def get_user_sheet_url(self, obj):
        sheet_id = obj.campaign_form.spreadsheet_id
        if not sheet_id:
            return None
        if obj.sheet_tab_id is not None:
            return f"https://docs.google.com/spreadsheets/d/{sheet_id}/edit#gid={obj.sheet_tab_id}"
        return f"https://docs.google.com/spreadsheets/d/{sheet_id}/edit"

    def get_campaign_form_detail(self, obj):
        sheet_id = obj.campaign_form.spreadsheet_id
        sheet_url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/edit" if sheet_id else None
        user_tab_url = f"{sheet_url}#gid={obj.sheet_tab_id}" if (sheet_url and obj.sheet_tab_id is not None) else sheet_url
        code = obj.campaign_form.form_template.code if obj.campaign_form.form_template else ""
        is_external = getattr(obj.campaign_form, 'is_external_sheet', False) or (code and code.startswith('EXT_SHEET_'))
        return {
            "id": obj.campaign_form.id,
            "campaign_id": obj.campaign_form.campaign.id,
            "campaign_title": obj.campaign_form.campaign.title,
            "form_template_id": obj.campaign_form.form_template.id if obj.campaign_form.form_template else None,
            "form_template_title": obj.campaign_form.form_template.title if obj.campaign_form.form_template else "",
            "form_template_code": code,
            "end_date": obj.campaign_form.campaign.end_date,
            "spreadsheet_id": sheet_id,
            "spreadsheet_url": sheet_url,
            "user_sheet_url": user_tab_url,
            "sheet_tab_id": obj.sheet_tab_id,
            "sheet_tab_name": obj.sheet_tab_name,
            "is_external_sheet": is_external,
        }


import re

def extract_spreadsheet_id(value):
    if not value:
        return value
    val_str = str(value).strip()
    match = re.search(r'/spreadsheets/d/([a-zA-Z0-9-_]+)', val_str)
    if match:
        return match.group(1)
    return val_str


class CampaignFormSerializer(serializers.ModelSerializer):
    form_template_detail = FormTemplateSerializer(source="form_template", read_only=True)
    assignments = CampaignFormAssignmentSerializer(many=True, read_only=True)
    assigned_users = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(), 
        many=True, 
        write_only=True, 
        required=False,
        source="temp_assigned_users"
    )
    spreadsheet_url = serializers.SerializerMethodField()
    is_external_sheet = serializers.SerializerMethodField()

    class Meta:
        model = CampaignForm
        fields = [
            "id", 
            "campaign", 
            "form_template", 
            "form_template_detail", 
            "spreadsheet_id", 
            "spreadsheet_url",
            "is_external_sheet",
            "assignments", 
            "assigned_users",
            "created_at"
        ]
        read_only_fields = ["id", "created_at"]

    def get_is_external_sheet(self, obj):
        code = obj.form_template.code if obj.form_template else ""
        return getattr(obj, 'is_external_sheet', False) or (code and code.startswith('EXT_SHEET_'))

    def validate_spreadsheet_id(self, value):
        if value:
            return extract_spreadsheet_id(value)
        return value

    def get_spreadsheet_url(self, obj):
        if obj.spreadsheet_id:
            return f"https://docs.google.com/spreadsheets/d/{obj.spreadsheet_id}/edit"
        return None

    def create(self, validated_data):
        assigned_users = validated_data.pop("temp_assigned_users", [])
        campaign_form = CampaignForm.objects.create(**validated_data)
        
        # 1. Tạo assignments nhanh chóng trong PostgreSQL
        for user in assigned_users:
            CampaignFormAssignment.objects.create(campaign_form=campaign_form, user=user)
            
        # 2. Kích hoạt task ngầm xử lý phân quyền Google Drive
        if campaign_form.spreadsheet_id:
            try:
                from .tasks import sync_campaign_form_permissions_task
                sync_campaign_form_permissions_task.delay(campaign_form.id)
            except Exception as e:
                print(f"[TASK TRIGGER] Error triggering background permission sync: {e}")
            
        return campaign_form

    def update(self, instance, validated_data):
        assigned_users = validated_data.pop("temp_assigned_users", None)
        
        # Cập nhật spreadsheet_id nếu có
        new_sheet_id = validated_data.get("spreadsheet_id", instance.spreadsheet_id)
        instance.spreadsheet_id = new_sheet_id
        instance.save()

        # Cập nhật danh sách phân công cán bộ tức thì trong DB
        if assigned_users is not None:
            current_user_ids = set(instance.assignments.values_list("user_id", flat=True))
            new_user_ids = set(user.id for user in assigned_users)
            
            # Xóa các phân công bị loại bỏ
            removed_user_ids = current_user_ids - new_user_ids
            if removed_user_ids:
                instance.assignments.filter(user_id__in=removed_user_ids).delete()
            
            # Thêm các phân công mới
            added_user_ids = new_user_ids - current_user_ids
            for user_id in added_user_ids:
                user = User.objects.get(id=user_id)
                CampaignFormAssignment.objects.create(campaign_form=instance, user=user)

            # Kích hoạt task ngầm xử lý phân quyền Google Drive
            if instance.spreadsheet_id:
                try:
                    from .tasks import sync_campaign_form_permissions_task
                    sync_campaign_form_permissions_task.delay(instance.id)
                except Exception as e:
                    print(f"[TASK TRIGGER] Error triggering background permission sync: {e}")

        return instance


class CampaignSerializer(serializers.ModelSerializer):
    campaign_forms = CampaignFormSerializer(many=True, read_only=True)
    drive_folder_url = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    forms_count = serializers.SerializerMethodField()

    class Meta:
        model = Campaign
        fields = [
            "id", 
            "title", 
            "code", 
            "description", 
            "start_date", 
            "end_date", 
            "drive_folder_id", 
            "drive_folder_url",
            "is_active", 
            "created_by",
            "created_by_name",
            "forms_count",
            "campaign_forms", 
            "created_at", 
            "updated_at"
        ]
        read_only_fields = ["id", "created_by", "created_by_name", "forms_count", "created_at", "updated_at"]

    def get_forms_count(self, obj):
        return obj.campaign_forms.count()

    def get_created_by_name(self, obj):
        if obj.created_by:
            name = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return name or obj.created_by.username
        return "Hệ thống"

    def get_drive_folder_url(self, obj):
        if obj.drive_folder_id:
            return f"https://drive.google.com/drive/folders/{obj.drive_folder_id}"
        return None
