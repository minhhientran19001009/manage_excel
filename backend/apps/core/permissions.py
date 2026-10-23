from rest_framework import permissions


class IsAdminUserRole(permissions.BasePermission):
    """
    Cho phép Quản trị viên cấp cao (ADMIN) và Quản trị viên phụ (SUB_ADMIN) truy cập.
    """
    def has_permission(self, request, view):
        return bool(
            request.user and 
            request.user.is_authenticated and 
            (request.user.role in ['ADMIN', 'SUB_ADMIN'] or request.user.is_superuser)
        )


class IsSuperAdminRole(permissions.BasePermission):
    """
    Chỉ cho phép Quản trị viên cấp cao (ADMIN) hoặc superuser truy cập.
    Dùng cho các tác vụ nhạy cảm như quản lý phân quyền Admin phụ hoặc cấu hình hệ thống.
    """
    def has_permission(self, request, view):
        return bool(
            request.user and 
            request.user.is_authenticated and 
            (request.user.role == 'ADMIN' or request.user.is_superuser)
        )
