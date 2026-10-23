import uuid
from django.db import models
from apps.campaigns.models import CampaignFormAssignment

class SubmissionRow(models.Model):
    assignment = models.ForeignKey(
        CampaignFormAssignment, 
        related_name="rows", 
        on_delete=models.CASCADE,
        verbose_name="Nhiệm vụ gán"
    )
    row_uuid = models.UUIDField(
        default=uuid.uuid4, 
        editable=False, 
        verbose_name="UUID dòng"
    )
    row_order = models.IntegerField(
        default=0, 
        verbose_name="Thứ tự dòng"
    )
    data_jsonb = models.JSONField(
        default=dict, 
        verbose_name="Dữ liệu dòng (JSON)"
    )
    created_at = models.DateTimeField(
        auto_now_add=True, 
        verbose_name="Ngày tạo"
    )
    updated_at = models.DateTimeField(
        auto_now=True, 
        verbose_name="Ngày cập nhật"
    )

    class Meta:
        db_table = "submission_rows"
        verbose_name = "Dòng dữ liệu nhập"
        verbose_name_plural = "Dòng dữ liệu nhập"
        ordering = ["row_order", "id"]

    def __str__(self):
        return f"Row {self.row_order} - {self.assignment}"
