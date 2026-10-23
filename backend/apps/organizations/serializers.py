from rest_framework import serializers
from .models import Organization


class OrganizationSerializer(serializers.ModelSerializer):
    parent_name = serializers.ReadOnlyField(source='parent.name')
    
    class Meta:
        model = Organization
        fields = [
            'id', 
            'name', 
            'code', 
            'address',
            'parent', 
            'parent_name', 
            'created_at', 
            'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']
        extra_kwargs = {
            'code': {'required': False, 'allow_blank': True},
            'parent': {'required': False, 'allow_null': True}
        }

    def validate_parent(self, value):
        """
        Ensure that an organization cannot be its own parent,
        and verify there are no circular dependencies.
        """
        if not value:
            return value
            
        if self.instance and value == self.instance:
            raise serializers.ValidationError("An organization cannot be its own parent.")
            
        # Basic circular dependency check
        current = value
        while current is not None:
            if self.instance and current == self.instance:
                raise serializers.ValidationError("Circular dependency detected in organization hierarchy.")
            current = current.parent
            
        return value
