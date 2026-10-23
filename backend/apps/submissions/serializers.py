from rest_framework import serializers
from .models import SubmissionRow

class SubmissionRowSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubmissionRow
        fields = [
            "id", 
            "assignment", 
            "row_uuid", 
            "row_order", 
            "data_jsonb", 
            "created_at", 
            "updated_at"
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
