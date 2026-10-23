import unittest

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from apps.form_templates.models import FormTemplate, FormField
from apps.campaigns.models import Campaign, CampaignForm, CampaignFormAssignment
from apps.submissions.models import SubmissionRow
from apps.audit.models import AuditLog

User = get_user_model()

@unittest.skip('Luồng Campaign/Form cũ đã được thay bằng báo cáo Google Sheet theo đơn vị.')
class AuditLogTests(APITestCase):
    def setUp(self):
        # 1. Tạo users
        self.admin_user = User.objects.create_superuser(
            username="admin_test",
            email="admin_test@example.com",
            password="password123",
            role="ADMIN"
        )
        self.staff_user = User.objects.create_user(
            username="staff_test",
            email="staff_test@example.com",
            password="password123",
            role="USER"
        )

        # 2. Tạo FormTemplate
        self.template = FormTemplate.objects.create(
            title="Biểu mẫu kiểm thử",
            code="BM_TEST",
            description="Mô tả kiểm thử"
        )
        self.field_number = FormField.objects.create(
            template=self.template,
            code="col_num",
            label="Cột số",
            field_type="NUMBER",
            required=True,
            order=1
        )
        self.field_text = FormField.objects.create(
            template=self.template,
            code="col_txt",
            label="Cột chữ",
            field_type="TEXT",
            required=False,
            order=2
        )

        # 3. Tạo Campaign
        self.campaign = Campaign.objects.create(
            title="Đợt báo cáo kiểm thử",
            start_date=timezone.now(),
            end_date=timezone.now() + timezone.timedelta(days=1)
        )

        # 4. Gắn FormTemplate vào Campaign
        self.campaign_form = CampaignForm.objects.create(
            campaign=self.campaign,
            form_template=self.template
        )

        # 5. Giao nhiệm vụ cho Cán bộ
        self.assignment = CampaignFormAssignment.objects.create(
            campaign_form=self.campaign_form,
            user=self.staff_user,
            status="DRAFT"
        )

    def test_cell_level_audit_logs_on_bulk_save(self):
        """
        Kiểm tra hệ thống so sánh ở mức ô (Cell-level comparison)
        và tự động ghi log vào bảng AuditLog khi cán bộ lưu nháp.
        """
        # Login sct_user
        self.client.force_authenticate(user=self.staff_user)

        # Bước 1: Lưu nháp lần đầu (tạo mới dòng)
        bulk_save_url = "/api/submission-rows/bulk_save/"
        payload = {
            "assignment": self.assignment.id,
            "rows": [
                {
                    "row_uuid": "e8a946b5-0c4a-4467-bc22-3a5c2d3fb891",
                    "row_order": 0,
                    "data_jsonb": {
                        "col_num": 100,
                        "col_txt": "Hello"
                    }
                }
            ]
        }
        response = self.client.post(bulk_save_url, payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Vì đây là tạo mới dòng, hệ thống ghi nhận action="CREATE_ROW"
        create_logs = AuditLog.objects.filter(assignment=self.assignment, action="CREATE_ROW")
        self.assertEqual(create_logs.count(), 1)
        self.assertEqual(str(create_logs.first().row_uuid), "e8a946b5-0c4a-4467-bc22-3a5c2d3fb891")

        # Bước 2: Sửa đổi giá trị ô để kiểm tra cập nhật (so sánh cũ - mới)
        payload_update = {
            "assignment": self.assignment.id,
            "rows": [
                {
                    "row_uuid": "e8a946b5-0c4a-4467-bc22-3a5c2d3fb891",
                    "row_order": 0,
                    "data_jsonb": {
                        "col_num": 250, # Sửa từ 100 -> 250
                        "col_txt": "Hello" # Giữ nguyên
                    }
                }
            ]
        }
        # Reset log count trước khi gọi
        AuditLog.objects.all().delete()

        response = self.client.post(bulk_save_url, payload_update, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Phải ghi nhận đúng 1 thay đổi ở ô col_num, col_txt không thay đổi nên không có log
        new_logs = AuditLog.objects.filter(assignment=self.assignment, action="UPDATE_CELL")
        self.assertEqual(new_logs.count(), 1)
        update_log = new_logs.first()
        self.assertEqual(update_log.column_code, "col_num")
        self.assertEqual(update_log.old_value, "100")
        self.assertEqual(update_log.new_value, "250")

    def test_workflow_status_audit_logs(self):
        """
        Kiểm tra hệ thống ghi nhận log hành động Submit, Approve, Reject.
        """
        # Tạo dữ liệu dòng trước để thỏa mãn điều kiện validation của submit
        from apps.submissions.models import SubmissionRow
        SubmissionRow.objects.create(
            assignment=self.assignment,
            row_uuid="e8a946b5-0c4a-4467-bc22-3a5c2d3fb891",
            row_order=0,
            data_jsonb={"col_num": 100, "col_txt": "Hello"}
        )

        # Login sct_user để submit
        self.client.force_authenticate(user=self.staff_user)
        submit_url = f"/api/assignments/{self.assignment.id}/submit/"
        response = self.client.post(submit_url, {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Kiểm tra log Submit
        submit_log = AuditLog.objects.filter(assignment=self.assignment, action="SUBMIT").first()
        self.assertIsNotNone(submit_log)
        self.assertEqual(submit_log.old_value, "DRAFT")
        self.assertEqual(submit_log.new_value, "SUBMITTED")

        # Login admin để reject
        self.client.force_authenticate(user=self.admin_user)
        reject_url = f"/api/assignments/{self.assignment.id}/reject_revision/"
        response = self.client.post(reject_url, {"comment": "Cần sửa lại thông tin"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        # Kiểm tra log Reject
        reject_log = AuditLog.objects.filter(assignment=self.assignment, action="REJECT_REVISION").first()
        self.assertIsNotNone(reject_log)
        self.assertEqual(reject_log.old_value, "SUBMITTED")
        self.assertEqual(reject_log.new_value, "Cần sửa lại thông tin")
