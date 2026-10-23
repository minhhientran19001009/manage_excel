from django.test import TestCase
from django.utils import timezone
from apps.form_templates.models import FormTemplate
from apps.campaigns.models import Campaign, CampaignForm

class CampaignFormCleanupTests(TestCase):
    def setUp(self):
        # Tạo Campaign
        self.campaign = Campaign.objects.create(
            title="Đợt báo cáo A",
            code="CAMPAIGN_A",
            start_date=timezone.now(),
            end_date=timezone.now() + timezone.timedelta(days=1)
        )
        
        # Tạo FormTemplate
        self.template = FormTemplate.objects.create(
            title="Mẫu A",
            code="TEMPLATE_A",
            description="Mô tả mẫu A"
        )

    def test_campaign_form_deletion_deletes_template(self):
        """
        Xóa CampaignForm riêng lẻ sẽ dọn dẹp FormTemplate tương ứng.
        """
        cf = CampaignForm.objects.create(
            campaign=self.campaign,
            form_template=self.template
        )
        
        # Kiểm tra trước khi xóa
        self.assertTrue(FormTemplate.objects.filter(id=self.template.id).exists())
        
        # Thực hiện xóa CampaignForm
        cf.delete()
        
        # FormTemplate phải bị xóa tự động
        self.assertFalse(FormTemplate.objects.filter(id=self.template.id).exists())

    def test_campaign_deletion_deletes_template(self):
        """
        Xóa Campaign kéo theo xóa CampaignForm qua cascade, signal phải dọn dẹp FormTemplate.
        """
        CampaignForm.objects.create(
            campaign=self.campaign,
            form_template=self.template
        )
        
        self.assertTrue(FormTemplate.objects.filter(id=self.template.id).exists())
        
        # Thực hiện xóa Campaign
        self.campaign.delete()
        
        # FormTemplate phải bị xóa tự động
        self.assertFalse(FormTemplate.objects.filter(id=self.template.id).exists())

    def test_shared_template_not_deleted_until_last_form_deleted(self):
        """
        Nếu FormTemplate được dùng chung bởi nhiều CampaignForm,
        nó chỉ bị xóa khi CampaignForm cuối cùng tham chiếu nó bị xóa.
        """
        campaign_b = Campaign.objects.create(
            title="Đợt báo cáo B",
            code="CAMPAIGN_B",
            start_date=timezone.now(),
            end_date=timezone.now() + timezone.timedelta(days=1)
        )
        
        cf1 = CampaignForm.objects.create(
            campaign=self.campaign,
            form_template=self.template
        )
        
        cf2 = CampaignForm.objects.create(
            campaign=campaign_b,
            form_template=self.template
        )
        
        self.assertTrue(FormTemplate.objects.filter(id=self.template.id).exists())
        
        # Xóa CampaignForm thứ nhất
        cf1.delete()
        
        # FormTemplate KHÔNG được bị xóa vì cf2 vẫn còn dùng
        self.assertTrue(FormTemplate.objects.filter(id=self.template.id).exists())
        
        # Xóa CampaignForm thứ hai
        cf2.delete()
        
        # Bây giờ FormTemplate mới bị xóa
        self.assertFalse(FormTemplate.objects.filter(id=self.template.id).exists())
