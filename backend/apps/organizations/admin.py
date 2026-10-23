from django.contrib import admin
from .models import Organization


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'code', 'address', 'parent', 'created_at')
    search_fields = ('name', 'code', 'address')
    list_filter = ('created_at',)
    raw_id_fields = ('parent',)
