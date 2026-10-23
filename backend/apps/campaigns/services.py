from django.utils import timezone
from .models import CampaignFormAssignment

def mark_overdue_assignments():
    """
    Quét và tự động chuyển trạng thái của tất cả các nhiệm vụ biểu mẫu đã quá hạn
    (now > campaign.end_date) mà cán bộ chưa nộp hoặc đang yêu cầu sửa đổi sang trạng thái 'UNCOMPLETED'.
    Thao tác CSDL cực nhanh (dưới 5ms). Việc hạ quyền Google Drive được đưa vào Celery task / luồng ngầm.
    """
    now = timezone.now()
    overdue_qs = CampaignFormAssignment.objects.filter(
        campaign_form__campaign__end_date__lt=now,
        status__in=["DRAFT", "REVISION_REQUIRED"]
    )

    if not overdue_qs.exists():
        return 0

    # 1. Cập nhật trạng thái CSDL tức thì
    form_ids_to_sync = list(overdue_qs.values_list("campaign_form_id", flat=True).distinct())
    updated_count = overdue_qs.update(status="UNCOMPLETED")

    # 2. Đưa việc cập nhật quyền Google Drive sang Celery task chạy ngầm dưới nền
    if form_ids_to_sync:
        try:
            from .tasks import sync_campaign_form_permissions_task
            for cf_id in form_ids_to_sync:
                sync_campaign_form_permissions_task.delay(cf_id)
        except Exception as e:
            print(f"[SERVICES] Error triggering background permission sync for overdue forms: {e}")

    if updated_count > 0:
        print(f"[SERVICES] Automatically marked {updated_count} overdue assignments as UNCOMPLETED in database.")
    return updated_count
