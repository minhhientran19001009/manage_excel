from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('reports', '0005_reportsyncrun_reportsyncrunitem'),
    ]

    operations = [
        migrations.AddField(
            model_name='organizationreport',
            name='access_lock_status',
            field=models.CharField(
                choices=[
                    ('WRITABLE', 'Được chỉnh sửa'),
                    ('LOCKING', 'Đang khóa'),
                    ('LOCKED', 'Đã khóa'),
                    ('FAILED', 'Khóa thất bại'),
                ],
                default='WRITABLE', max_length=20,
                verbose_name='Trạng thái khóa chỉnh sửa',
            ),
        ),
        migrations.AddField(
            model_name='organizationreport',
            name='access_lock_started_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='organizationreport',
            name='access_locked_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='organizationreport',
            name='access_lock_error',
            field=models.TextField(blank=True, default=''),
        ),
    ]
