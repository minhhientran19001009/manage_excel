import math
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.core.cache import cache
from django.db import close_old_connections, transaction
from django.db.models import Q
from django.utils import timezone

from apps.core.google_runtime import get_runtime_google_config

from .models import OrganizationReport, ReportBatch, ReportSyncRun, ReportSyncRunItem


@shared_task(bind=True, max_retries=2, default_retry_delay=30)
def create_report_batch_folder_task(self, batch_id):
    """Create the private Drive folder as soon as an admin creates a reporting period."""
    from .google_services import create_drive_folder, share_drive_object

    try:
        batch = ReportBatch.objects.select_related('created_by').get(id=batch_id)
        if batch.drive_folder_id:
            return batch.drive_folder_id
        folder_id = create_drive_folder(batch.title)
        if not folder_id:
            raise RuntimeError('Không thể tạo thư mục Google Drive cho đợt báo cáo.')
        batch.drive_folder_id = folder_id
        batch.save(update_fields=['drive_folder_id', 'updated_at'])
        creator_email = (batch.created_by.email or '').strip().lower() if batch.created_by else ''
        configured_email = get_runtime_google_config().admin_email
        # The legacy local admin uses admin@example.com, which is not a Google
        # account. The configured Drive admin was already granted access by
        # create_drive_folder; only grant an additional real creator address.
        if creator_email and creator_email != configured_email and not creator_email.endswith('@example.com'):
            share_drive_object(folder_id, email=creator_email, role='writer', perm_type='user')
        return folder_id
    except Exception as exc:
        raise self.retry(exc=exc)


def _deploy_one_report_file(report_id):
    """Worker-thread body; DS is intentionally updated once by the coordinator."""
    close_old_connections()
    try:
        report = OrganizationReport.objects.select_related('batch', 'batch__created_by', 'organization').get(id=report_id)
        if not report.spreadsheet_id:
            from .google_services import create_organization_report_file
            create_organization_report_file(report, mark_ready=False, validate_template=False)
            report.refresh_from_db()
        from .google_services import sync_report_permissions
        sync_report_permissions(report, raise_errors=True)
        return report_id, None
    except Exception as exc:
        print(f'[REPORT DEPLOY] report_id={report_id} failed: {exc}')
        return report_id, exc
    finally:
        close_old_connections()


def _cache_deployment_result(batch, status):
    total = batch.organization_reports.count()
    failed = batch.organization_reports.filter(status='SYNC_ERROR').count()
    pending = batch.organization_reports.filter(status='PENDING').count()
    succeeded = max(0, total - failed - pending)
    result = {
        'batch': batch.id,
        'status': status,
        'total_reports': total,
        'processed_reports': succeeded + failed,
        'succeeded_reports': succeeded,
        'failed_reports': failed,
        'pending_reports': pending,
        'progress_percent': round((succeeded + failed) * 100 / total) if total else 100,
        'completed_at': timezone.now().isoformat() if not pending else None,
    }
    cache.set(
        f'reports:deploy:result:{batch.id}', result,
        timeout=getattr(settings, 'REPORT_DEPLOY_RESULT_TTL', 900),
    )
    return result


