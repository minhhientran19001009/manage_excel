from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0001_google_system_config'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='googlesystemconfig',
            name='allowed_email_domains',
        ),
    ]
