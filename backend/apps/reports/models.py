from datetime import timedelta

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils import timezone


def default_report_end_date():
    """Default deadline for report batch (None until configured)."""
    return None


class ReportBatch(models.Model):
    """Một đợt báo cáo được tạo từ file tổng Google Sheets của admin."""

    STATUS_CHOICES = [
        ('DRAFT', 'Nháp'),
        ('DEPLOYING', 'Đang tạo file'),
        ('ACTIVE', 'Đang hoạt động'),
        ('FAILED', 'Có lỗi triển khai'),
        ('CLOSED', 'Đã kết thúc'),
    ]

    title = models.CharField(max_length=255, verbose_name='Tên đợt báo cáo')
    code = models.CharField(max_length=100, unique=True, verbose_name='Mã đợt báo cáo')
    description = models.TextField(blank=True, default='', verbose_name='Mô tả')
    template_spreadsheet_id = models.CharField(max_length=255, blank=True, default='', verbose_name='ID file tổng Google Sheets')
    drive_folder_id = models.CharField(max_length=255, blank=True, default='', verbose_name='Thư mục Drive của đợt')
    directory_sheet_name = models.CharField(max_length=100, default='DS', verbose_name='Tab danh sách')
    journal_sheet_name = models.CharField(max_length=100, default='Nhật ký', verbose_name='Tab nhật ký')
    completion_named_range = models.CharField(max_length=120, default='MANAGEEXCEL_HOAN_THANH', verbose_name='Tên vùng checkbox hoàn thành')
    start_date = models.DateTimeField(null=True, blank=True, default=None, verbose_name='Thời gian bắt đầu')
    end_date = models.DateTimeField(null=True, blank=True, default=None, verbose_name='Hạn hoàn thành')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='report_batches')
    selected_organizations = models.ManyToManyField(
        'organizations.Organization', blank=True, related_name='selected_report_batches',
        verbose_name='Đơn vị đã chọn',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'report_batches'
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.code} - {self.title}'

    def delete(self, *args, **kwargs):
        drive_folder_id = self.drive_folder_id
        super().delete(*args, **kwargs)
        if drive_folder_id:
            import threading
            from apps.campaigns.google_services import delete_drive_object
            try:
                threading.Thread(target=delete_drive_object, args=[drive_folder_id]).start()
            except Exception as e:
                print(f"[REPORTS] Failed to delete drive folder {drive_folder_id}: {e}")

    @property
    def template_url(self):
        if not self.template_spreadsheet_id:
            return None
        return f'https://docs.google.com/spreadsheets/d/{self.template_spreadsheet_id}/edit'

    @property
    def drive_folder_url(self):
        if not self.drive_folder_id:
            return None
        return f'https://drive.google.com/drive/folders/{self.drive_folder_id}'


@receiver(post_delete, sender=ReportBatch)
def cleanup_report_batch_drive_folder(sender, instance, **kwargs):
    drive_folder_id = getattr(instance, 'drive_folder_id', None)
    if drive_folder_id:
        try:
            import threading
            from apps.campaigns.google_services import delete_drive_object
            threading.Thread(target=delete_drive_object, args=[drive_folder_id]).start()
        except Exception:
            pass