@shared_task(bind=True, max_retries=5, ignore_result=True)
def process_report_deployment_task(self, batch_id):
    """Create a bounded global chunk, then write all completed links to DS once."""
    global_lock = 'reports:deploy:global-chunk-lock'
    if not cache.add(global_lock, str(batch_id), timeout=900):
        self.apply_async(args=[batch_id], countdown=5)
        return False
    try:
        batch = ReportBatch.objects.filter(id=batch_id).first()
        if not batch or batch.status != 'DEPLOYING':
            return False

        next_allowed_at = float(cache.get('reports:deploy:next-chunk-at') or 0)
        now_timestamp = time.time()
        if next_allowed_at > now_timestamp:
            self.apply_async(args=[batch_id], countdown=max(1, math.ceil(next_allowed_at - now_timestamp)))
            return False

        chunk_size = max(1, getattr(settings, 'REPORT_DEPLOY_CHUNK_SIZE', 8))
        window_seconds = max(1, getattr(settings, 'REPORT_DEPLOY_WINDOW_SECONDS', 60))
        concurrency = max(1, min(chunk_size, getattr(settings, 'REPORT_DEPLOY_CONCURRENCY', 3)))
        max_attempts = max(1, getattr(settings, 'REPORT_DEPLOY_MAX_ATTEMPTS', 5))
        reports = list(
            batch.organization_reports.filter(status='PENDING')
            .order_by('updated_at', 'id')[:chunk_size]
        )
        if not reports:
            final_status = 'FAILED' if batch.organization_reports.filter(status='SYNC_ERROR').exists() else 'ACTIVE'
            ReportBatch.objects.filter(id=batch.id).update(status=final_status)
            batch.status = final_status
            _cache_deployment_result(batch, 'PARTIAL' if final_status == 'FAILED' else 'COMPLETED')
            return True

        cache.set(
            'reports:deploy:next-chunk-at', now_timestamp + window_seconds,
            timeout=window_seconds * 2,
        )
        report_ids = [report.id for report in reports]
        results = []
        retry_backoff = 0
        with ThreadPoolExecutor(max_workers=concurrency, thread_name_prefix='report-deploy') as executor:
            futures = [executor.submit(_deploy_one_report_file, report_id) for report_id in report_ids]
            for future in as_completed(futures):
                results.append(future.result())

        successful_ids = []
        for report_id, error in results:
            attempt_key = f'reports:deploy:attempts:{report_id}'
            attempts = int(cache.get(attempt_key) or 0) + 1
            cache.set(attempt_key, attempts, timeout=24 * 60 * 60)
            if error is None:
                successful_ids.append(report_id)
                continue
            terminal = not _is_transient_google_error(error) or attempts >= max_attempts
            print(
                f'[REPORT DEPLOY] report_id={report_id} attempt={attempts} '
                f'terminal={terminal} error={error}'
            )
            OrganizationReport.objects.filter(id=report_id).update(
                status='SYNC_ERROR' if terminal else 'PENDING',
                sync_error=str(error),
                updated_at=timezone.now(),
            )
            if terminal:
                cache.delete(attempt_key)
            else:
                retry_backoff = max(retry_backoff, min(240, 30 * (2 ** (attempts - 1))))

        if successful_ids:
            from .google_services import update_directory_rows
            successful_reports = list(
                OrganizationReport.objects.select_related('batch', 'organization')
                .filter(id__in=successful_ids)
            )
            # DS must receive the final business status, even though the DB
            # remains PENDING until the grouped write succeeds.
            for report in successful_reports:
                report.status = 'READY'
                report.sync_error = ''
            try:
                update_directory_rows(successful_reports)
            except Exception as exc:
                transient = _is_transient_google_error(exc)
                for report in successful_reports:
                    attempt_key = f'reports:deploy:attempts:{report.id}'
                    attempts = int(cache.get(attempt_key) or 1)
                    terminal = not transient or attempts >= max_attempts
                    OrganizationReport.objects.filter(id=report.id).update(
                        status='SYNC_ERROR' if terminal else 'PENDING',
                        sync_error=f'Không thể cập nhật tab DS: {exc}',
                        updated_at=timezone.now(),
                    )
                    if terminal:
                        cache.delete(attempt_key)
                    else:
                        retry_backoff = max(retry_backoff, min(240, 30 * (2 ** (attempts - 1))))
            else:
                OrganizationReport.objects.filter(id__in=successful_ids).update(status='READY', sync_error='')
                for report_id in successful_ids:
                    cache.delete(f'reports:deploy:attempts:{report_id}')

        batch.refresh_from_db()
        pending_exists = batch.organization_reports.filter(status='PENDING').exists()
        if pending_exists:
            _cache_deployment_result(batch, 'RUNNING')
            quota_delay = max(1, math.ceil(now_timestamp + window_seconds - time.time()))
            delay = max(quota_delay, retry_backoff)
            self.apply_async(args=[batch.id], countdown=delay)
        else:
            final_status = 'FAILED' if batch.organization_reports.filter(status='SYNC_ERROR').exists() else 'ACTIVE'
            ReportBatch.objects.filter(id=batch.id).update(status=final_status)
            batch.status = final_status
            _cache_deployment_result(batch, 'PARTIAL' if final_status == 'FAILED' else 'COMPLETED')
        return True
    except Exception as exc:
        countdown = min(240, 30 * (2 ** self.request.retries))
        raise self.retry(exc=exc, countdown=countdown)
    finally:
        cache.delete(global_lock)


@shared_task(ignore_result=True)
def deploy_organization_report_task(report_id):
    """Compatibility wrapper for existing per-report retry actions/queued jobs."""
    report = OrganizationReport.objects.filter(id=report_id).first()
    if not report:
        return False
    OrganizationReport.objects.filter(id=report_id).update(status='PENDING', sync_error='')
    ReportBatch.objects.filter(id=report.batch_id).update(status='DEPLOYING')
    cache.delete(f'reports:deploy:result:{report.batch_id}')
    process_report_deployment_task.delay(report.batch_id)
    return True


