from rest_framework import serializers
from .models import FormTemplate, FormField

class FormFieldSerializer(serializers.ModelSerializer):
    class Meta:
        model = FormField
        fields = [
            "id", 
            "template", 
            "code", 
            "label", 
            "field_type", 
            "placeholder", 
            "required", 
            "order", 
            "options", 
            "validation_rules"
        ]
        read_only_fields = ["id", "template"]


class FormTemplateSerializer(serializers.ModelSerializer):
    fields = FormFieldSerializer(many=True, required=False)

    class Meta:
        model = FormTemplate
        fields = ["id", "title", "code", "description", "fields", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def create(self, validated_data):
        fields_data = validated_data.pop("fields", [])
        template = FormTemplate.objects.create(**validated_data)
        for field_data in fields_data:
            FormField.objects.create(template=template, **field_data)
        return template

    def update(self, instance, validated_data):
        fields_data = validated_data.pop("fields", None)
        
        # Cập nhật thông tin FormTemplate
        instance.title = validated_data.get("title", instance.title)
        instance.code = validated_data.get("code", instance.code)
        instance.description = validated_data.get("description", instance.description)
        instance.save()

        # Nếu có gửi danh sách fields mới, ta sẽ cập nhật lại (xóa đi tạo lại hoặc đồng bộ)
        if fields_data is not None:
            # Cho phép xóa các fields cũ và ghi đè bằng fields mới để đơn giản hóa giao diện Form Builder
            instance.fields.all().delete()
            for field_data in fields_data:
                FormField.objects.create(template=instance, **field_data)

        return instance
