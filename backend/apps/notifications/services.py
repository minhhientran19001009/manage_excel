import logging
import threading
from .models import Notification

logger = logging.getLogger(__name__)


def create_notification(
    recipient,
    notification_type,
    title,
    message,
    link="",
    sender=None,
    send_email=False,
    email_subject=None,
    email_message=None,
):
    """
    Create an in-app notification and optionally send an email.

    Args:
        recipient: User object receiving the notification.
        notification_type: One of Notification.TYPE_CHOICES.
        title: Short title text.
        message: Detailed message text.
        link: Frontend URL path for navigation.
        sender: User object who triggered the action (optional).
        send_email: Whether to send email notification (default True).
        email_subject: Custom email subject (optional).
        email_message: Custom email message body (optional).
    Returns:
        The created Notification instance.
    """
    notification = Notification.objects.create(
        recipient=recipient,
        sender=sender,
        notification_type=notification_type,
        title=title,
        message=message,
        link=link,
    )

    # Send email notification in background thread (non-blocking)
    if send_email and recipient.email:
        subject_to_send = email_subject if email_subject is not None else title
        message_to_send = email_message if email_message is not None else message
        try:
            from .tasks import send_notification_email_task

            send_notification_email_task.delay(
                subject=subject_to_send,
                message=message_to_send,
                recipient_email=recipient.email,
            )
        except Exception:
            # Fallback: use threading if Celery worker is not running
            logger.warning(
                "Celery unavailable, sending email via background thread."
            )
            threading.Thread(
                target=_send_email_sync,
                args=(subject_to_send, message_to_send, recipient.email),
                daemon=True,
            ).start()

    return notification


def _send_email_sync(subject, message, recipient_email):
    """Synchronous email sending helper used as Celery fallback."""
    try:
        from apps.core.google_runtime import send_system_email
        send_system_email(subject, message, [recipient_email], fail_silently=True)
    except Exception as e:
        logger.error(f"Failed to send email to {recipient_email}: {e}")