@shared_task(bind=True, max_retries=2, default_retry_delay=60, ignore_result=True)
def lock_organization_report_access_task(self, report_id):
    """Make one expired organization file read-only for all assigned officers."""
    from .google_services import lock_report_editor_permissions

    report = OrganizationReport.objects.select_related(
        'batch', 'batch__created_by', 'organization',
    ).filter(id=report_id).first()
    if not report or report.access_lock_status == 'LOCKED':
        return True
    try:
        lock_report_editor_permissions(report)
        now = timezone.now()
        report.access_lock_status = 'LOCKED'
        report.access_locked_at = now
        report.access_lock_error = ''
        report.save(update_fields=[
            'access_lock_status', 'access_locked_at', 'access_lock_error', 'updated_at',
        ])
        if not report.batch.organization_reports.exclude(
            access_lock_status='LOCKED',
        ).exists():
            ReportBatch.objects.filter(id=report.batch_id).update(status='CLOSED')
        return True
    except Exception as exc:
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc, countdown=60 * (2 ** self.request.retries))
        report.access_lock_status = 'FAILED'
        report.access_lock_error = str(exc)
        report.save(update_fields=['access_lock_status', 'access_lock_error', 'updated_at'])
        return False


@shared_task(ignore_result=True)
def lock_expired_report_access_task():
    """Queue at most 40 newly expired organization files each minute."""
    now = timezone.now()
    stale_before = now - timedelta(minutes=15)
    OrganizationReport.objects.filter(
        access_lock_status='LOCKING',
        access_lock_started_at__lt=stale_before,
    ).update(access_lock_status='WRITABLE', access_lock_started_at=None)

    chunk_size = getattr(settings, 'REPORT_ACCESS_LOCK_CHUNK_SIZE', 40)
    report_ids = list(
        OrganizationReport.objects.filter(
            batch__end_date__lte=now,
            access_lock_status='WRITABLE',
        ).exclude(spreadsheet_id='').order_by('batch__end_date', 'id')
        .values_list('id', flat=True)[:chunk_size]
    )
    queued = 0
    for report_id in report_ids:
        claimed = OrganizationReport.objects.filter(
            id=report_id, access_lock_status='WRITABLE',
        ).update(
            access_lock_status='LOCKING', access_lock_started_at=now,
            access_lock_error='',
        )
        if claimed:
            lock_organization_report_access_task.delay(report_id)
            queued += 1
    return queued


def create_report_sync_run(batch_id, trigger='MANUAL', requested_by_id=None):
    """Create one locked synchronization run for a report batch."""
    with transaction.atomic():
        batch = ReportBatch.objects.select_for_update().get(id=batch_id)
        active = batch.sync_runs.filter(status__in=['PENDING', 'RUNNING']).first()
        if active:
            return active, False
        report_ids = list(
            batch.organization_reports.exclude(spreadsheet_id='').values_list('id', flat=True)
        )
        if not report_ids:
            raise ValueError('Chưa có file đơn vị nào để cập nhật tiến độ.')
        run = ReportSyncRun.objects.create(
            batch=batch,
            requested_by_id=requested_by_id,
            trigger=trigger,
            total_reports=len(report_ids),
        )
        ReportSyncRunItem.objects.bulk_create([
            ReportSyncRunItem(run=run, report_id=report_id) for report_id in report_ids
        ])
        transaction.on_commit(lambda: process_report_sync_run_task.delay(run.id))
        return run, True


def _is_transient_google_error(exc):
    status_code = getattr(getattr(exc, 'resp', None), 'status', None)
    if status_code in {408, 429, 500, 502, 503, 504}:
        return True
    message = str(exc).lower()
    return any(token in message for token in [
        'rate limit', 'ratelimit', 'quota', 'too many requests', 'timeout',
        'temporarily unavailable', 'connection reset', 'backend error',
    ])


