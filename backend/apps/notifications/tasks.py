import logging
from celery import shared_task
from django.conf import settings
from django.utils import timezone
from datetime import timedelta

logger = logging.getLogger(__name__)


@shared_task(bind=True, ignore_result=True, max_retries=3)
def send_notification_email_task(self, subject, message, recipient_email):
    """
    Celery task to send a single notification email via SMTP.
    Retries up to 3 times on failure with exponential backoff.
    """
    try:
        from apps.core.google_runtime import send_system_email
        send_system_email(subject, message, [recipient_email])
        logger.info(f"Email sent successfully to {recipient_email}")
    except Exception as exc:
        logger.error(f"Failed to send email to {recipient_email}: {exc}")
        raise self.retry(exc=exc, countdown=60 * (self.request.retries + 1))


@shared_task(bind=True, ignore_result=True)
def check_expiring_campaigns_task(self):
    """
    Celery Beat periodic task: scan for campaigns expiring within 2 days (48 hours)
    and notify assigned officers who haven't submitted yet.
    """
    from apps.campaigns.models import Campaign, CampaignFormAssignment
    from apps.campaigns.services import mark_overdue_assignments
    from apps.notifications.models import Notification

    # 1. Tự động chuyển các nhiệm vụ biểu mẫu đã quá hạn sang trạng thái UNCOMPLETED
    try:
        mark_overdue_assignments()
    except Exception as e:
        logger.error(f"Error marking overdue assignments in periodic task: {e}")

    now = timezone.now()
    expiring_threshold = now + timedelta(days=2)

    # Find active campaigns expiring within 48 hours that haven't expired yet
    expiring_campaigns = Campaign.objects.filter(
        is_active=True,
        end_date__gt=now,
        end_date__lte=expiring_threshold,
    )

    notifications_created = 0

    for campaign in expiring_campaigns:
        # Find incomplete assignments for this campaign
        pending_assignments = CampaignFormAssignment.objects.filter(
            campaign_form__campaign=campaign,
            status__in=["DRAFT", "REVISION_REQUIRED"],
        ).select_related("user", "campaign_form__form_template", "campaign_form__campaign")

        for assignment in pending_assignments:
            # Check if we already sent an expiring notification for this assignment today
            already_notified = Notification.objects.filter(
                recipient=assignment.user,
                notification_type="CAMPAIGN_EXPIRING",
                created_at__date=now.date(),
                link__contains=f"/fill-form/{assignment.id}",
            ).exists()

            if already_notified:
                continue

            # Calculate remaining days and hours
            remaining = campaign.end_date - now
            days_left = remaining.days
            hours_left = int((remaining.total_seconds() % 86400) // 3600)

            if days_left > 0:
                time_desc = f"{days_left} ngày {hours_left} giờ"
            else:
                time_desc = f"{hours_left} giờ"

            form_title = assignment.campaign_form.form_template.title
            campaign_title = campaign.title

            from apps.notifications.services import create_notification

            email_subject = f"[Nhắc nhở] Báo cáo biểu mẫu \"{form_title}\" sắp hết hạn nộp ({time_desc} nữa)"
            email_message = (
                f"Kính gửi Anh/Chị,\n\n"
                f"Hệ thống ghi nhận biểu mẫu báo cáo của Anh/Chị sắp đến hạn nộp nhưng vẫn chưa được thực hiện hoàn tất.\n\n"
                f"Thông tin chi tiết:\n"
                f"- Đợt báo cáo: {campaign_title}\n"
                f"- Biểu mẫu: {form_title}\n"
                f"- Thời gian còn lại: {time_desc} (Hạn cuối: {campaign.end_date.strftime('%d/%m/%Y %H:%M')})\n\n"
                f"Anh/Chị vui lòng truy cập đường dẫn dưới đây để thực hiện nhập dữ liệu và hoàn thành nộp báo cáo trước thời hạn:\n"
                f"Đường dẫn: {settings.FRONTEND_URL}/fill-form/{assignment.id}\n\n"
                f"Trân trọng,\n"
                f"Ban quản trị hệ thống."
            )

            create_notification(
                recipient=assignment.user,
                notification_type="CAMPAIGN_EXPIRING",
                title=f"⏰ Sắp hết hạn: {campaign_title}",
                message=(
                    f"Đợt báo cáo \"{campaign_title}\" sẽ hết hạn trong {time_desc} nữa. "
                    f"Biểu mẫu \"{form_title}\" chưa được nộp. "
                    f"Vui lòng hoàn thành và nộp báo cáo trước thời hạn."
                ),
                link=f"/fill-form/{assignment.id}",
                sender=None,
                send_email=True,
                email_subject=email_subject,
                email_message=email_message,
            )
            notifications_created += 1

    logger.info(
        f"Expiring campaign check completed: {notifications_created} notifications created."
    )
