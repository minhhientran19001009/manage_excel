from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('organizations', '0001_initial'),
        ('reports', '0003_alter_reportbatch_end_date_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='reportbatch',
            name='selected_organizations',
            field=models.ManyToManyField(
                blank=True,
                related_name='selected_report_batches',
                to='organizations.organization',
                verbose_name='Đơn vị đã chọn',
            ),
        ),
    ]
