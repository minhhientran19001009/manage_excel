from rest_framework import serializers
from .models import User


class UserSerializer(serializers.ModelSerializer):
    organization_name = serializers.ReadOnlyField(source='organization.name')
    password = serializers.CharField(write_only=True, required=False, min_length=6)

    class Meta:
        model = User
        fields = [
            'id', 
            'username', 
            'email', 
            'first_name', 
            'last_name', 
            'role', 
            'organization', 
            'organization_name', 
            'phone_number', 
            'is_active', 
            'date_joined', 
            'password'
        ]
        read_only_fields = ['date_joined']

    def validate(self, attrs):
        role = attrs.get('role', getattr(self.instance, 'role', User.USER))
        raw_email = attrs.get('email', getattr(self.instance, 'email', ''))
        email = User.objects.normalize_email(raw_email or '').strip().lower()

        if role == User.USER and not email:
            raise serializers.ValidationError({
                'email': 'Cán bộ bắt buộc phải có địa chỉ Gmail/Google Workspace để đăng nhập.'
            })

        organization = attrs.get('organization', getattr(self.instance, 'organization', None))
        if role == User.USER and not organization:
            raise serializers.ValidationError({
                'organization': 'Cán bộ bắt buộc phải thuộc một đơn vị công tác.'
            })

        if email:
            duplicate_qs = User.objects.filter(email__iexact=email)
            if self.instance:
                duplicate_qs = duplicate_qs.exclude(pk=self.instance.pk)
            if duplicate_qs.exists():
                raise serializers.ValidationError({
                    'email': 'Địa chỉ email này đã được sử dụng bởi một tài khoản khác.'
                })
            attrs['email'] = email

        # Officers use their Google email as the Django username internally.
        # Admin accounts keep their existing password-login username.
        if role == User.USER:
            attrs['username'] = email

        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password', None)
        user = User(**validated_data)
        if user.role == User.USER:
            user.set_unusable_password()
        elif password:
            user.set_password(password)
        else:
            # Set a default random password if not provided
            user.set_unusable_password()
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if instance.role == User.USER:
            instance.set_unusable_password()
        elif password:
            instance.set_password(password)
        instance.save()
        return instance
