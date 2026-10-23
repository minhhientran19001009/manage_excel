from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('reports', '0006_organizationreport_access_lock'),
    ]

    operations = [
        migrations.AddField(
            model_name='organizationreporteditor',
            name='reminder_acknowledged_at',
            field=models.DateTimeField(
                blank=True,
                null=True,
                verbose_name='Thời điểm cán bộ đánh dấu đã đọc thông báo',
            ),
        ),
    ]
