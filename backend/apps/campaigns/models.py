from django.db import models
from django.conf import settings
from apps.form_templates.models import FormTemplate

class Campaign(models.Model):
    title = models.CharField(max_length=255, verbose_name="Tên Folder tổng")
    code = models.CharField(max_length=100, unique=True, verbose_name="Mã Folder tổng")
    description = models.TextField(blank=True, null=True, verbose_name="Mô tả")
    start_date = models.DateTimeField(verbose_name="Thời gian bắt đầu")
    end_date = models.DateTimeField(verbose_name="Thời hạn nộp (Deadline)")
    drive_folder_id = models.CharField(
        max_length=255, 
        blank=True, 
        null=True, 
        verbose_name="Google Drive Folder ID"
    )
    is_active = models.BooleanField(default=True, verbose_name="Trạng thái hoạt động")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_campaigns",
        verbose_name="Người tạo đợt"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày tạo")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Ngày cập nhật")

    class Meta:
        db_table = "campaigns"
        verbose_name = "Folder tổng (Đợt thu thập)"
        verbose_name_plural = "Danh sách Folder tổng"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({self.code})"

    def delete(self, *args, **kwargs):
        drive_folder_id = self.drive_folder_id
        super().delete(*args, **kwargs)
        if drive_folder_id:
            import threading
            from .google_services import delete_drive_object
            threading.Thread(target=delete_drive_object, args=[drive_folder_id]).start()


class CampaignForm(models.Model):
    campaign = models.ForeignKey(
        Campaign, 
        related_name="campaign_forms", 
        on_delete=models.CASCADE,
        verbose_name="Folder tổng"
    )
    form_template = models.ForeignKey(
        FormTemplate, 
        on_delete=models.CASCADE,
        verbose_name="Mẫu Excel"
    )
    spreadsheet_id = models.CharField(
        max_length=255, 
        blank=True, 
        null=True, 
        verbose_name="Google Sheet Spreadsheet ID"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày gán")

    class Meta:
        db_table = "campaign_forms"
        verbose_name = "Mẫu Excel trong đợt"
        verbose_name_plural = "Các mẫu Excel trong đợt"
        unique_together = ("campaign", "form_template")

    def __str__(self):
        return f"{self.form_template.title} - {self.campaign.title}"

    def delete(self, *args, **kwargs):
        spreadsheet_id = self.spreadsheet_id
        super().delete(*args, **kwargs)
        if spreadsheet_id:
            import threading
            from .google_services import delete_drive_object
            threading.Thread(target=delete_drive_object, args=[spreadsheet_id]).start()


class CampaignFormAssignment(models.Model):
    STATUS_CHOICES = [
        ("DRAFT", "Nháp (Draft)"),
        ("SUBMITTED", "Đã nộp (Submitted)"),
        ("APPROVED", "Đã duyệt (Approved)"),
        ("REVISION_REQUIRED", "Yêu cầu sửa đổi (Revision Required)"),
        ("UNCOMPLETED", "Không hoàn thành (Quá hạn)"),
    ]

    DRIVE_PERMISSION_CHOICES = [
        ("PENDING", "Đang xử lý"),
        ("GRANTED", "Đã cấp quyền"),
        ("FAILED", "Chưa cấp quyền / Lỗi email"),
    ]

    campaign_form = models.ForeignKey(
        CampaignForm, 
        related_name="assignments", 
        on_delete=models.CASCADE,
        verbose_name="Mẫu Excel trong đợt"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        related_name="form_assignments", 
        on_delete=models.CASCADE,
        verbose_name="Cán bộ thực hiện"
    )
    status = models.CharField(
        max_length=50, 
        choices=STATUS_CHOICES, 
        default="DRAFT",
        verbose_name="Trạng thái"
    )
    drive_permission_status = models.CharField(
        max_length=20,
        choices=DRIVE_PERMISSION_CHOICES,
        default="PENDING",
        verbose_name="Trạng thái phân quyền Drive"
    )
    drive_permission_error = models.TextField(
        blank=True,
        null=True,
        verbose_name="Chi tiết lỗi phân quyền Drive"
    )
    comment = models.TextField(
        blank=True, 
        null=True, 
        verbose_name="Ý kiến phản hồi/Lý do yêu cầu sửa đổi"
    )
    sheet_tab_id = models.IntegerField(
        null=True, 
        blank=True, 
        verbose_name="Google Sheet Tab ID (gid)"
    )
    sheet_tab_name = models.CharField(
        max_length=255, 
        null=True, 
        blank=True, 
        verbose_name="Tên Tab Google Sheet"
    )
    assigned_at = models.DateTimeField(auto_now_add=True, verbose_name="Ngày phân công")
    submitted_at = models.DateTimeField(blank=True, null=True, verbose_name="Ngày nộp")

    class Meta:
        db_table = "campaign_form_assignments"
        verbose_name = "Nhiệm vụ gán"
        verbose_name_plural = "Phân công nhiệm vụ"
        unique_together = ("campaign_form", "user")

    def __str__(self):
        return f"{self.user.username} - {self.campaign_form}"


from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

@receiver(post_delete, sender=CampaignForm)
def cleanup_campaign_form_related_objects(sender, instance, **kwargs):
    # 1. Delete associated FormTemplate if it is no longer used by any CampaignForm
    if instance.form_template_id:
        try:
            other_refs = CampaignForm.objects.filter(form_template_id=instance.form_template_id).exists()
            if not other_refs:
                FormTemplate.objects.filter(id=instance.form_template_id).delete()
        except Exception:
            pass

    # 2. Cleanup Google Sheet on Drive (covers cascade delete where delete() method is bypassed)
    if instance.spreadsheet_id:
        try:
            import threading
            from .google_services import delete_drive_object
            threading.Thread(target=delete_drive_object, args=[instance.spreadsheet_id]).start()
        except Exception:
            pass


@receiver(post_delete, sender=Campaign)
def cleanup_campaign_related_objects(sender, instance, **kwargs):
    if instance.drive_folder_id:
        try:
            import threading
            from .google_services import delete_drive_object
            threading.Thread(target=delete_drive_object, args=[instance.drive_folder_id]).start()
        except Exception:
            pass


@receiver(post_save, sender=CampaignFormAssignment)
def notify_assignment_created(sender, instance, created, **kwargs):
    """Send notification to officer when they receive a new assignment."""
    if not created:
        return

    try:
        from apps.notifications.services import create_notification

        campaign_title = instance.campaign_form.campaign.title
        form_title = instance.campaign_form.form_template.title
        deadline = instance.campaign_form.campaign.end_date

        create_notification(
            recipient=instance.user,
            notification_type="ASSIGNMENT_CREATED",
            title=f"📋 Nhiệm vụ mới: {form_title}",
            message=(
                f"Bạn vừa được phân công báo cáo biểu mẫu \"{form_title}\" "
                f"trong đợt \"{campaign_title}\". "
                f"Hạn nộp: {deadline.strftime('%d/%m/%Y %H:%M')}. "
                f"Vui lòng hoàn thành và nộp báo cáo trước thời hạn."
            ),
            link=f"/fill-form/{instance.id}",
            sender=None,
            send_email=False,
        )
    except Exception as e:
        import logging
        logging.getLogger(__name__).error(f"Failed to send assignment notification: {e}")
