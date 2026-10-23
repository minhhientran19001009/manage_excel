import os
import django
import sys

# Thiết lập Django settings
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.local")
django.setup()

from django.conf import settings
if "testserver" not in settings.ALLOWED_HOSTS:
    settings.ALLOWED_HOSTS.append("testserver")

from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from apps.form_templates.models import FormTemplate, FormField
from apps.campaigns.models import Campaign, CampaignForm, CampaignFormAssignment
from apps.submissions.models import SubmissionRow
from django.utils import timezone
import datetime

User = get_user_model()

def run_test():
    print("=== BẮT ĐẦU CHẠY THỬ NGHIỆM TÍCH HỢP TOÀN BỘ LUỒNG NGHIỆP VỤ (DJANGO BACKEND) ===")
    
    # 1. Đảm bảo có user admin và sct_user trong DB
    admin_user, created = User.objects.get_or_create(
        username="admin",
        defaults={
            "is_staff": True,
            "is_superuser": True,
            "role": "ADMIN",
            "email": "admin@example.com"
        }
    )
    if created:
        admin_user.set_password("admin123")
        admin_user.save()
        print("-> Đã tạo tài khoản admin: admin / admin123")
    else:
        # Reset password để chắc chắn
        admin_user.set_password("admin123")
        admin_user.is_staff = True
        admin_user.is_superuser = True
        admin_user.role = "ADMIN"
        admin_user.save()
        print("-> Đã cập nhật tài khoản admin: admin / admin123")

    sct_user, created = User.objects.get_or_create(
        username="sct_user",
        defaults={
            "is_staff": False,
            "is_superuser": False,
            "role": "USER",
            "email": "sct_user@example.com"
        }
    )
    if created:
        sct_user.set_password("user123456")
        sct_user.save()
        print("-> Đã tạo tài khoản cán bộ: sct_user / user123456")
    else:
        sct_user.set_password("user123456")
        sct_user.role = "USER"
        sct_user.save()
        print("-> Đã cập nhật tài khoản cán bộ: sct_user / user123456")

    # Khởi tạo APIClient
    client = APIClient()

    # Dùng tài khoản admin để tạo mẫu biểu
    print("\n--- BƯỚC 1: ADMIN ĐĂNG NHẬP VÀ TẠO MẪU BIỂU DỰ LIỆU ---")
    client.force_authenticate(user=admin_user)
    
    # Tạo FormTemplate qua API
    form_data = {
        "title": "Báo cáo sản lượng lúa vụ mùa 2026",
        "code": "BC_SAN_LUONG",
        "description": "Báo cáo diện tích và sản lượng lúa của các đơn vị",
        "fields": [
            {
                "code": "dien_tich",
                "label": "Diện tích canh tác (ha)",
                "field_type": "NUMBER",
                "required": True,
                "order": 1
            },
            {
                "code": "nang_suat",
                "label": "Năng suất (tạ/ha)",
                "field_type": "NUMBER",
                "required": True,
                "order": 2
            },
            {
                "code": "ghi_chu",
                "label": "Ghi chú",
                "field_type": "TEXT",
                "required": False,
                "order": 3
            }
        ]
    }
    
    # Xóa FormTemplate cũ nếu có để tránh trùng code unique
    FormTemplate.objects.filter(code="BC_SAN_LUONG").delete()
    
    res = client.post("/api/form-templates/", form_data, format="json")
    assert res.status_code == 201, f"Tạo FormTemplate thất bại: {res.data}"
    form_template_id = res.data["id"]
    print(f"-> Tạo thành công FormTemplate. ID: {form_template_id}, Code: {res.data['code']}")

    # 2. Tạo đợt báo cáo (Campaign)
    print("\n--- BƯỚC 2: ADMIN TẠO ĐỢT BÁO CÁO (CAMPAIGN) ---")
    campaign_data = {
        "title": "Thu thập số liệu lúa vụ mùa 2026",
        "code": "CAMPAIGN_LUA_2026",
        "description": "Đợt thu thập diện tích và sản lượng lúa năm 2026",
        "start_date": timezone.now().isoformat(),
        "end_date": (timezone.now() + datetime.timedelta(days=30)).isoformat(),
        "is_active": True
    }
    
    Campaign.objects.filter(code="CAMPAIGN_LUA_2026").delete()
    
    res = client.post("/api/campaigns/", campaign_data, format="json")
    assert res.status_code == 201, f"Tạo Campaign thất bại: {res.data}"
    campaign_id = res.data["id"]
    drive_folder_id = res.data.get("drive_folder_id")
    print(f"-> Tạo thành công Campaign. ID: {campaign_id}, Google Drive Folder ID: {drive_folder_id}")

    # 3. Đính kèm mẫu biểu vào đợt báo cáo và giao việc
    print("\n--- BƯỚC 3: ADMIN ĐÍNH KÈM BIỂU MẪU VÀ GIAO NHIỆM VỤ CHO CÁN BỘ ---")
    cf_data = {
        "campaign": campaign_id,
        "form_template": form_template_id
    }
    
    res = client.post("/api/campaign-forms/", cf_data, format="json")
    assert res.status_code == 201, f"Đính kèm biểu mẫu thất bại: {res.data}"
    cf_id = res.data["id"]
    spreadsheet_id = res.data.get("spreadsheet_id")
    print(f"-> Đính kèm thành công. CampaignForm ID: {cf_id}, Google Sheets ID: {spreadsheet_id}")
    
    # Giao việc cho sct_user
    assign_data = {
        "campaign_form": cf_id,
        "user": sct_user.id
    }
    
    res = client.post("/api/assignments/", assign_data, format="json")
    assert res.status_code == 201, f"Giao nhiệm vụ thất bại: {res.data}"
    assignment_id = res.data["id"]
    print(f"-> Giao nhiệm vụ thành công cho user 'sct_user'. Assignment ID: {assignment_id}, Trạng thái ban đầu: {res.data['status']}")

    # 4. Đăng nhập với tư cách cán bộ sct_user để điền biểu mẫu (Lưu nháp & Nộp)
    print("\n--- BƯỚC 4: CÁN BỘ ĐĂNG NHẬP, NHẬP LIỆU (BULK SAVE) ---")
    client.force_authenticate(user=sct_user)
    
    # Giả lập nhập 2 dòng dữ liệu
    bulk_data = {
        "assignment": assignment_id,
        "rows": [
            {
                "row_order": 0,
                "data_jsonb": {
                    "dien_tich": 150,
                    "nang_suat": 52,
                    "ghi_chu": "Thời tiết thuận lợi, năng suất cao"
                }
            },
            {
                "row_order": 1,
                "data_jsonb": {
                    "dien_tich": 200,
                    "nang_suat": 48,
                    "ghi_chu": "Thiếu nước cục bộ ở một số vùng"
                }
            }
        ]
    }
    
    res = client.post("/api/submission-rows/bulk_save/", bulk_data, format="json")
    assert res.status_code == 200, f"Lưu nháp (bulk_save) thất bại: {res.data}"
    print(f"-> Lưu nháp thành công {len(res.data['rows'])} dòng dữ liệu.")
    for row in res.data["rows"]:
        print(f"   + Dòng {row['row_order']}: {row['data_jsonb']}")

    # 5. Cán bộ nộp báo cáo
    print("\n--- BƯỚC 5: CÁN BỘ NỘP BÁO CÁO (SUBMIT) ---")
    res = client.post(f"/api/assignments/{assignment_id}/submit/", {}, format="json")
    assert res.status_code == 200, f"Nộp báo cáo thất bại: {res.data}"
    print(f"-> Nộp báo cáo thành công. Trạng thái mới: {res.data['status']}, Thời gian nộp: {res.data['submitted_at']}")

    # 6. Đăng nhập lại với tư cách admin để xem dữ liệu gộp tổng hợp
    print("\n--- BƯỚC 6: ADMIN ĐĂNG NHẬP VÀ XEM DỮ LIỆU TỔNG HỢP (CONSOLIDATED DATA) ---")
    client.force_authenticate(user=admin_user)
    
    res = client.get(f"/api/campaign-forms/{cf_id}/consolidated_data/")
    assert res.status_code == 200, f"Lấy dữ liệu gộp thất bại: {res.data}"
    
    print(f"-> Tiêu đề cột (Headers): {[h['label'] for h in res.data['headers']]}")
    print(f"-> Số dòng dữ liệu gộp từ các địa phương: {len(res.data['rows'])}")
    for r in res.data["rows"]:
        print(f"   + Đơn vị: {r['organization_name']} | Người báo cáo: {r['reporter_name']} | Trạng thái: {r['status']} | Dữ liệu: {r['data']}")

    # 7. Đồng bộ dữ liệu lên Google Sheets
    print("\n--- BƯỚC 7: ADMIN ĐỒNG BỘ DỮ LIỆU LÊN GOOGLE SHEETS ---")
    res = client.post(f"/api/campaign-forms/{cf_id}/sync_google_sheet/")
    assert res.status_code == 200, f"Đồng bộ Google Sheets thất bại: {res.data}"
    print(f"-> Đồng bộ Google Sheets thành công: {res.data['message']}")

    print("\n=== TẤT CẢ CÁC BƯỚC THỬ NGHIỆM ĐÃ THÀNH CÔNG 100%! HỆ THỐNG HOẠT ĐỘNG HOÀN HẢO! ===")

if __name__ == "__main__":
    run_test()
