from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.notifications.models import Notification
from apps.organizations.models import Organization
from .google_services import (
    _report_display_name, create_organization_report_file, create_skeleton_template,
    lock_report_editor_permissions, sync_report_permissions, update_directory_row, update_directory_rows,
)
from .models import (
    OrganizationReport, OrganizationReportEditor, ReportBatch,
    ReportSyncRun, ReportSyncRunItem,
)
from .serializers import ReportBatchSerializer, SkeletonTemplateSerializer, TemplateConfigurationSerializer
from .tasks import (
    lock_expired_report_access_task, lock_organization_report_access_task,
    process_report_deployment_task, process_report_sync_run_task,
    send_report_expiring_reminders_task,
)


class OrganizationReportTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(name='Đảng bộ kiểm thử', code='TEST')
        self.user = get_user_model().objects.create_user(
            username='reporter@test.local', email='reporter@example.com',
            role='USER', organization=self.organization,
        )
        self.batch = ReportBatch.objects.create(
            title='Đợt kiểm thử', code='TEST_2026', template_spreadsheet_id='template-id',
            start_date=timezone.now(), end_date=timezone.now() + timedelta(days=7),
        )

    def test_batch_is_created_with_reporting_period(self):
        now = timezone.now()
        serializer = ReportBatchSerializer(data={
            'title': 'Đợt mới',
            'start_date': now.isoformat(),
            'end_date': (now + timedelta(days=7)).isoformat(),
        })
        self.assertTrue(serializer.is_valid(), serializer.errors)
        batch = serializer.save()
        self.assertTrue(batch.code.startswith('DOT-'))
        self.assertEqual(batch.template_spreadsheet_id, '')

    def test_batch_requires_reporting_period(self):
        serializer = ReportBatchSerializer(data={'title': 'Thiếu thời hạn'})
        self.assertFalse(serializer.is_valid())
        self.assertIn('start_date', serializer.errors)
        self.assertIn('end_date', serializer.errors)

    def test_skeleton_requires_selected_organizations(self):
        serializer = SkeletonTemplateSerializer(data={'organization_ids': []})
        self.assertFalse(serializer.is_valid())
        self.assertIn('organization_ids', serializer.errors)

    def test_setup_data_hides_organizations_without_officers(self):
        empty_organization = Organization.objects.create(name='Đơn vị chưa có cán bộ', code='EMPTY')
        admin = get_user_model().objects.create_user(
            username='setup-admin', email='setup-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)
        response = self.client.get('/api/report-batches/setup-data/')
        self.assertEqual(response.status_code, 200, response.content)
        organization_ids = {item['id'] for item in response.json()['organizations']}
        self.assertIn(self.organization.id, organization_ids)
        self.assertNotIn(empty_organization.id, organization_ids)

    def test_officer_report_api_only_returns_reports_assigned_to_their_gmail(self):
        assigned_report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization, spreadsheet_id='assigned-sheet',
        )
        OrganizationReportEditor.objects.create(report=assigned_report, user=self.user)
        other_organization = Organization.objects.create(name='Đảng bộ khác', code='OTHER')
        OrganizationReport.objects.create(
            batch=self.batch, organization=other_organization, spreadsheet_id='other-sheet',
        )
        self.client.force_login(self.user)

        response = self.client.get('/api/organization-reports/')

        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        results = payload.get('results', payload) if isinstance(payload, dict) else payload
        self.assertEqual([item['id'] for item in results], [assigned_report.id])
        self.assertEqual(results[0]['spreadsheet_url'], assigned_report.spreadsheet_url)
        self.assertIn('access_lock_status', results[0])
        self.assertIsNone(results[0]['reminder_acknowledged_at'])

    def test_officer_can_acknowledge_an_assigned_report_reminder(self):
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization, spreadsheet_id='assigned-sheet',
        )
        editor = OrganizationReportEditor.objects.create(report=report, user=self.user)
        self.client.force_login(self.user)

        response = self.client.post(
            '/api/organization-reports/acknowledge-reminders/',
            {'report_ids': [report.id]},
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['acknowledged_count'], 1)
        editor.refresh_from_db()
        self.assertIsNotNone(editor.reminder_acknowledged_at)

        list_response = self.client.get('/api/organization-reports/')
        payload = list_response.json()
        results = payload.get('results', payload) if isinstance(payload, dict) else payload
        self.assertIsNotNone(results[0]['reminder_acknowledged_at'])

    def test_officer_cannot_acknowledge_another_officers_report(self):
        other_organization = Organization.objects.create(name='Đảng bộ khác', code='OTHER_ACK')
        other_user = get_user_model().objects.create_user(
            username='other-reporter@test.local', email='other-reporter@example.com',
            role='USER', organization=other_organization,
        )
        other_report = OrganizationReport.objects.create(
            batch=self.batch, organization=other_organization, spreadsheet_id='other-sheet',
        )
        other_editor = OrganizationReportEditor.objects.create(report=other_report, user=other_user)
        self.client.force_login(self.user)

        response = self.client.post(
            '/api/organization-reports/acknowledge-reminders/',
            {'report_ids': [other_report.id]},
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['acknowledged_count'], 0)
        other_editor.refresh_from_db()
        self.assertIsNone(other_editor.reminder_acknowledged_at)

    @patch('apps.notifications.tasks.send_notification_email_task.delay')
    def test_expiring_report_reminder_is_sent_once_per_editor(self, send_email):
        now = timezone.now()
        self.batch.status = 'ACTIVE'
        self.batch.start_date = now - timedelta(days=1)
        self.batch.end_date = now + timedelta(days=1, hours=12)
        self.batch.save(update_fields=['status', 'start_date', 'end_date', 'updated_at'])
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization,
            spreadsheet_id='sheet-near-deadline', status='READY',
        )
        OrganizationReportEditor.objects.create(
            report=report, user=self.user, permission_status='GRANTED',
        )
        completed_organization = Organization.objects.create(name='Đơn vị đã hoàn thành', code='DONE')
        completed_user = get_user_model().objects.create_user(
            username='completed@test.local', email='completed@example.com',
            role='USER', organization=completed_organization,
        )
        completed_report = OrganizationReport.objects.create(
            batch=self.batch, organization=completed_organization,
            spreadsheet_id='completed-sheet', status='COMPLETED',
        )
        OrganizationReportEditor.objects.create(
            report=completed_report, user=completed_user, permission_status='GRANTED',
        )

        created_count = send_report_expiring_reminders_task.run()

        self.assertEqual(created_count, 1)
        reminder = Notification.objects.get(notification_type='REPORT_EXPIRING')
        self.assertEqual(reminder.recipient, self.user)
        self.assertIn(f'report={report.id}', reminder.link)
        self.assertIn('1 ngày', reminder.message)
        send_email.assert_called_once()
        self.assertEqual(send_report_expiring_reminders_task.run(), 0)

    def test_template_url_is_normalized_when_configuring_batch(self):
        serializer = TemplateConfigurationSerializer(data={
            'template_url': 'https://docs.google.com/spreadsheets/d/abc_123/edit',
        })
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['template_url'], 'abc_123')

    def test_template_configuration_with_dates(self):
        now = timezone.now()
        serializer = TemplateConfigurationSerializer(data={
            'template_url': 'https://docs.google.com/spreadsheets/d/abc_123/edit',
            'start_date': now.isoformat(),
            'end_date': (now + timedelta(days=5)).isoformat(),
        })
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['template_url'], 'abc_123')
        self.assertIsNotNone(serializer.validated_data.get('start_date'))
        self.assertIsNotNone(serializer.validated_data.get('end_date'))

    def test_template_configuration_invalid_dates(self):
        now = timezone.now()
        serializer = TemplateConfigurationSerializer(data={
            'template_url': 'https://docs.google.com/spreadsheets/d/abc_123/edit',
            'start_date': (now + timedelta(days=5)).isoformat(),
            'end_date': now.isoformat(),
        })
        self.assertFalse(serializer.is_valid())
        self.assertIn('end_date', serializer.errors)

    @patch('apps.reports.google_services.get_google_services', return_value=(None, None))
    def test_mock_deployment_creates_ready_file(self, _services):
        report = OrganizationReport.objects.create(batch=self.batch, organization=self.organization)
        OrganizationReportEditor.objects.create(report=report, user=self.user)
        spreadsheet_id = create_organization_report_file(report)
        report.refresh_from_db()
        self.assertEqual(spreadsheet_id, f'mock_org_report_{report.id}')
        self.assertEqual(report.status, 'READY')
        self.assertEqual(report.progress_percent, 0)

    def test_report_file_name_only_contains_organization_name(self):
        report = OrganizationReport(batch=self.batch, organization=self.organization)
        self.assertEqual(_report_display_name(report), self.organization.name)
        self.assertNotIn(self.organization.code, _report_display_name(report))

    @patch('apps.reports.google_services.call_gas_api')
    @patch('apps.reports.google_services.validate_master_template')
    @patch('apps.reports.google_services.get_google_services')
    def test_deployment_prefers_prepared_whole_file_copy_from_apps_script(
        self, google_services, _validate, gas_api,
    ):
        self.batch.drive_folder_id = 'test-drive-folder'
        self.batch.save(update_fields=['drive_folder_id'])
        report = OrganizationReport.objects.create(batch=self.batch, organization=self.organization)
        drive_service = MagicMock()
        sheets_service = MagicMock()
        google_services.return_value = (drive_service, sheets_service)
        drive_service.files.return_value.list.return_value.execute.return_value = {'files': []}
        sheets_service.spreadsheets.return_value.get.return_value.execute.return_value = {
            'sheets': [
                {'properties': {'title': 'DS', 'sheetId': 1}},
                {'properties': {'title': 'Biểu 1', 'sheetId': 2}},
            ],
            'namedRanges': [],
        }
        gas_api.return_value = {'id': 'gas-whole-copy', 'prepared': True}

        spreadsheet_id = create_organization_report_file(report)

        self.assertEqual(spreadsheet_id, 'gas-whole-copy')
        self.assertEqual(gas_api.call_args.args[0], 'copy_report_template')
        self.assertEqual(gas_api.call_args.kwargs['file_name'], self.organization.name)
        drive_service.files.return_value.copy.assert_not_called()
        sheets_service.spreadsheets.return_value.sheets.return_value.copyTo.assert_not_called()

    @override_settings(GOOGLE_GAS_URL='https://script.example.test/exec')
    @patch('apps.reports.google_services.call_gas_api')
    @patch('apps.reports.google_services.validate_master_template')
    @patch('apps.reports.google_services.get_google_services')
    def test_legacy_apps_script_path_avoids_drive_storage_quota_copy(
        self, google_services, _validate, gas_api,
    ):
        self.batch.drive_folder_id = 'test-drive-folder'
        self.batch.save(update_fields=['drive_folder_id'])
        report = OrganizationReport.objects.create(batch=self.batch, organization=self.organization)
        drive_service = MagicMock()
        sheets_service = MagicMock()
        google_services.return_value = (drive_service, sheets_service)
        drive_service.files.return_value.list.return_value.execute.return_value = {'files': []}
        sheets_service.spreadsheets.return_value.get.return_value.execute.return_value = {
            'sheets': [
                {'properties': {'title': 'DS', 'sheetId': 1}},
                {'properties': {'title': 'Biểu 1', 'sheetId': 2}},
            ],
            'namedRanges': [],
        }
        gas_api.side_effect = lambda action, **kwargs: (
            {'id': 'legacy-sheet'} if action == 'create_sheet' else None
        )

        spreadsheet_id = create_organization_report_file(report)

        self.assertEqual(spreadsheet_id, 'legacy-sheet')
        self.assertEqual(gas_api.call_args_list[0].args[0], 'copy_report_template')
        self.assertEqual(gas_api.call_args_list[1].args[0], 'create_sheet')
        drive_service.files.return_value.copy.assert_not_called()
        sheets_service.spreadsheets.return_value.sheets.return_value.copyTo.assert_called_once()

    @override_settings(GOOGLE_SHARE_EMAIL='')
    @patch('apps.reports.google_services.get_google_services')
    def test_permission_sync_lists_once_for_multiple_editors(self, google_services):
        second_user = get_user_model().objects.create_user(
            username='reporter-2@test.local', email='reporter2@example.com',
            role='USER', organization=self.organization,
        )
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization, spreadsheet_id='organization-sheet-id',
        )
        OrganizationReportEditor.objects.create(report=report, user=self.user)
        OrganizationReportEditor.objects.create(report=report, user=second_user)
        drive_service = MagicMock()
        google_services.return_value = (drive_service, None)
        drive_service.permissions.return_value.list.return_value.execute.return_value = {'permissions': []}

        self.assertTrue(sync_report_permissions(report, raise_errors=True))

        drive_service.permissions.return_value.list.assert_called_once()
        self.assertEqual(drive_service.permissions.return_value.create.call_count, 2)
        self.assertFalse(report.editors.exclude(permission_status='GRANTED').exists())

    def test_editor_is_unique_for_report(self):
        report = OrganizationReport.objects.create(batch=self.batch, organization=self.organization)
        OrganizationReportEditor.objects.create(report=report, user=self.user)
        with self.assertRaises(Exception):
            OrganizationReportEditor.objects.create(report=report, user=self.user)

    @patch('apps.reports.google_services.get_google_services')
    def test_access_lock_reads_permissions_once_and_preserves_admin(self, google_services):
        admin = get_user_model().objects.create_user(
            username='drive-admin', email='drive-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.batch.created_by = admin
        self.batch.save(update_fields=['created_by'])
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization, spreadsheet_id='organization-sheet-id',
        )
        OrganizationReportEditor.objects.create(report=report, user=self.user)
        drive_service = MagicMock()
        google_services.return_value = (drive_service, None)
        drive_service.permissions.return_value.list.return_value.execute.return_value = {
            'permissions': [
                {'id': 'officer-permission', 'emailAddress': self.user.email, 'role': 'writer', 'type': 'user'},
                {'id': 'admin-permission', 'emailAddress': admin.email, 'role': 'writer', 'type': 'user'},
            ],
        }

        updated = lock_report_editor_permissions(report)

        self.assertEqual(updated, 1)
        drive_service.permissions.return_value.list.assert_called_once()
        drive_service.permissions.return_value.update.assert_called_once_with(
            fileId=report.spreadsheet_id,
            permissionId='officer-permission',
            body={'role': 'reader'},
        )

    @patch('apps.reports.google_services.lock_report_editor_permissions', return_value=1)
    def test_access_lock_task_marks_report_locked_and_closes_batch(self, lock_permissions):
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization,
            spreadsheet_id='organization-sheet-id', access_lock_status='LOCKING',
        )
        OrganizationReportEditor.objects.create(report=report, user=self.user)

        result = lock_organization_report_access_task.run(report.id)

        report.refresh_from_db()
        self.batch.refresh_from_db()
        self.assertTrue(result)
        self.assertEqual(report.access_lock_status, 'LOCKED')
        self.assertIsNotNone(report.access_locked_at)
        self.assertEqual(self.batch.status, 'CLOSED')
        lock_permissions.assert_called_once()

    @override_settings(REPORT_ACCESS_LOCK_CHUNK_SIZE=40)
    @patch('apps.reports.tasks.lock_organization_report_access_task.delay')
    def test_expired_access_lock_scheduler_only_queues_due_reports(self, enqueue_lock):
        self.batch.end_date = timezone.now() - timedelta(minutes=1)
        self.batch.save(update_fields=['end_date'])
        due_report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization, spreadsheet_id='due-sheet',
        )
        future_batch = ReportBatch.objects.create(
            title='Đợt chưa đến hạn', code='FUTURE_2026',
            start_date=timezone.now(), end_date=timezone.now() + timedelta(days=1),
        )
        future_organization = Organization.objects.create(name='Đảng bộ tương lai', code='FUTURE')
        future_report = OrganizationReport.objects.create(
            batch=future_batch, organization=future_organization, spreadsheet_id='future-sheet',
        )

        queued = lock_expired_report_access_task.run()

        due_report.refresh_from_db()
        future_report.refresh_from_db()
        self.assertEqual(queued, 1)
        self.assertEqual(due_report.access_lock_status, 'LOCKING')
        self.assertEqual(future_report.access_lock_status, 'WRITABLE')
        enqueue_lock.assert_called_once_with(due_report.id)

    @patch('apps.reports.google_services.get_google_services')
    def test_directory_link_is_written_as_locale_independent_url(self, google_services):
        sheets_service = MagicMock()
        google_services.return_value = (None, sheets_service)
        report = OrganizationReport.objects.create(
            batch=self.batch,
            organization=self.organization,
            spreadsheet_id='organization-sheet-id',
            directory_row=2,
        )

        update_directory_row(report)

        update_call = sheets_service.spreadsheets.return_value.values.return_value.update
        written_values = update_call.call_args.kwargs['body']['values'][0]
        self.assertEqual(written_values[3], report.spreadsheet_url)
        self.assertFalse(written_values[3].startswith('='))

    def test_manual_refresh_creates_one_locked_sync_run(self):
        report = OrganizationReport.objects.create(
            batch=self.batch,
            organization=self.organization,
            spreadsheet_id='organization-sheet-id',
        )
        admin = get_user_model().objects.create_user(
            username='refresh-admin', email='refresh-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)

        with self.captureOnCommitCallbacks(execute=False) as callbacks:
            response = self.client.post(f'/api/report-batches/{self.batch.id}/refresh-progress/')

        self.assertEqual(response.status_code, 202, response.content)
        payload = response.json()
        self.assertTrue(payload['created'])
        self.assertEqual(payload['sync_run']['total_reports'], 1)
        self.assertEqual(payload['sync_run']['processed_reports'], 0)
        sync_run = ReportSyncRun.objects.get(id=payload['sync_run']['id'])
        self.assertEqual(list(sync_run.items.values_list('report_id', flat=True)), [report.id])
        self.assertEqual(len(callbacks), 1)

        with self.captureOnCommitCallbacks(execute=False) as repeated_callbacks:
            repeated = self.client.post(f'/api/report-batches/{self.batch.id}/refresh-progress/')
        self.assertEqual(repeated.status_code, 200, repeated.content)
        self.assertFalse(repeated.json()['created'])
        self.assertEqual(repeated.json()['sync_run']['id'], sync_run.id)
        self.assertEqual(len(repeated_callbacks), 0)

    @patch('apps.reports.google_services.get_google_services')
    def test_directory_rows_are_written_in_one_batch_request(self, google_services):
        sheets_service = MagicMock()
        google_services.return_value = (None, sheets_service)
        second_organization = Organization.objects.create(name='Đảng bộ thứ hai', code='TEST_2')
        reports = [
            OrganizationReport.objects.create(
                batch=self.batch, organization=self.organization,
                spreadsheet_id='organization-sheet-1', directory_row=2,
            ),
            OrganizationReport.objects.create(
                batch=self.batch, organization=second_organization,
                spreadsheet_id='organization-sheet-2', directory_row=3,
            ),
        ]

        updated = update_directory_rows(reports)

        self.assertEqual(updated, 2)
        batch_update = sheets_service.spreadsheets.return_value.values.return_value.batchUpdate
        batch_update.assert_called_once()
        self.assertEqual(len(batch_update.call_args.kwargs['body']['data']), 2)

    @override_settings(REPORT_SYNC_CHUNK_SIZE=2, REPORT_SYNC_WINDOW_SECONDS=60)
    @patch('apps.reports.tasks.cache')
    @patch('apps.reports.google_services.update_directory_rows')
    @patch('apps.reports.google_services.sync_report_progress', return_value=True)
    def test_sync_worker_processes_one_chunk_and_reports_real_progress(
        self, sync_progress, update_rows, task_cache,
    ):
        reports = []
        for index in range(3):
            organization = Organization.objects.create(name=f'Đảng bộ {index}', code=f'ORG_{index}')
            reports.append(OrganizationReport.objects.create(
                batch=self.batch, organization=organization,
                spreadsheet_id=f'sheet-{index}', directory_row=index + 2,
            ))
        run = ReportSyncRun.objects.create(batch=self.batch, total_reports=3)
        ReportSyncRunItem.objects.bulk_create([
            ReportSyncRunItem(run=run, report=report) for report in reports
        ])
        task_cache.add.return_value = True
        task_cache.get.return_value = 0

        with patch.object(process_report_sync_run_task, 'apply_async') as enqueue_next:
            process_report_sync_run_task.run(run.id)

        run.refresh_from_db()
        self.assertEqual(sync_progress.call_count, 2)
        update_rows.assert_called_once()
        self.assertEqual(len(update_rows.call_args.args[0]), 2)
        self.assertEqual(run.status, 'RUNNING')
        self.assertEqual(run.processed_reports, 2)
        self.assertEqual(run.succeeded_reports, 2)
        self.assertEqual(run.failed_reports, 0)
        enqueue_next.assert_called_once()

    @override_settings(REPORT_SYNC_CHUNK_SIZE=1, REPORT_SYNC_WINDOW_SECONDS=60, REPORT_SYNC_MAX_ATTEMPTS=3)
    @patch('apps.reports.tasks.cache')
    @patch('apps.reports.google_services.sync_report_progress', side_effect=RuntimeError('429 Too Many Requests'))
    def test_sync_worker_requeues_temporary_google_errors(self, sync_progress, task_cache):
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization,
            spreadsheet_id='organization-sheet-id', directory_row=2,
        )
        run = ReportSyncRun.objects.create(batch=self.batch, total_reports=1)
        item = ReportSyncRunItem.objects.create(run=run, report=report)
        task_cache.add.return_value = True
        task_cache.get.return_value = 0

        with patch.object(process_report_sync_run_task, 'apply_async') as enqueue_next:
            process_report_sync_run_task.run(run.id)

        run.refresh_from_db()
        item.refresh_from_db()
        self.assertEqual(sync_progress.call_count, 1)
        self.assertEqual(item.status, 'PENDING')
        self.assertEqual(item.attempts, 1)
        self.assertEqual(run.processed_reports, 0)
        enqueue_next.assert_called_once()

    @override_settings(REPORT_SYNC_CHUNK_SIZE=40, REPORT_SYNC_RESULT_TTL=900)
    @patch('apps.reports.tasks.cache')
    @patch('apps.reports.google_services.update_directory_rows')
    @patch('apps.reports.google_services.sync_report_progress', return_value=True)
    def test_completed_sync_is_cached_then_removed_from_database(
        self, _sync_progress, _update_rows, task_cache,
    ):
        report = OrganizationReport.objects.create(
            batch=self.batch, organization=self.organization,
            spreadsheet_id='organization-sheet-id', directory_row=2,
        )
        run = ReportSyncRun.objects.create(batch=self.batch, total_reports=1)
        run_id = run.id
        ReportSyncRunItem.objects.create(run=run, report=report)
        task_cache.add.return_value = True
        task_cache.get.return_value = 0

        process_report_sync_run_task.run(run_id)

        self.assertFalse(ReportSyncRun.objects.filter(id=run_id).exists())
        self.assertFalse(ReportSyncRunItem.objects.filter(run_id=run_id).exists())
        result_call = next(
            call for call in task_cache.set.call_args_list
            if call.args[0] == f'reports:sync:result:{self.batch.id}:{run_id}'
        )
        self.assertEqual(result_call.args[1]['status'], 'COMPLETED')
        self.assertEqual(result_call.args[1]['processed_reports'], 1)
        self.assertEqual(result_call.kwargs['timeout'], 900)

    @patch('apps.reports.views.cache.get')
    def test_sync_progress_reads_completed_result_from_temporary_cache(self, cache_get):
        admin = get_user_model().objects.create_user(
            username='cache-admin', email='cache-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)
        cache_get.return_value = {
            'id': 987, 'batch': self.batch.id, 'trigger': 'MANUAL',
            'status': 'COMPLETED', 'total_reports': 120, 'processed_reports': 120,
            'succeeded_reports': 120, 'failed_reports': 0, 'progress_percent': 100,
            'error_message': '', 'started_at': None, 'completed_at': timezone.now().isoformat(),
            'created_at': timezone.now().isoformat(), 'updated_at': timezone.now().isoformat(),
        }

        response = self.client.get(f'/api/report-batches/{self.batch.id}/sync-progress/?run_id=987')

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['status'], 'COMPLETED')
        self.assertEqual(response.json()['processed_reports'], 120)

    @patch('apps.campaigns.google_services.share_drive_object', return_value=True)
    @patch('apps.campaigns.google_services.create_drive_folder', return_value='mock-existing-folder')
    @patch('apps.campaigns.google_services.call_gas_api', return_value=None)
    @patch('apps.reports.google_services.get_google_services', return_value=(None, None))
    def test_skeleton_creation_reuses_existing_file(self, google_services, gas_api, _create_folder, _share):
        spreadsheet_id = create_skeleton_template(self.batch, organizations=[self.organization])
        self.assertEqual(spreadsheet_id, 'template-id')
        google_services.assert_called_once()
        sync_call = next(call for call in gas_api.call_args_list if call.args[0] == 'sync_data')
        rows = sync_call.kwargs['values']
        self.assertEqual(rows[0], [
            'STT', 'Mã ĐV', 'Đảng bộ', 'Link File nhập số liệu',
            'Tỷ lệ hoàn thành', 'Ngày xác nhận hoàn thành', 'Trạng thái', 'Số ngày chậm',
        ])
        self.assertEqual(rows[1][1:3], ['1', self.organization.name])

    @patch('apps.reports.google_services.create_skeleton_template', return_value='template-id')
    def test_create_skeleton_endpoint_uses_selected_organizations(self, create_skeleton):
        admin = get_user_model().objects.create_user(
            username='report-admin', email='report-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)
        response = self.client.post(
            f'/api/report-batches/{self.batch.id}/create-skeleton/',
            data={'organization_ids': [self.organization.id]},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            response.json()['template_url'],
            'https://docs.google.com/spreadsheets/d/template-id/edit',
        )
        selected = create_skeleton.call_args.kwargs['organizations']
        self.assertEqual([organization.id for organization in selected], [self.organization.id])
        self.assertEqual(
            list(self.batch.selected_organizations.values_list('id', flat=True)),
            [self.organization.id],
        )
        repeated = self.client.post(
            f'/api/report-batches/{self.batch.id}/create-skeleton/',
            data={'organization_ids': [self.organization.id]},
            content_type='application/json',
        )
        self.assertEqual(repeated.status_code, 409, repeated.content)
        create_skeleton.assert_called_once()

    @patch('apps.reports.google_services.validate_master_template')
    def test_deploy_rejects_master_without_data_entry_tab_before_creating_reports(self, validate_template):
        validate_template.side_effect = ValueError(
            'File tổng mới chỉ có tab DS. Hãy thêm ít nhất một tab biểu mẫu.'
        )
        admin = get_user_model().objects.create_user(
            username='deploy-admin', email='deploy-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)
        response = self.client.post(
            f'/api/report-batches/{self.batch.id}/deploy/',
            data={
                'assignments': [{
                    'organization_id': self.organization.id,
                    'editor_ids': [self.user.id],
                }],
            },
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('tab DS', response.json()['detail'])
        self.assertFalse(OrganizationReport.objects.filter(batch=self.batch).exists())

    @patch('apps.reports.views.process_report_deployment_task.delay')
    @patch('apps.reports.google_services.create_skeleton_template')
    @patch('apps.reports.google_services.validate_master_template')
    def test_deploy_queues_one_batch_coordinator(
        self, _validate_template, _create_skeleton, enqueue_deployment,
    ):
        admin = get_user_model().objects.create_user(
            username='coordinator-admin', email='coordinator-admin@example.com',
            role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                f'/api/report-batches/{self.batch.id}/deploy/',
                data={
                    'assignments': [{
                        'organization_id': self.organization.id,
                        'editor_ids': [self.user.id],
                    }],
                },
                content_type='application/json',
            )

        self.assertEqual(response.status_code, 202, response.content)
        enqueue_deployment.assert_called_once_with(self.batch.id)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.status, 'DEPLOYING')

    @override_settings(REPORT_DEPLOY_CHUNK_SIZE=2, REPORT_DEPLOY_WINDOW_SECONDS=60, REPORT_DEPLOY_CONCURRENCY=2)
    @patch('apps.reports.tasks.cache')
    @patch('apps.reports.google_services.update_directory_rows')
    @patch('apps.reports.tasks._deploy_one_report_file')
    def test_deployment_worker_processes_bounded_chunk_and_batches_ds(
        self, deploy_one, update_rows, task_cache,
    ):
        reports = []
        for index in range(3):
            organization = Organization.objects.create(name=f'Đơn vị tạo file {index}', code=f'DEPLOY_{index}')
            reports.append(OrganizationReport.objects.create(batch=self.batch, organization=organization))
        self.batch.status = 'DEPLOYING'
        self.batch.save(update_fields=['status'])
        deploy_one.side_effect = lambda report_id: (report_id, None)
        task_cache.add.return_value = True
        task_cache.get.return_value = 0

        with patch.object(process_report_deployment_task, 'apply_async') as enqueue_next:
            process_report_deployment_task.run(self.batch.id)

        self.assertEqual(deploy_one.call_count, 2)
        update_rows.assert_called_once()
        self.assertEqual(len(update_rows.call_args.args[0]), 2)
        self.assertEqual(OrganizationReport.objects.filter(batch=self.batch, status='READY').count(), 2)
        self.assertEqual(OrganizationReport.objects.filter(batch=self.batch, status='PENDING').count(), 1)
        enqueue_next.assert_called_once()

    def test_deployment_progress_supports_more_than_one_hundred_units(self):
        organizations = Organization.objects.bulk_create([
            Organization(name=f'Đơn vị tải {index}', code=f'LOAD_{index}')
            for index in range(120)
        ])
        OrganizationReport.objects.bulk_create([
            OrganizationReport(
                batch=self.batch,
                organization=organization,
                status='READY' if index < 45 else ('SYNC_ERROR' if index < 50 else 'PENDING'),
                spreadsheet_id=f'sheet-{index}' if index < 50 else '',
            )
            for index, organization in enumerate(organizations)
        ])
        self.batch.status = 'DEPLOYING'
        self.batch.save(update_fields=['status'])
        admin = get_user_model().objects.create_user(
            username='progress-admin', email='progress-admin@example.com', role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)

        response = self.client.get(f'/api/report-batches/{self.batch.id}/deployment-progress/')

        self.assertEqual(response.status_code, 200, response.content)
        payload = response.json()
        self.assertEqual(payload['total_reports'], 120)
        self.assertEqual(payload['succeeded_reports'], 45)
        self.assertEqual(payload['failed_reports'], 5)
        self.assertEqual(payload['pending_reports'], 70)
        self.assertEqual(payload['processed_reports'], 50)

    def test_deployment_progress_recovers_stale_failed_batch(self):
        report = OrganizationReport.objects.create(
            batch=self.batch,
            organization=self.organization,
            spreadsheet_id='recovered-sheet',
            status='IN_PROGRESS',
        )
        self.batch.status = 'FAILED'
        self.batch.save(update_fields=['status', 'updated_at'])
        admin = get_user_model().objects.create_user(
            username='recover-admin', email='recover-admin@example.com',
            role='ADMIN', is_staff=True,
        )
        self.client.force_login(admin)

        response = self.client.get(f'/api/report-batches/{self.batch.id}/deployment-progress/')

        self.assertEqual(response.status_code, 200, response.content)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.status, 'ACTIVE')
        self.assertEqual(response.json()['status'], 'COMPLETED')

    def test_delete_batch_cascades_reports(self):
        report = OrganizationReport.objects.create(batch=self.batch, organization=self.organization)
        OrganizationReportEditor.objects.create(report=report, user=self.user)
        batch_id = self.batch.id
        self.batch.delete()
        self.assertFalse(ReportBatch.objects.filter(id=batch_id).exists())
        self.assertFalse(OrganizationReport.objects.filter(id=report.id).exists())

    @patch('apps.campaigns.google_services.delete_drive_object')
    def test_delete_batch_triggers_drive_folder_deletion(self, mock_delete_drive):
        import time
        batch = ReportBatch.objects.create(title='Test Drive Del', code='DRV_DEL_1', drive_folder_id='folder_xyz_999')
        batch.delete()
        time.sleep(0.1)
        mock_delete_drive.assert_called_with('folder_xyz_999')