class OrganizationReport(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Đang tạo file'),
        ('READY', 'Chưa nhập số liệu'),
        ('IN_PROGRESS', 'Đang nhập'),
        ('COMPLETED', 'Đã hoàn thành biểu'),
        ('OVERDUE', 'Quá hạn'),
        ('SYNC_ERROR', 'Lỗi đồng bộ'),
    ]
    ACCESS_LOCK_CHOICES = [
        ('WRITABLE', 'Được chỉnh sửa'),
        ('LOCKING', 'Đang khóa'),
        ('LOCKED', 'Đã khóa'),
        ('FAILED', 'Khóa thất bại'),
    ]

    batch = models.ForeignKey(ReportBatch, on_delete=models.CASCADE, related_name='organization_reports')
    organization = models.ForeignKey('organizations.Organization', on_delete=models.PROTECT, related_name='report_files')
    spreadsheet_id = models.CharField(max_length=255, blank=True, default='')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    progress_percent = models.PositiveSmallIntegerField(default=0)
    completed_at = models.DateTimeField(null=True, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    sync_error = models.TextField(blank=True, default='')
    directory_row = models.PositiveIntegerField(null=True, blank=True, verbose_name='Dòng trong tab DS')
    access_lock_status = models.CharField(
        max_length=20, choices=ACCESS_LOCK_CHOICES, default='WRITABLE',
        verbose_name='Trạng thái khóa chỉnh sửa',
    )
    access_lock_started_at = models.DateTimeField(null=True, blank=True)
    access_locked_at = models.DateTimeField(null=True, blank=True)
    access_lock_error = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'organization_reports'
        constraints = [
            models.UniqueConstraint(fields=['batch', 'organization'], name='unique_report_per_batch_organization'),
        ]
        ordering = ['organization__code', 'organization__name']

    def __str__(self):
        return f'{self.batch.code} - {self.organization.name}'

    @property
    def spreadsheet_url(self):
        if not self.spreadsheet_id:
            return None
        return f'https://docs.google.com/spreadsheets/d/{self.spreadsheet_id}/edit'


class OrganizationReportEditor(models.Model):
    PERMISSION_CHOICES = [
        ('PENDING', 'Đang cấp quyền'),
        ('GRANTED', 'Đã cấp quyền'),
        ('FAILED', 'Cấp quyền thất bại'),
    ]

    report = models.ForeignKey(OrganizationReport, on_delete=models.CASCADE, related_name='editors')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='organization_report_access')
    permission_status = models.CharField(max_length=20, choices=PERMISSION_CHOICES, default='PENDING')
    permission_error = models.TextField(blank=True, default='')
    reminder_acknowledged_at = models.DateTimeField(
        null=True, blank=True,
        verbose_name='Thời điểm cán bộ đánh dấu đã đọc thông báo',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'organization_report_editors'
        constraints = [
            models.UniqueConstraint(fields=['report', 'user'], name='unique_editor_per_organization_report'),
        ]

    def __str__(self):
        return f'{self.report} - {self.user.email or self.user.username}'


class ReportSyncRun(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Đang chờ'),
        ('RUNNING', 'Đang đồng bộ'),
        ('COMPLETED', 'Hoàn thành'),
        ('PARTIAL', 'Hoàn thành một phần'),
        ('FAILED', 'Thất bại'),
    ]
    TRIGGER_CHOICES = [
        ('MANUAL', 'Thủ công'),
        ('SCHEDULED', 'Tự động'),
    ]

    batch = models.ForeignKey(ReportBatch, on_delete=models.CASCADE, related_name='sync_runs')
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='requested_report_sync_runs',
    )
    trigger = models.CharField(max_length=20, choices=TRIGGER_CHOICES, default='MANUAL')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    total_reports = models.PositiveIntegerField(default=0)
    processed_reports = models.PositiveIntegerField(default=0)
    succeeded_reports = models.PositiveIntegerField(default=0)
    failed_reports = models.PositiveIntegerField(default=0)
    error_message = models.TextField(blank=True, default='')
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'report_sync_runs'
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['batch'],
                condition=Q(status__in=['PENDING', 'RUNNING']),
                name='unique_active_sync_run_per_batch',
            ),
        ]

    @property
    def progress_percent(self):
        if not self.total_reports:
            return 100
        return min(100, round(self.processed_reports * 100 / self.total_reports))


class ReportSyncRunItem(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Đang chờ'),
        ('SUCCESS', 'Thành công'),
        ('FAILED', 'Thất bại'),
    ]

    run = models.ForeignKey(ReportSyncRun, on_delete=models.CASCADE, related_name='items')
    report = models.ForeignKey(OrganizationReport, on_delete=models.CASCADE, related_name='sync_run_items')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    attempts = models.PositiveSmallIntegerField(default=0)
    error_message = models.TextField(blank=True, default='')
    last_attempt_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'report_sync_run_items'
        ordering = ['attempts', 'id']
        constraints = [
            models.UniqueConstraint(fields=['run', 'report'], name='unique_report_per_sync_run'),
        ]
