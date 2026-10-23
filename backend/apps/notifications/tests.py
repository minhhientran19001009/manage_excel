from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.notifications.models import Notification
from apps.notifications.services import create_notification
from rest_framework.test import APITestCase
from rest_framework import status

User = get_user_model()

class NotificationModelTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='testuser', email='test@example.com', password='password')

    def test_create_notification(self):
        # Test helper function creates record
        notification = create_notification(
            recipient=self.user,
            notification_type='ASSIGNMENT_CREATED',
            title='New Assignment',
            message='You have a new assignment.',
            link='/fill-form/1'
        )
        self.assertEqual(notification.recipient, self.user)
        self.assertEqual(notification.notification_type, 'ASSIGNMENT_CREATED')
        self.assertEqual(notification.title, 'New Assignment')
        self.assertEqual(notification.message, 'You have a new assignment.')
        self.assertEqual(notification.link, '/fill-form/1')
        self.assertFalse(notification.is_read)
        self.assertEqual(Notification.objects.count(), 1)


class NotificationAPITest(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='testuser2', email='test2@example.com', password='password')
        self.client.login(username='testuser2', password='password')
        self.notification = create_notification(
            recipient=self.user,
            notification_type='ASSIGNMENT_CREATED',
            title='Test Title',
            message='Test Message',
            link='/test-link'
        )

    def test_list_notifications(self):
        response = self.client.get('/api/notifications/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        results = response.data
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]['title'], 'Test Title')

    def test_mark_read(self):
        response = self.client.post(f'/api/notifications/{self.notification.id}/mark_read/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.notification.refresh_from_db()
        self.assertTrue(self.notification.is_read)

    def test_mark_all_read(self):
        # Create another notification
        create_notification(
            recipient=self.user,
            notification_type='SUBMISSION_APPROVED',
            title='Approved',
            message='Your submission was approved.'
        )
        
        # Verify unread count is 2
        response = self.client.get('/api/notifications/unread_count/')
        self.assertEqual(response.data['unread_count'], 2)
        
        # Mark all read
        response = self.client.post('/api/notifications/mark_all_read/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        
        # Verify unread count is 0
        response = self.client.get('/api/notifications/unread_count/')
        self.assertEqual(response.data['unread_count'], 0)