def _finish_sync_run(run, status, error_message=''):
    succeeded = run.items.filter(status='SUCCESS').count()
    failed = run.items.filter(status='FAILED').count()
    completed_at = timezone.now()
    result = {
        'id': run.id,
        'batch': run.batch_id,
        'trigger': run.trigger,
        'status': status,
        'total_reports': run.total_reports,
        'processed_reports': succeeded + failed,
        'succeeded_reports': succeeded,
        'failed_reports': failed,
        'progress_percent': 100,
        'error_message': error_message,
        'started_at': run.started_at.isoformat() if run.started_at else None,
        'completed_at': completed_at.isoformat(),
        'created_at': run.created_at.isoformat(),
        'updated_at': completed_at.isoformat(),
    }
    result_ttl = getattr(settings, 'REPORT_SYNC_RESULT_TTL', 900)
    cache.set(f'reports:sync:result:{run.batch_id}:{run.id}', result, timeout=result_ttl)
    # Run items are only operational queue data. Once every unit has reached a
    # terminal state, remove the run immediately; its items cascade with it.
    run.delete()
    return result


@shared_task(bind=True, ignore_result=True)
def process_report_sync_run_task(self, run_id):
    """Process at most 40 reports globally per minute and batch-write DS."""
    global_lock = 'reports:sync:global-chunk-lock'
    if not cache.add(global_lock, str(run_id), timeout=300):
        self.apply_async(args=[run_id], countdown=5)
        return False
    try:
        run = ReportSyncRun.objects.select_related('batch').filter(id=run_id).first()
        if not run or run.status in ['COMPLETED', 'PARTIAL', 'FAILED']:
            return False

        next_allowed_at = float(cache.get('reports:sync:next-chunk-at') or 0)
        now_timestamp = time.time()
        if next_allowed_at > now_timestamp:
            self.apply_async(args=[run_id], countdown=max(1, math.ceil(next_allowed_at - now_timestamp)))
            return False

        chunk_size = getattr(settings, 'REPORT_SYNC_CHUNK_SIZE', 40)
        window_seconds = getattr(settings, 'REPORT_SYNC_WINDOW_SECONDS', 60)
        max_attempts = getattr(settings, 'REPORT_SYNC_MAX_ATTEMPTS', 3)
        cache.set('reports:sync:next-chunk-at', now_timestamp + window_seconds, timeout=window_seconds * 2)

        if run.status == 'PENDING':
            run.status = 'RUNNING'
            run.started_at = timezone.now()
            run.save(update_fields=['status', 'started_at', 'updated_at'])

        items = list(
            run.items.filter(status='PENDING')
            .select_related('report__batch', 'report__organization')
            .order_by('attempts', 'id')[:chunk_size]
        )
        if not items:
            final_status = 'PARTIAL' if run.items.filter(status='FAILED').exists() else 'COMPLETED'
            _finish_sync_run(run, final_status)
            return True

        from .google_services import mark_report_sync_error, sync_report_progress, update_directory_rows

        changed_reports = []
        for item in items:
            item.attempts += 1
            item.last_attempt_at = timezone.now()
            try:
                sync_report_progress(item.report, update_directory=False, raise_errors=True)
                item.status = 'SUCCESS'
                item.error_message = ''
                changed_reports.append(item.report)
            except Exception as exc:
                item.error_message = str(exc)
                if not _is_transient_google_error(exc) or item.attempts >= max_attempts:
                    item.status = 'FAILED'
                    mark_report_sync_error(item.report, exc)
                    changed_reports.append(item.report)
            item.save(update_fields=['status', 'attempts', 'error_message', 'last_attempt_at'])

        if changed_reports:
            last_error = None
            for attempt in range(max_attempts):
                try:
                    update_directory_rows(changed_reports)
                    last_error = None
                    break
                except Exception as exc:
                    last_error = exc
                    if not _is_transient_google_error(exc) or attempt == max_attempts - 1:
                        break
                    time.sleep(2 ** attempt)
            if last_error:
                directory_error = f'Không thể cập nhật file tổng: {last_error}'
                for item in items:
                    if item.status == 'SUCCESS':
                        item.status = 'FAILED'
                        item.error_message = directory_error
                        item.save(update_fields=['status', 'error_message'])
                        mark_report_sync_error(item.report, directory_error)

        succeeded = run.items.filter(status='SUCCESS').count()
        failed = run.items.filter(status='FAILED').count()
        run.processed_reports = succeeded + failed
        run.succeeded_reports = succeeded
        run.failed_reports = failed
        run.save(update_fields=['processed_reports', 'succeeded_reports', 'failed_reports', 'updated_at'])

        if run.items.filter(status='PENDING').exists():
            delay = max(1, math.ceil(now_timestamp + window_seconds - time.time()))
            self.apply_async(args=[run.id], countdown=delay)
        else:
            _finish_sync_run(run, 'PARTIAL' if failed else 'COMPLETED')
        return True
    except Exception as exc:
        run = ReportSyncRun.objects.filter(id=run_id).first()
        if run and run.status not in ['COMPLETED', 'PARTIAL', 'FAILED']:
            _finish_sync_run(run, 'FAILED', str(exc))
        return False
    finally:
        cache.delete(global_lock)


