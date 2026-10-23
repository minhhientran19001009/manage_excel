from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('notifications', '0003_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='notification',
            name='notification_type',
            field=models.CharField(
                choices=[
                    ('ASSIGNMENT_CREATED', 'Nhiệm vụ mới được phân công'),
                    ('SUBMISSION_SUBMITTED', 'Báo cáo đã được nộp'),
                    ('SUBMISSION_APPROVED', 'Báo cáo đã được phê duyệt'),
                    ('REVISION_REQUIRED', 'Yêu cầu sửa đổi báo cáo'),
                    ('CAMPAIGN_EXPIRING', 'Đợt báo cáo sắp hết hạn'),
                    ('REPORT_EXPIRING', 'Báo cáo theo đơn vị sắp hết hạn'),
                ],
                max_length=50,
                verbose_name='Loại thông báo',
            ),
        ),
    ]
