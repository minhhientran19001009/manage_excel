# Generated manually to keep the reporting schema reviewable.
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('organizations', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='ReportBatch',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('title', models.CharField(max_length=255, verbose_name='Tên đợt báo cáo')),
                ('code', models.CharField(max_length=100, unique=True, verbose_name='Mã đợt báo cáo')),
                ('description', models.TextField(blank=True, default='', verbose_name='Mô tả')),
                ('template_spreadsheet_id', models.CharField(max_length=255, verbose_name='ID file tổng Google Sheets')),
                ('drive_folder_id', models.CharField(blank=True, default='', max_length=255, verbose_name='Thư mục Drive của đợt')),
                ('directory_sheet_name', models.CharField(default='DS', max_length=100, verbose_name='Tab danh sách')),
                ('journal_sheet_name', models.CharField(default='Nhật ký', max_length=100, verbose_name='Tab nhật ký')),
                ('completion_named_range', models.CharField(default='MANAGEEXCEL_HOAN_THANH', max_length=120, verbose_name='Tên vùng checkbox hoàn thành')),
                ('start_date', models.DateTimeField(default=django.utils.timezone.now, verbose_name='Thời gian bắt đầu')),
                ('end_date', models.DateTimeField(verbose_name='Hạn hoàn thành')),
                ('status', models.CharField(choices=[('DRAFT', 'Nháp'), ('DEPLOYING', 'Đang tạo file'), ('ACTIVE', 'Đang hoạt động'), ('FAILED', 'Có lỗi triển khai'), ('CLOSED', 'Đã kết thúc')], default='DRAFT', max_length=20)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('created_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='report_batches', to=settings.AUTH_USER_MODEL)),
            ],
            options={'db_table': 'report_batches', 'ordering': ['-created_at']},
        ),
        migrations.CreateModel(
            name='OrganizationReport',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('spreadsheet_id', models.CharField(blank=True, default='', max_length=255)),
                ('status', models.CharField(choices=[('PENDING', 'Đang tạo file'), ('READY', 'Chưa nhập số liệu'), ('IN_PROGRESS', 'Đang nhập'), ('COMPLETED', 'Đã hoàn thành biểu'), ('OVERDUE', 'Quá hạn'), ('SYNC_ERROR', 'Lỗi đồng bộ')], default='PENDING', max_length=20)),
                ('progress_percent', models.PositiveSmallIntegerField(default=0)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('last_synced_at', models.DateTimeField(blank=True, null=True)),
                ('sync_error', models.TextField(blank=True, default='')),
                ('directory_row', models.PositiveIntegerField(blank=True, null=True, verbose_name='Dòng trong tab DS')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('batch', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='organization_reports', to='reports.reportbatch')),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='report_files', to='organizations.organization')),
            ],
            options={'db_table': 'organization_reports', 'ordering': ['organization__code', 'organization__name']},
        ),
        migrations.CreateModel(
            name='OrganizationReportEditor',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('permission_status', models.CharField(choices=[('PENDING', 'Đang cấp quyền'), ('GRANTED', 'Đã cấp quyền'), ('FAILED', 'Cấp quyền thất bại')], default='PENDING', max_length=20)),
                ('permission_error', models.TextField(blank=True, default='')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('report', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='editors', to='reports.organizationreport')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='organization_report_access', to=settings.AUTH_USER_MODEL)),
            ],
            options={'db_table': 'organization_report_editors'},
        ),
        migrations.AddConstraint(
            model_name='organizationreport',
            constraint=models.UniqueConstraint(fields=('batch', 'organization'), name='unique_report_per_batch_organization'),
        ),
        migrations.AddConstraint(
            model_name='organizationreporteditor',
            constraint=models.UniqueConstraint(fields=('report', 'user'), name='unique_editor_per_organization_report'),
        ),
    ]
