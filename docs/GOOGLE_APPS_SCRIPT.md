# Triển khai Google Apps Script cho ManageExcel

1. Đăng nhập bằng Gmail quản trị và tạo/mở dự án Apps Script của hệ thống.
2. Thay nội dung bằng `google-apps-script/Code.gs` và dùng manifest `appsscript.json`.
3. Trong **Project Settings → Script properties**, tạo thuộc tính
   `MANAGEEXCEL_GAS_TOKEN` với một chuỗi bí mật dài, ngẫu nhiên.
4. Chọn **Deploy → Manage deployments → Edit → New version**.
5. Chọn **Execute as: Me** và quyền truy cập phù hợp với máy chủ backend.
6. Trong ManageExcel, vào **Cấu hình hệ thống** và nhập URL Web App `/exec`
   cùng token ở bước 3.
7. Tải Service Account JSON lên, lưu bản nháp và bấm **Kiểm tra kết nối**.
8. Khi OAuth, Drive, Apps Script và SMTP đều đạt, bấm **Kích hoạt**. Không cần
   khởi động lại backend hoặc Celery worker.

Ứng dụng kiểm tra action `health_check` và gọi `copy_report_template` tự động. Admin không cần mở Apps
Script hoặc chạy trigger. Trong thời gian chưa triển khai phiên bản script mới,
backend vẫn thử sao chép nguyên file bằng Drive API rồi mới quay về luồng sao
chép từng tab cũ.
