import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('reports', '0004_reportbatch_selected_organizations'),
    ]

    operations = [
        migrations.CreateModel(
            name='ReportSyncRun',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('trigger', models.CharField(choices=[('MANUAL', 'Thủ công'), ('SCHEDULED', 'Tự động')], default='MANUAL', max_length=20)),
                ('status', models.CharField(choices=[('PENDING', 'Đang chờ'), ('RUNNING', 'Đang đồng bộ'), ('COMPLETED', 'Hoàn thành'), ('PARTIAL', 'Hoàn thành một phần'), ('FAILED', 'Thất bại')], default='PENDING', max_length=20)),
                ('total_reports', models.PositiveIntegerField(default=0)),
                ('processed_reports', models.PositiveIntegerField(default=0)),
                ('succeeded_reports', models.PositiveIntegerField(default=0)),
                ('failed_reports', models.PositiveIntegerField(default=0)),
                ('error_message', models.TextField(blank=True, default='')),
                ('started_at', models.DateTimeField(blank=True, null=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('batch', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='sync_runs', to='reports.reportbatch')),
                ('requested_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='requested_report_sync_runs', to=settings.AUTH_USER_MODEL)),
            ],
            options={'db_table': 'report_sync_runs', 'ordering': ['-created_at']},
        ),
        migrations.CreateModel(
            name='ReportSyncRunItem',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('status', models.CharField(choices=[('PENDING', 'Đang chờ'), ('SUCCESS', 'Thành công'), ('FAILED', 'Thất bại')], default='PENDING', max_length=20)),
                ('attempts', models.PositiveSmallIntegerField(default=0)),
                ('error_message', models.TextField(blank=True, default='')),
                ('last_attempt_at', models.DateTimeField(blank=True, null=True)),
                ('report', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='sync_run_items', to='reports.organizationreport')),
                ('run', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='items', to='reports.reportsyncrun')),
            ],
            options={'db_table': 'report_sync_run_items', 'ordering': ['attempts', 'id']},
        ),
        migrations.AddConstraint(
            model_name='reportsyncrun',
            constraint=models.UniqueConstraint(condition=Q(('status__in', ['PENDING', 'RUNNING'])), fields=('batch',), name='unique_active_sync_run_per_batch'),
        ),
        migrations.AddConstraint(
            model_name='reportsyncrunitem',
            constraint=models.UniqueConstraint(fields=('run', 'report'), name='unique_report_per_sync_run'),
        ),
    ]
