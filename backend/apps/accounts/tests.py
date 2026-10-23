from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
import openpyxl
from rest_framework import status
from rest_framework.test import APITestCase

from apps.organizations.models import Organization


User = get_user_model()


@override_settings(GOOGLE_OAUTH_CLIENT_ID="test-client.apps.googleusercontent.com")
class GoogleLoginTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="officer@gmail.com",
            email="officer@gmail.com",
            role=User.USER,
            password="legacy-password",
        )

    def google_claims(self, **overrides):
        claims = {
            "sub": "google-subject-123",
            "email": "officer@gmail.com",
            "email_verified": True,
            "iss": "https://accounts.google.com",
            "aud": "test-client.apps.googleusercontent.com",
        }
        claims.update(overrides)
        return claims

    @patch("apps.accounts.views.google_id_token.verify_oauth2_token")
    def test_existing_officer_can_login_and_bind_google_subject(self, verify_token):
        verify_token.return_value = self.google_claims()

        response = self.client.post(
            "/api/auth/google/",
            {"credential": "valid-id-token"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.google_sub, "google-subject-123")
        self.assertEqual(int(self.client.session["_auth_user_id"]), self.user.id)

    @patch("apps.accounts.views.google_id_token.verify_oauth2_token")
    def test_unknown_google_email_is_not_auto_registered(self, verify_token):
        verify_token.return_value = self.google_claims(email="unknown@gmail.com")

        response = self.client.post(
            "/api/auth/google/",
            {"credential": "valid-id-token"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(User.objects.count(), 1)

    @patch("apps.accounts.views.google_id_token.verify_oauth2_token")
    def test_non_authoritative_google_email_is_rejected(self, verify_token):
        verify_token.return_value = self.google_claims(
            email="officer@example.com",
            email_verified=True,
        )

        response = self.client.post(
            "/api/auth/google/",
            {"credential": "valid-id-token"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_officer_cannot_use_legacy_password_login(self):
        response = self.client.post(
            "/api/auth/login/",
            {"username": self.user.username, "password": "legacy-password"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_google_config_exposes_public_client_id(self):
        response = self.client.get("/api/auth/google/config/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["enabled"])
        self.assertEqual(
            response.data["client_id"],
            "test-client.apps.googleusercontent.com",
        )


class OfficerExcelImportTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='import-admin', email='import-admin@example.com', role=User.ADMIN,
        )
        self.organization = Organization.objects.create(name='Đảng bộ kiểm thử', code='DB_TEST')
        self.client.force_authenticate(self.admin)

    @staticmethod
    def make_excel(headers, rows):
        workbook = openpyxl.Workbook()
        worksheet = workbook.active
        worksheet.append(headers)
        for row in rows:
            worksheet.append(row)
        content = BytesIO()
        workbook.save(content)
        return SimpleUploadedFile(
            'can_bo.xlsx',
            content.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )

    def test_download_template_contains_only_required_columns(self):
        response = self.client.get('/api/users/download_template/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        workbook = openpyxl.load_workbook(BytesIO(response.content), data_only=True)
        self.assertEqual(
            [workbook.active.cell(row=1, column=index).value for index in range(1, 4)],
            ['Họ và tên', 'Email Google', 'Mã đơn vị'],
        )
        self.assertIsNone(workbook.active.cell(row=1, column=4).value)

    def test_import_requires_name_email_and_existing_organization(self):
        upload = self.make_excel(
            ['Họ và tên', 'Email Google', 'Mã đơn vị'],
            [
                ['Nguyễn Văn A', 'canbo@example.com', 'DB_TEST'],
                ['', 'thieu-ten@example.com', 'DB_TEST'],
                ['Sai đơn vị', 'sai-don-vi@example.com', 'KHONG_CO'],
            ],
        )

        response = self.client.post('/api/users/import_excel/', {'file': upload}, format='multipart')

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data['created_count'], 1)
        self.assertEqual(User.objects.filter(email='canbo@example.com').count(), 1)
        imported_user = User.objects.get(email='canbo@example.com')
        self.assertEqual(imported_user.organization_id, self.organization.id)
        self.assertEqual(imported_user.role, User.USER)
        self.assertFalse(imported_user.has_usable_password())
        self.assertIn('Họ và tên không được để trống.', response.data['errors'][0])
        self.assertIn('Mã đơn vị "KHONG_CO" không tồn tại', response.data['errors'][1])

    def test_cannot_create_officer_without_an_organization(self):
        response = self.client.post('/api/users/', {
            'username': 'khong-don-vi@example.com',
            'email': 'khong-don-vi@example.com',
            'first_name': 'Không đơn vị',
            'role': User.USER,
            'organization': None,
            'is_active': True,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('organization', response.data)
