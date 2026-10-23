from django.db import transaction
from django.core.cache import cache
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.permissions import IsAdminUserRole
from apps.organizations.models import Organization
from django.contrib.auth import get_user_model
from .models import OrganizationReport, OrganizationReportEditor, ReportBatch
from .serializers import (
    DeploymentSerializer, OrganizationReportSerializer, ReportBatchSerializer,
    ReportSyncRunSerializer, SkeletonTemplateSerializer, TemplateConfigurationSerializer,
)
from .tasks import (
    create_report_batch_folder_task, create_report_sync_run,
    deploy_organization_report_task, process_report_deployment_task,
)


class ReportBatchViewSet(viewsets.ModelViewSet):
    serializer_class = ReportBatchSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminUserRole]
    search_fields = ['title', 'code']
    filterset_fields = ['status']

    def get_queryset(self):
        queryset = ReportBatch.objects.prefetch_related(
            'organization_reports__editors__user', 'selected_organizations',
        ).select_related('created_by')
        if getattr(self.request.user, 'role', '') == 'SUB_ADMIN' and not self.request.user.is_superuser:
            return queryset.filter(created_by=self.request.user)
        return queryset

    def perform_create(self, serializer):
        batch = serializer.save(created_by=self.request.user)
        transaction.on_commit(lambda: create_report_batch_folder_task.delay(batch.id))

    @action(detail=False, methods=['get'], url_path='setup-data')
    def setup_data(self, request):
        """One bounded response for the admin deployment form."""
        User = get_user_model()
        organizations = Organization.objects.filter(
            users__role='USER', users__is_active=True, users__email__gt='',
        ).distinct().order_by('code', 'name').values('id', 'code', 'name')
        users = User.objects.filter(role='USER', is_active=True).exclude(email='').order_by('organization_id', 'first_name', 'last_name').values(
            'id', 'organization_id', 'first_name', 'last_name', 'username', 'email'
        )
        return Response({'organizations': list(organizations), 'users': list(users)})

    @action(detail=True, methods=['post'], url_path='configure-template')
    def configure_template(self, request, pk=None):
        """Attach the master Sheet after the admin has created it in the batch folder."""
        batch = self.get_object()
        if batch.organization_reports.exists():
            return Response(
                {'detail': 'Không thể thay đổi file tổng sau khi đã tạo file cho các đơn vị.'},
                status=status.HTTP_409_CONFLICT,
            )
        payload = TemplateConfigurationSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        batch.template_spreadsheet_id = payload.validated_data['template_url']
        update_fields = ['template_spreadsheet_id', 'updated_at']
        if 'start_date' in payload.validated_data:
            batch.start_date = payload.validated_data['start_date']
            update_fields.append('start_date')
        if 'end_date' in payload.validated_data:
            batch.end_date = payload.validated_data['end_date']
            update_fields.append('end_date')
        batch.save(update_fields=update_fields)
        return Response(ReportBatchSerializer(batch, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='create-skeleton')
    def create_skeleton(self, request, pk=None):
        batch = self.get_object()
        if batch.organization_reports.exists():
            return Response(
                {'detail': 'Không thể làm mới khung mẫu sau khi đã tạo file cho các đơn vị.'},
                status=status.HTTP_409_CONFLICT,
            )
        if batch.template_spreadsheet_id and batch.selected_organizations.exists():
            return Response(
                {'detail': 'Khung mẫu đã được tạo. Không thể tạo lại để tránh ghi đè tab DS.'},
                status=status.HTTP_409_CONFLICT,
            )
        payload = SkeletonTemplateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            from .google_services import create_skeleton_template
            selected_organizations = payload.validated_data['organizations']
            create_skeleton_template(batch, organizations=selected_organizations)
            batch.selected_organizations.set(selected_organizations)
            batch.refresh_from_db()
            return Response({
                'message': 'Đã khởi tạo file tổng với tab DS thành công.',
                'template_url': batch.template_url,
                'template_spreadsheet_id': batch.template_spreadsheet_id,
            })
        except Exception as e:
            return Response({'detail': f'Không thể khởi tạo khung mẫu: {e}'}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def deploy(self, request, pk=None):
        batch = self.get_object()
        if batch.status == 'DEPLOYING':
            return Response(
                {'detail': 'Đợt báo cáo đang tạo file. Vui lòng chờ hoàn tất.'},
                status=status.HTTP_409_CONFLICT,
            )
        if not batch.template_spreadsheet_id:
            return Response(
                {'detail': 'Hãy thiết lập link Google Sheet tổng trước khi tạo file cho các đơn vị.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        payload = DeploymentSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            from .google_services import create_skeleton_template, validate_master_template
            validate_master_template(batch)
            create_skeleton_template(
                batch,
                organizations=[item['organization'] for item in payload.validated_data['assignments']],
            )
            batch.selected_organizations.set(
                item['organization'] for item in payload.validated_data['assignments']
            )
        except Exception as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        report_ids = []
        with transaction.atomic():
            for item in payload.validated_data['assignments']:
                report, _ = OrganizationReport.objects.get_or_create(batch=batch, organization=item['organization'])
                selected_ids = {user.id for user in item['editors']}
                report.editors.exclude(user_id__in=selected_ids).delete()
                for user in item['editors']:
                    OrganizationReportEditor.objects.get_or_create(report=report, user=user)
                report_ids.append(report.id)
            batch.status = 'DEPLOYING'
            batch.save(update_fields=['status', 'updated_at'])
            cache.delete(f'reports:deploy:result:{batch.id}')
            transaction.on_commit(lambda: process_report_deployment_task.delay(batch.id))
        return Response({'message': 'Đã bắt đầu tạo file báo cáo theo đơn vị.', 'report_ids': report_ids}, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'], url_path='retry-failed')
    def retry_failed(self, request, pk=None):
        batch = self.get_object()
        try:
            from .google_services import validate_master_template
            validate_master_template(batch)
        except Exception as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        reports = batch.organization_reports.filter(status__in=['SYNC_ERROR', 'PENDING'])
        report_ids = list(reports.values_list('id', flat=True))
        if not report_ids:
            return Response({'detail': 'Không có file đơn vị bị lỗi cần tạo lại.'}, status=status.HTTP_400_BAD_REQUEST)
        reports.update(status='PENDING', sync_error='')
        batch.status = 'DEPLOYING'
        batch.save(update_fields=['status', 'updated_at'])
        cache.delete(f'reports:deploy:result:{batch.id}')
        transaction.on_commit(lambda: process_report_deployment_task.delay(batch.id))
        return Response(
            {'message': 'Đã đưa các file bị lỗi vào hàng đợi tạo lại.', 'report_ids': report_ids},
            status=status.HTTP_202_ACCEPTED,
        )

    @action(detail=True, methods=['get'], url_path='deployment-progress')
    def deployment_progress(self, request, pk=None):
        batch = self.get_object()
        # A periodic/manual progress sync may have repaired a transient
        # deployment error. Reconcile the parent status before returning a
        # cached result, otherwise the UI can keep showing a stale FAILED
        # deployment even though every unit file is ready and usable.
        if batch.status == 'FAILED':
            reports = batch.organization_reports.all()
            has_unresolved = reports.filter(status__in=['PENDING', 'SYNC_ERROR']).exists()
            has_missing_file = reports.filter(spreadsheet_id='').exists()
            if reports.exists() and not has_unresolved and not has_missing_file:
                ReportBatch.objects.filter(id=batch.id, status='FAILED').update(
                    status='ACTIVE', updated_at=timezone.now(),
                )
                batch.status = 'ACTIVE'
                cache.delete(f'reports:deploy:result:{batch.id}')
        cached_result = cache.get(f'reports:deploy:result:{batch.id}')
        if cached_result and batch.status != 'DEPLOYING':
            return Response(cached_result)
        total = batch.organization_reports.count()
        pending = batch.organization_reports.filter(status='PENDING').count()
        failed = batch.organization_reports.filter(status='SYNC_ERROR').count()
        succeeded = max(0, total - pending - failed)
        if pending:
            progress_status = 'RUNNING'
        elif failed:
            progress_status = 'PARTIAL'
        elif total:
            progress_status = 'COMPLETED'
        else:
            progress_status = 'PENDING'
        return Response({
            'batch': batch.id,
            'status': progress_status,
            'total_reports': total,
            'processed_reports': succeeded + failed,
            'succeeded_reports': succeeded,
            'failed_reports': failed,
            'pending_reports': pending,
            'progress_percent': round((succeeded + failed) * 100 / total) if total else 0,
            'completed_at': None,
        })

    @action(detail=True, methods=['post'], url_path='refresh-progress')
    def refresh_progress(self, request, pk=None):
        batch = self.get_object()
        try:
            sync_run, created = create_report_sync_run(
                batch.id, trigger='MANUAL', requested_by_id=request.user.id,
            )
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({
            'message': 'Đã bắt đầu cập nhật tiến độ.' if created else 'Đợt báo cáo này đang được cập nhật.',
            'created': created,
            'sync_run': ReportSyncRunSerializer(sync_run).data,
        }, status=status.HTTP_202_ACCEPTED if created else status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='sync-progress')
    def sync_progress(self, request, pk=None):
        batch = self.get_object()
        run_id = request.query_params.get('run_id')
        runs = batch.sync_runs.all()
        sync_run = runs.filter(id=run_id).first() if run_id else runs.first()
        if not sync_run:
            if run_id:
                cached_result = cache.get(f'reports:sync:result:{batch.id}:{run_id}')
                if cached_result:
                    return Response(cached_result)
            return Response({'detail': 'Không tìm thấy phiên cập nhật.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(ReportSyncRunSerializer(sync_run).data)


class OrganizationReportViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = OrganizationReportSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['batch', 'status', 'organization']

    def get_queryset(self):
        queryset = OrganizationReport.objects.select_related('batch', 'organization').prefetch_related('editors__user')
        user = self.request.user
        if getattr(user, 'role', '') in ['ADMIN', 'SUB_ADMIN'] or user.is_superuser:
            if getattr(user, 'role', '') == 'SUB_ADMIN' and not user.is_superuser:
                return queryset.filter(batch__created_by=user)
            return queryset
        return queryset.filter(editors__user=user).distinct()

    @action(detail=False, methods=['post'], url_path='acknowledge-reminders')
    def acknowledge_reminders(self, request):
        if getattr(request.user, 'role', '') in ['ADMIN', 'SUB_ADMIN'] or request.user.is_superuser:
            return Response(
                {'detail': 'Chức năng đánh dấu đã đọc chỉ dành cho cán bộ được giao báo cáo.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        report_ids = request.data.get('report_ids')
        if not isinstance(report_ids, list) or not report_ids:
            return Response(
                {'report_ids': 'Hãy chọn ít nhất một báo cáo cần đánh dấu đã đọc.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            normalized_ids = {int(report_id) for report_id in report_ids}
        except (TypeError, ValueError):
            return Response(
                {'report_ids': 'Danh sách báo cáo không hợp lệ.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        acknowledged_at = timezone.now()
        updated_count = OrganizationReportEditor.objects.filter(
            user=request.user,
            report_id__in=normalized_ids,
        ).exclude(report__status='COMPLETED').update(reminder_acknowledged_at=acknowledged_at)

        return Response({
            'message': 'Đã đánh dấu thông báo là đã đọc.',
            'acknowledged_count': updated_count,
            'acknowledged_at': acknowledged_at,
        })

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated, IsAdminUserRole])
    def retry(self, request, pk=None):
        report = self.get_object()
        deploy_organization_report_task.delay(report.id)
        return Response({'message': 'Đã đưa báo cáo vào hàng đợi tạo lại.'}, status=status.HTTP_202_ACCEPTED)
