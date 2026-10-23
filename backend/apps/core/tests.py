import json
from unittest.mock import patch

from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User

from .models import GoogleSystemConfig, SystemConfigAuditLog


@override_settings(SYSTEM_CONFIG_ENCRYPTION_KEY='test-system-config-encryption-key-123456789')
class GoogleSystemConfigTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='system-admin', password='secret123', email='admin@gmail.com', role='ADMIN',
        )
        self.sub_admin = User.objects.create_user(
            username='sub-admin', password='secret123', email='sub@gmail.com', role='SUB_ADMIN',
        )
        self.payload = {
            'admin_email': 'new.admin@gmail.com',
            'oauth_client_id': '123-example.apps.googleusercontent.com',
            'drive_root_folder_id': 'root-folder-id',
            'apps_script_url': 'https://script.google.com/macros/s/example/exec',
            'apps_script_token': 'gas-plain-secret',
            'apps_script_timeout_seconds': 90,
            'service_account_json': json.dumps({
                'type': 'service_account',
                'project_id': 'manageexcel-test',
                'private_key': '-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----\n',
                'client_email': 'robot@manageexcel-test.iam.gserviceaccount.com',
                'token_uri': 'https://oauth2.googleapis.com/token',
            }),
            'smtp_host': 'smtp.gmail.com',
            'smtp_port': 587,
            'smtp_use_tls': True,
            'smtp_email': 'new.admin@gmail.com',
            'smtp_app_password': 'smtp-plain-secret',
            'default_from_email': 'new.admin@gmail.com',
        }

    def test_only_main_admin_can_manage_configuration(self):
        self.client.force_authenticate(self.sub_admin)
        response = self.client.get('/api/system-settings/google/')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(self.admin)
        response = self.client.get('/api/system-settings/google/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_new_superuser_is_bootstrapped_as_main_admin(self):
        user = User.objects.create_superuser(
            username='rescue-admin', email='rescue@gmail.com', password='secret123',
        )
        self.assertTrue(user.is_superuser)
        self.assertEqual(user.role, User.ADMIN)

    def test_secrets_are_encrypted_and_never_returned(self):
        self.client.force_authenticate(self.admin)
        response = self.client.put('/api/system-settings/google/', self.payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

        config = GoogleSystemConfig.objects.get(pk=1)
        self.assertNotIn('gas-plain-secret', config.apps_script_token_encrypted)
        self.assertNotIn('smtp-plain-secret', config.smtp_app_password_encrypted)
        self.assertNotIn('PRIVATE KEY', config.service_account_json_encrypted)
        self.assertEqual(config.apps_script_token, 'gas-plain-secret')
        self.assertEqual(config.smtp_app_password, 'smtp-plain-secret')
        self.assertNotIn('apps_script_token', response.data)
        self.assertNotIn('smtp_app_password', response.data)
        self.assertNotIn('service_account_json', response.data)
        self.assertTrue(response.data['has_service_account'])
        self.assertFalse(response.data['is_active'])

    @patch('apps.core.views.test_runtime_config')
    def test_configuration_must_be_tested_before_activation(self, test_runtime):
        self.client.force_authenticate(self.admin)
        save_response = self.client.put('/api/system-settings/google/', self.payload, format='json')
        self.assertEqual(save_response.status_code, status.HTTP_200_OK)

        blocked = self.client.post('/api/system-settings/google/activate/')
        self.assertEqual(blocked.status_code, status.HTTP_400_BAD_REQUEST)

        test_runtime.return_value = (True, {
            'oauth': {'success': True, 'message': 'OK'},
            'drive': {'success': True, 'message': 'OK'},
            'apps_script': {'success': True, 'message': 'OK'},
            'smtp': {'success': True, 'message': 'OK'},
        })
        tested = self.client.post('/api/system-settings/google/test/')
        self.assertEqual(tested.status_code, status.HTTP_200_OK)

        activated = self.client.post('/api/system-settings/google/activate/')
        self.assertEqual(activated.status_code, status.HTTP_200_OK)
        self.assertTrue(activated.data['is_active'])
        self.assertEqual(SystemConfigAuditLog.objects.filter(action='ACTIVATE').count(), 1)

    @patch('apps.core.views.test_runtime_config')
    def test_google_owner_email_does_not_have_to_be_a_login_account(self, test_runtime):
        self.assertFalse(User.objects.filter(email=self.payload['admin_email']).exists())
        self.client.force_authenticate(self.admin)
        self.client.put('/api/system-settings/google/', self.payload, format='json')
        test_runtime.return_value = (True, {})
        self.client.post('/api/system-settings/google/test/')

        response = self.client.post('/api/system-settings/google/activate/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['is_active'])

    @patch('apps.core.views.test_runtime_config')
    def test_public_config_exposes_only_client_id(self, test_runtime):
        self.client.force_authenticate(self.admin)
        self.client.put('/api/system-settings/google/', self.payload, format='json')
        test_runtime.return_value = (True, {})
        self.client.post('/api/system-settings/google/test/')
        self.client.post('/api/system-settings/google/activate/')
        self.client.force_authenticate(user=None)

        response = self.client.get('/api/system-settings/google/public/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {
            'enabled': True,
            'client_id': self.payload['oauth_client_id'],
        })