@shared_task(bind=True, ignore_result=True)
def sync_organization_report_progress_task(self, report_id):
    from .google_services import sync_report_progress
    try:
        report = OrganizationReport.objects.select_related('batch', 'organization').get(id=report_id)
    except OrganizationReport.DoesNotExist:
        return False
    return sync_report_progress(report)


@shared_task(bind=True, ignore_result=True)
def sync_all_report_progress_task(self):
    batch_ids = ReportBatch.objects.exclude(status='CLOSED').filter(
        organization_reports__spreadsheet_id__gt='',
    ).distinct().values_list('id', flat=True)
    created = 0
    for batch_id in batch_ids:
        try:
            _, was_created = create_report_sync_run(batch_id, trigger='SCHEDULED')
            created += int(was_created)
        except (ReportBatch.DoesNotExist, ValueError):
            continue
    return created


@shared_task(bind=True, ignore_result=True)
def send_report_expiring_reminders_task(self):
    """Email each assigned officer once when an active report enters its final 48 hours."""
    from apps.notifications.models import Notification
    from apps.notifications.services import create_notification

    now = timezone.now()
    reminder_days = max(1, getattr(settings, 'REPORT_EXPIRING_REMINDER_DAYS', 2))
    deadline = now + timedelta(days=reminder_days)
    reports = (
        OrganizationReport.objects.filter(
            batch__status='ACTIVE',
            batch__end_date__gt=now,
            batch__end_date__lte=deadline,
        )
        .filter(Q(batch__start_date__isnull=True) | Q(batch__start_date__lte=now))
        .exclude(status='COMPLETED')
        .select_related('batch', 'organization')
        .prefetch_related('editors__user')
    )

    notifications_created = 0
    for report in reports:
        end_date = report.batch.end_date
        remaining_seconds = max(0, int((end_date - now).total_seconds()))
        days_left, remaining_seconds = divmod(remaining_seconds, 86400)
        hours_left = remaining_seconds // 3600
        time_desc = f'{days_left} ngày {hours_left} giờ' if days_left else f'{hours_left} giờ'
        reminder_link = (
            f'/reports?report={report.id}&deadline={end_date.strftime("%Y%m%d%H%M%S")}'
        )
        sheet_url = report.spreadsheet_url or f'{settings.FRONTEND_URL}{reminder_link}'

        for editor in report.editors.all():
            user = editor.user
            if not user.is_active or not user.email or editor.permission_status != 'GRANTED':
                continue

            # A deadline is part of the key: if an admin legitimately extends a
            # reporting period, the officer can receive one new reminder near the new deadline.
            already_notified = Notification.objects.filter(
                recipient=user,
                notification_type='REPORT_EXPIRING',
                link=reminder_link,
            ).exists()
            if already_notified:
                continue

            email_subject = f'[Nhắc nhở] Báo cáo "{report.batch.title}" sắp đến hạn ({time_desc} nữa)'
            email_message = (
                f'Kính gửi Anh/Chị {user.first_name or user.username},\n\n'
                f'Đơn vị "{report.organization.name}" chưa xác nhận hoàn thành '
                f'báo cáo "{report.batch.title}".\n\n'
                f'Hạn hoàn thành: {end_date.strftime("%d/%m/%Y %H:%M")} '
                f'(còn khoảng {time_desc}).\n'
                f'Vui lòng hoàn tất số liệu và tích xác nhận trong Google Sheet trước thời hạn.\n\n'
                f'Mở file báo cáo: {sheet_url}\n\n'
                f'Trân trọng,\nHệ thống DANGO EXCEL.'
            )
            create_notification(
                recipient=user,
                notification_type='REPORT_EXPIRING',
                title=f'⏰ Sắp hết hạn: {report.batch.title}',
                message=(
                    f'Đơn vị "{report.organization.name}" chưa hoàn thành. '
                    f'Hạn nộp còn khoảng {time_desc}.'
                ),
                link=reminder_link,
                sender=None,
                send_email=True,
                email_subject=email_subject,
                email_message=email_message,
            )
            notifications_created += 1

    return notifications_created
