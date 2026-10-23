from django.db import migrations, models
import apps.reports.models


class Migration(migrations.Migration):

    dependencies = [
        ('reports', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='reportbatch',
            name='template_spreadsheet_id',
            field=models.CharField(blank=True, default='', max_length=255, verbose_name='ID file tổng Google Sheets'),
        ),
        migrations.AlterField(
            model_name='reportbatch',
            name='end_date',
            field=models.DateTimeField(default=apps.reports.models.default_report_end_date, verbose_name='Hạn hoàn thành'),
        ),
    ]
