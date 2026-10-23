from django.db import migrations, models
from django.db.models.functions import Lower


def normalize_officer_google_identities(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    seen_emails = {}

    for user in User.objects.exclude(email="").order_by("id"):
        email = user.email.strip().lower()
        if email in seen_emails:
            raise RuntimeError(
                "Cannot enable Google login: duplicate email "
                f"'{email}' exists on users {seen_emails[email]} and {user.id}."
            )
        seen_emails[email] = user.id

    for user in User.objects.exclude(email="").order_by("id"):
        email = user.email.strip().lower()
        user.email = email
        user.save(update_fields=["email"])


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0003_alter_user_role"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="google_sub",
            field=models.CharField(
                blank=True,
                max_length=255,
                null=True,
                unique=True,
                verbose_name="Google Account ID",
            ),
        ),
        migrations.RunPython(normalize_officer_google_identities, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(
                Lower("email"),
                condition=~models.Q(email=""),
                name="users_email_ci_unique_nonempty",
            ),
        ),
    ]
