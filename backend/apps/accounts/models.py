from django.contrib.auth.models import AbstractUser, UserManager as DjangoUserManager
from django.db import models


class UserManager(DjangoUserManager):
    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault('role', 'ADMIN')
        return super().create_superuser(username, email, password, **extra_fields)


class User(AbstractUser):
    # Định nghĩa các vai trò trong hệ thống
    ADMIN = 'ADMIN'
    SUB_ADMIN = 'SUB_ADMIN'
    USER = 'USER'
    
    ROLE_CHOICES = (
        (ADMIN, 'Quản trị viên cấp cao (Admin chính)'),
        (SUB_ADMIN, 'Quản trị viên phụ (Sub-Admin)'),
        (USER, 'Cán bộ'),
    )
    
    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES,
        default=USER,
        verbose_name="Vai trò"
    )
    
    # Quan hệ với đơn vị công tác
    organization = models.ForeignKey(
        'organizations.Organization',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='users',
        verbose_name="Đơn vị công tác"
    )
    
    phone_number = models.CharField(
        max_length=15,
        blank=True,
        verbose_name="Số điện thoại"
    )

    # Stable identifier from the verified Google ID token. Email addresses can
    # change, so subsequent Google logins are bound to this immutable subject.
    google_sub = models.CharField(
        max_length=255,
        unique=True,
        null=True,
        blank=True,
        verbose_name="Google Account ID",
    )

    objects = UserManager()
    
    class Meta:
        verbose_name = "Người dùng"
        verbose_name_plural = "Danh sách người dùng"
        db_table = "users"
        constraints = [
            models.UniqueConstraint(
                models.functions.Lower("email"),
                condition=~models.Q(email=""),
                name="users_email_ci_unique_nonempty",
            ),
        ]

    def __str__(self):
        return f"{self.username} - {self.get_role_display()}"
