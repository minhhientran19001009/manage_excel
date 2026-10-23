# KẾ HOẠCH XÂY DỰNG HỆ THỐNG THU THẬP, TỔNG HỢP VÀ THỐNG KÊ BIỂU MẪU ĐỘNG

## 1. Tổng quan dự án

### 1.1. Tên dự án đề xuất

**Hệ thống quản lý biểu mẫu báo cáo động và tổng hợp dữ liệu theo kỳ**

### 1.2. Mục tiêu

Xây dựng một hệ thống cho phép cơ quan, đơn vị:

- Tạo nhiều mẫu biểu có cấu trúc cột khác nhau.
- Gửi biểu mẫu đến từng cá nhân hoặc nhóm người dùng.
- Cho phép người dùng nhập và chỉnh sửa dữ liệu trực tiếp trên hệ thống.
- Quản lý thời gian bắt đầu, hạn hoàn thành và lịch nhắc hạn.
- Lưu lịch sử chỉnh sửa của từng người dùng.
- Tự động khóa biểu mẫu sau thời hạn.
- Gửi thông báo trong hệ thống và email.
- Tổng hợp dữ liệu của từng mẫu thành file Excel chung.
- Thống kê dữ liệu theo các trường đã được cấu hình.
- Bảo đảm phân quyền, truy vết và an toàn dữ liệu trong môi trường cơ quan nhà nước.

### 1.3. Nguyên tắc thiết kế cốt lõi

Hệ thống không nên lưu mỗi biểu mẫu dưới dạng một file Excel riêng để người dùng chỉnh sửa trực tiếp.

Phương án phù hợp:

1. Quản trị viên thiết kế cấu trúc biểu mẫu trên hệ thống.
2. Hệ thống lưu cấu trúc biểu mẫu và dữ liệu trong cơ sở dữ liệu.
3. Người dùng nhập dữ liệu trên giao diện dạng bảng.
4. Excel chỉ được sử dụng để:
   - Nhập danh sách ban đầu.
   - Tải mẫu tham khảo.
   - Kết xuất dữ liệu tổng hợp.
   - Lưu trữ hoặc gửi báo cáo khi cần.

Cách triển khai này giúp:

- Kiểm tra trường bắt buộc.
- Khóa dữ liệu theo hạn.
- Lưu lịch sử chỉnh sửa.
- Thống kê tự động.
- Quản lý phiên bản.
- Kiểm soát quyền xem và sửa dữ liệu.
- Tránh xung đột file.

---

# 2. Phạm vi nghiệp vụ

## 2.1. Các nhóm người dùng

### Quản trị hệ thống

- Quản lý tài khoản.
- Quản lý đơn vị, phòng ban.
- Quản lý vai trò và quyền.
- Cấu hình hệ thống.
- Xem nhật ký kỹ thuật.
- Quản lý sao lưu và phục hồi.

### Quản trị nghiệp vụ

- Tạo mẫu biểu.
- Quản lý phiên bản mẫu.
- Tạo đợt thu thập.
- Chọn danh sách người nhận.
- Thiết lập hạn và lịch nhắc.
- Theo dõi tiến độ.
- Tổng hợp và xuất dữ liệu.
- Xem thống kê.

### Lãnh đạo hoặc người phê duyệt

- Xem báo cáo thuộc phạm vi phụ trách.
- Phê duyệt hoặc từ chối.
- Yêu cầu bổ sung.
- Xem thống kê tổng hợp.
- Xuất báo cáo.

### Cán bộ đầu mối đơn vị

- Nhập dữ liệu thay mặt đơn vị.
- Theo dõi thành viên thuộc đơn vị nếu được phân quyền.
- Tổng hợp dữ liệu cấp đơn vị.
- Gửi báo cáo lên cấp trên.

### Người kê khai

- Nhận biểu mẫu được giao.
- Nhập dữ liệu.
- Lưu bản nháp.
- Gửi báo cáo.
- Chỉnh sửa trước hạn.
- Xem lịch sử của chính mình.

---

# 3. Mô hình nghiệp vụ tổng thể

Luồng nghiệp vụ chính:

**Mẫu biểu → Phiên bản mẫu → Đợt thu thập → Danh sách người nhận → Phiếu báo cáo → Phiên bản dữ liệu → Phê duyệt → Tổng hợp → Thống kê → Lưu trữ**

## 3.1. Mẫu biểu

Mỗi mẫu biểu gồm:

- Tên mẫu.
- Mã mẫu.
- Mô tả.
- Đơn vị sở hữu.
- Nhóm nghiệp vụ.
- Danh sách trường dữ liệu.
- Quy tắc kiểm tra.
- Cấu hình thống kê.
- Phiên bản.
- Trạng thái.

## 3.2. Đợt thu thập

Mỗi đợt thu thập gồm:

- Tên đợt.
- Mẫu biểu sử dụng.
- Phiên bản mẫu.
- Danh sách người nhận.
- Thời gian bắt đầu.
- Hạn cuối.
- Các mốc nhắc hạn.
- Người phê duyệt.
- Quy tắc khóa dữ liệu.
- Nội dung thông báo.
- Phạm vi dữ liệu.
- Trạng thái đợt.

## 3.3. Phiếu báo cáo

Mỗi người nhận có một phiếu báo cáo riêng.

Trạng thái đề xuất:

- Chưa mở.
- Đã xem.
- Bản nháp.
- Chưa hoàn thành.
- Đã gửi.
- Đã cập nhật.
- Chờ phê duyệt.
- Yêu cầu bổ sung.
- Đã phê duyệt.
- Bị từ chối.
- Quá hạn.
- Đã khóa.
- Được mở lại.

---

# 4. Kế hoạch triển khai theo giai đoạn

## Giai đoạn 1. Khảo sát và chốt yêu cầu

### Bước 1. Thu thập yêu cầu từ các đơn vị sử dụng

Thực hiện phỏng vấn:

- Quản trị hệ thống.
- Cán bộ nghiệp vụ.
- Người nhập liệu.
- Lãnh đạo phê duyệt.
- Bộ phận công nghệ thông tin.
- Bộ phận pháp chế hoặc chuyên trách an toàn thông tin.

Nội dung cần làm rõ:

- Loại biểu mẫu thường sử dụng.
- Số lượng cột trung bình.
- Có bảng con hoặc nhiều dòng hay không.
- Có nhiều sheet hay không.
- Số người nhận trong mỗi đợt.
- Số đợt triển khai đồng thời.
- Dung lượng file đính kèm.
- Quy trình phê duyệt.
- Cách xử lý quá hạn.
- Cách xử lý mở lại biểu mẫu.
- Cách thống kê.
- Yêu cầu lưu trữ.
- Yêu cầu ký số.
- Hình thức triển khai hạ tầng.

### Bước 2. Phân loại dữ liệu

Liệt kê các nhóm dữ liệu dự kiến:

- Dữ liệu công khai.
- Dữ liệu nội bộ.
- Dữ liệu cá nhân.
- Dữ liệu cá nhân nhạy cảm.
- Tài liệu nghiệp vụ.
- Tài liệu hạn chế truy cập.
- Dữ liệu có thể thuộc danh mục bí mật nhà nước.

Kết quả cần đạt:

- Xác định loại dữ liệu nào được phép đưa lên hệ thống.
- Xác định dữ liệu nào cần mã hóa.
- Xác định nhóm người được phép truy cập.
- Xác định thời hạn lưu trữ.
- Xác định chính sách xuất file.

### Bước 3. Chốt phạm vi phiên bản đầu tiên

Phiên bản MVP nên bao gồm:

- Đăng nhập.
- Quản lý người dùng và đơn vị.
- Phân quyền cơ bản.
- Tạo mẫu biểu động.
- Quản lý phiên bản mẫu.
- Tạo đợt thu thập.
- Chọn người nhận.
- Thiết lập thời gian.
- Gửi thông báo và email.
- Người dùng nhập dữ liệu.
- Lưu nháp.
- Gửi báo cáo.
- Chỉnh sửa trước hạn.
- Khóa sau hạn.
- Nhắc hạn.
- Lịch sử chỉnh sửa.
- Xuất Excel.
- Dashboard cơ bản.
- Nhật ký hệ thống.

Chưa đưa vào MVP:

- Công thức Excel phức tạp.
- Macro.
- Nhiều sheet tự do.
- Ký số.
- Phê duyệt nhiều cấp.
- Đồng bộ hệ thống quản lý văn bản.
- Làm việc ngoại tuyến.
- Dashboard kéo thả.
- Phân tích dữ liệu nâng cao.

### Đầu ra giai đoạn 1

- Tài liệu yêu cầu nghiệp vụ.
- Danh sách vai trò.
- Danh sách use case.
- Ma trận phân quyền.
- Danh mục dữ liệu.
- Danh sách chức năng MVP.
- Danh sách chức năng giai đoạn sau.

### Tiêu chí nghiệm thu

- Tất cả nhóm người dùng đã được xác định.
- Các luồng nghiệp vụ chính đã được mô tả.
- Đã chốt rõ phạm vi MVP.
- Đã xác định dữ liệu không được phép đưa lên hệ thống.
- Đã thống nhất quy trình quá hạn và mở lại.

---

## Giai đoạn 2. Phân tích nghiệp vụ chi tiết

### Bước 1. Xây dựng use case

Các use case chính:

1. Đăng nhập.
2. Quản lý người dùng.
3. Quản lý đơn vị.
4. Tạo mẫu biểu.
5. Sao chép mẫu biểu.
6. Tạo phiên bản mới.
7. Phát hành phiên bản mẫu.
8. Tạo đợt thu thập.
9. Chọn người nhận.
10. Lên lịch phát hành.
11. Gửi biểu mẫu.
12. Nhập dữ liệu.
13. Lưu bản nháp.
14. Gửi báo cáo.
15. Sửa báo cáo trước hạn.
16. Khóa báo cáo sau hạn.
17. Mở lại báo cáo.
18. Phê duyệt.
19. Yêu cầu bổ sung.
20. Gửi email nhắc hạn.
21. Theo dõi tiến độ.
22. Xem lịch sử chỉnh sửa.
23. Xuất Excel.
24. Xem thống kê.
25. Xem nhật ký hệ thống.

### Bước 2. Chốt quy tắc trạng thái

Ví dụ luồng trạng thái:

`Chưa mở → Đã xem → Bản nháp → Đã gửi → Chờ phê duyệt → Đã phê duyệt`

Các nhánh khác:

- `Chờ phê duyệt → Yêu cầu bổ sung → Đã cập nhật`
- `Chưa hoàn thành → Quá hạn → Đã khóa`
- `Đã khóa → Được mở lại → Đã cập nhật`
- `Chờ phê duyệt → Bị từ chối`

### Bước 3. Chốt quy tắc thời hạn

Hệ thống cần xử lý:

- Chưa đến thời gian bắt đầu: không cho nhập.
- Đang trong thời gian thực hiện: cho nhập và sửa.
- Đã gửi nhưng chưa đến hạn: vẫn cho sửa nếu cấu hình cho phép.
- Đã hết hạn: tự động khóa.
- Được quản trị viên mở lại: chỉ mở cho người hoặc đơn vị được chọn.
- Hết thời hạn mở lại: tự động khóa lại.

### Bước 4. Chốt quy tắc thông báo

Mỗi đợt cho phép thiết lập:

- Thông báo khi phát hành.
- Nhắc trước hạn theo số ngày hoặc giờ.
- Nhắc đúng ngày hết hạn.
- Cảnh báo sau hạn.
- Gửi đến người chưa hoàn thành.
- Gửi đến người còn thiếu dữ liệu.
- Gửi đến quản lý đơn vị.
- Gửi đến quản trị nghiệp vụ.

### Đầu ra giai đoạn 2

- Sơ đồ use case.
- Sơ đồ luồng trạng thái.
- Sơ đồ quy trình nghiệp vụ.
- Danh sách quy tắc hệ thống.
- Danh sách thông báo.
- Danh sách lỗi và trường hợp ngoại lệ.

### Tiêu chí nghiệm thu

- Mỗi use case có tác nhân, điều kiện đầu vào, luồng chính và ngoại lệ.
- Quy tắc khóa và mở lại rõ ràng.
- Quy tắc gửi email không bị trùng.
- Trạng thái phiếu không mâu thuẫn.

---

## Giai đoạn 3. Thiết kế trải nghiệm và giao diện

### Bước 1. Thiết kế sơ đồ màn hình

#### Nhóm màn hình quản trị

- Đăng nhập.
- Dashboard tổng quan.
- Danh sách mẫu biểu.
- Tạo mẫu biểu.
- Thiết kế trường dữ liệu.
- Xem trước biểu mẫu.
- Quản lý phiên bản.
- Danh sách đợt thu thập.
- Tạo đợt mới.
- Chọn người nhận.
- Cấu hình lịch nhắc.
- Theo dõi tiến độ.
- Chi tiết phiếu.
- Lịch sử chỉnh sửa.
- Dashboard thống kê.
- Xuất dữ liệu.
- Quản lý người dùng.
- Quản lý đơn vị.
- Quản lý vai trò.
- Nhật ký hệ thống.
- Cấu hình email.

#### Nhóm màn hình người dùng

- Danh sách nhiệm vụ.
- Biểu mẫu đang thực hiện.
- Biểu mẫu đã hoàn thành.
- Biểu mẫu quá hạn.
- Màn hình nhập liệu.
- Lịch sử gửi.
- Thông báo.
- Hồ sơ cá nhân.

### Bước 2. Thiết kế trình tạo biểu mẫu

Trình tạo biểu mẫu cần hỗ trợ:

- Thêm trường.
- Sắp xếp trường.
- Chia nhóm.
- Cấu hình bắt buộc.
- Cấu hình độ dài.
- Cấu hình giá trị nhỏ nhất, lớn nhất.
- Cấu hình danh sách lựa chọn.
- Cấu hình điều kiện hiển thị.
- Cấu hình trường dùng để thống kê.
- Xem trước trên máy tính.
- Xem trước trên điện thoại.

### Bước 3. Thiết kế giao diện nhập liệu

Giao diện cần:

- Gần giống bảng dữ liệu.
- Hỗ trợ phím Tab.
- Hỗ trợ sao chép và dán.
- Hiển thị lỗi tại ô.
- Hiển thị trường bắt buộc.
- Lưu nháp.
- Tự động lưu có kiểm soát.
- Hiển thị thời gian lưu gần nhất.
- Cảnh báo trước khi rời trang.
- Hiển thị hạn hoàn thành.
- Hiển thị trạng thái hiện tại.

### Đầu ra giai đoạn 3

- Sitemap.
- Wireframe.
- Prototype.
- Bộ quy chuẩn giao diện.
- Danh sách component.
- Luồng thao tác người dùng.

### Tiêu chí nghiệm thu

- Người dùng mới có thể nhập và gửi biểu mẫu mà không cần hướng dẫn dài.
- Quản trị viên có thể tạo mẫu mà không cần lập trình.
- Giao diện hoạt động tốt trên màn hình phổ biến.
- Lỗi nhập liệu được hiển thị rõ.

---

## Giai đoạn 4. Thiết kế kiến trúc kỹ thuật

### Bước 1. Chọn công nghệ

Phương án đề xuất:

#### Frontend

- Next.js hoặc React.
- TypeScript.
- React Hook Form.
- Zod hoặc Yup để kiểm tra dữ liệu.
- AG Grid, Handsontable hoặc component bảng tương đương.
- Thư viện biểu đồ như ECharts hoặc Recharts.

#### Backend

Ưu tiên một trong hai:

- Java Spring Boot.
- ASP.NET Core.

Đối với hệ thống nghiệp vụ trong cơ quan nhà nước, Java Spring Boot hoặc ASP.NET Core đều phù hợp vì:

- Quản lý phân quyền tốt.
- Có hệ sinh thái kiểm thử.
- Phù hợp triển khai dài hạn.
- Dễ tích hợp hệ thống nội bộ.

#### Cơ sở dữ liệu

- PostgreSQL.
- Redis cho cache, session và khóa tạm.
- MinIO hoặc kho lưu trữ tương thích S3.
- RabbitMQ cho tác vụ gửi email và kết xuất báo cáo.

#### Xuất Excel

- Java: Apache POI.
- .NET: ClosedXML hoặc Open XML SDK.

### Bước 2. Thiết kế các module

- Identity and Access Management.
- Organization Management.
- Form Template Management.
- Form Version Management.
- Campaign Management.
- Submission Management.
- Approval Management.
- Notification Management.
- Email Management.
- Reporting Management.
- Dashboard Management.
- Audit Log Management.
- File Management.
- Scheduler Management.

### Bước 3. Thiết kế luồng xử lý bất đồng bộ

Các tác vụ nên đưa vào hàng đợi:

- Gửi email hàng loạt.
- Gửi nhắc hạn.
- Tạo file Excel lớn.
- Tạo báo cáo thống kê.
- Quét file đính kèm.
- Đồng bộ dữ liệu.
- Dọn file hết hạn.

### Bước 4. Thiết kế môi trường triển khai

Tối thiểu cần:

- Development.
- Testing.
- Staging.
- Production.

Không sử dụng chung cơ sở dữ liệu giữa các môi trường.

### Đầu ra giai đoạn 4

- Sơ đồ kiến trúc.
- Sơ đồ module.
- Sơ đồ triển khai.
- Quy ước API.
- Quy ước mã nguồn.
- Danh sách công nghệ.
- Kế hoạch logging và monitoring.

### Tiêu chí nghiệm thu

- Kiến trúc hỗ trợ mở rộng.
- Các module có trách nhiệm rõ ràng.
- Tác vụ nặng không chặn yêu cầu người dùng.
- Môi trường sản xuất tách biệt.

---

## Giai đoạn 5. Thiết kế cơ sở dữ liệu

### Bước 1. Thiết kế bảng người dùng và phân quyền

Các bảng chính:

- `users`
- `organizations`
- `departments`
- `roles`
- `permissions`
- `user_roles`
- `role_permissions`
- `user_organizations`

### Bước 2. Thiết kế bảng mẫu biểu

- `form_templates`
- `form_template_versions`
- `form_sections`
- `form_fields`
- `field_options`
- `field_validation_rules`
- `field_visibility_rules`
- `field_statistic_configs`

### Bước 3. Thiết kế bảng đợt thu thập

- `campaigns`
- `campaign_recipients`
- `campaign_reminder_rules`
- `campaign_approvers`
- `campaign_status_logs`

### Bước 4. Thiết kế bảng dữ liệu người dùng

- `submissions`
- `submission_versions`
- `submission_values`
- `submission_attachments`
- `submission_status_logs`
- `submission_change_logs`

### Bước 5. Thiết kế bảng thông báo

- `notifications`
- `notification_recipients`
- `email_templates`
- `email_jobs`
- `email_logs`

### Bước 6. Thiết kế bảng hệ thống

- `audit_logs`
- `export_jobs`
- `export_logs`
- `system_settings`
- `scheduled_jobs`
- `file_storage_records`

### Bước 7. Chọn cách lưu dữ liệu động

Phương án khuyến nghị:

- Metadata biểu mẫu lưu trong các bảng chuẩn hóa.
- Dữ liệu phiếu có thể lưu JSONB.
- Các trường thống kê quan trọng được lập chỉ mục.
- Trạng thái, người dùng, đơn vị và thời gian lưu trong cột riêng.
- Lịch sử thay đổi lưu độc lập, không ghi đè.

### Đầu ra giai đoạn 5

- ERD.
- Từ điển dữ liệu.
- Quy tắc đánh index.
- Quy tắc lưu phiên bản.
- Quy tắc xóa mềm.
- Quy tắc lưu lịch sử.

### Tiêu chí nghiệm thu

- Có thể truy xuất dữ liệu theo mẫu, đợt, đơn vị và người dùng.
- Không mất dữ liệu cũ khi mẫu thay đổi.
- Có thể xem lại mọi phiên bản.
- Dashboard không phải quét toàn bộ dữ liệu mỗi lần.

---

## Giai đoạn 6. Xây dựng nền tảng và xác thực

### Bước 1. Khởi tạo dự án

- Tạo repository.
- Tạo quy tắc branch.
- Cấu hình CI/CD.
- Cấu hình biến môi trường.
- Tạo coding convention.
- Tạo cấu trúc backend.
- Tạo cấu trúc frontend.
- Tạo migration database.

### Bước 2. Xây dựng đăng nhập

- Đăng nhập bằng tài khoản nội bộ.
- Quên mật khẩu.
- Đổi mật khẩu.
- Khóa tài khoản.
- Giới hạn đăng nhập sai.
- Hết hạn phiên.
- Đăng xuất toàn bộ thiết bị.
- Xác thực đa yếu tố cho quản trị viên.

### Bước 3. Xây dựng phân quyền

Áp dụng:

- Role-Based Access Control.
- Kiểm soát theo đơn vị.
- Kiểm soát theo phạm vi dữ liệu.
- Kiểm soát theo mẫu biểu.
- Kiểm soát theo đợt thu thập.

### Đầu ra giai đoạn 6

- Bộ khung hệ thống.
- Đăng nhập hoàn chỉnh.
- Quản lý phiên.
- Phân quyền cơ bản.
- CI/CD.
- Migration database.

### Tiêu chí nghiệm thu

- Người dùng không thể truy cập chức năng ngoài quyền.
- Người dùng không thể truy cập dữ liệu đơn vị khác.
- Quản trị viên bắt buộc sử dụng xác thực tăng cường nếu được cấu hình.

---

## Giai đoạn 7. Xây dựng module người dùng và đơn vị

### Bước 1. Quản lý đơn vị

- Tạo đơn vị.
- Tạo phòng ban.
- Cấu hình đơn vị cha, con.
- Kích hoạt hoặc ngừng hoạt động.
- Gán cán bộ đầu mối.
- Import danh sách đơn vị.

### Bước 2. Quản lý người dùng

- Tạo tài khoản.
- Import từ Excel.
- Gán đơn vị.
- Gán vai trò.
- Khóa tài khoản.
- Đặt lại mật khẩu.
- Cập nhật email.
- Theo dõi trạng thái tài khoản.

### Bước 3. Nhóm người dùng

- Tạo nhóm.
- Thêm người dùng.
- Chọn nhóm khi phát hành biểu mẫu.
- Lưu nhóm người nhận thường xuyên.

### Tiêu chí nghiệm thu

- Import dữ liệu có kiểm tra trùng.
- Email không hợp lệ được báo rõ.
- Người dùng chỉ thuộc phạm vi được phân quyền.

---

## Giai đoạn 8. Xây dựng module mẫu biểu động

### Bước 1. Xây dựng các loại trường

MVP nên hỗ trợ:

- Văn bản ngắn.
- Văn bản dài.
- Số nguyên.
- Số thập phân.
- Tiền tệ.
- Phần trăm.
- Ngày.
- Ngày giờ.
- Chọn một.
- Chọn nhiều.
- Có hoặc không.
- File đính kèm.
- Trường tự động.
- Bảng con nhiều dòng.

### Bước 2. Xây dựng cấu hình trường

- Tên trường.
- Mã trường.
- Kiểu dữ liệu.
- Bắt buộc.
- Mô tả.
- Giá trị mặc định.
- Độ dài.
- Giá trị nhỏ nhất.
- Giá trị lớn nhất.
- Biểu thức kiểm tra.
- Danh sách lựa chọn.
- Trường dùng để thống kê.
- Trường chứa dữ liệu nhạy cảm.

### Bước 3. Xây dựng phiên bản mẫu

Quy tắc:

- Mẫu nháp được sửa.
- Mẫu đã phát hành không được sửa trực tiếp.
- Muốn thay đổi phải tạo phiên bản mới.
- Đợt cũ luôn gắn với phiên bản cũ.
- Có thể sao chép mẫu.

### Bước 4. Xem trước và kiểm thử mẫu

- Xem trước trên máy tính.
- Xem trước trên điện thoại.
- Nhập thử dữ liệu.
- Kiểm tra lỗi.
- Kiểm tra điều kiện hiển thị.
- Kiểm tra thống kê.

### Tiêu chí nghiệm thu

- Quản trị viên tạo được mẫu không cần viết mã.
- Mẫu đã phát hành không bị thay đổi.
- Mỗi trường có mã duy nhất trong một phiên bản.
- Dữ liệu cũ luôn đọc được.

---

## Giai đoạn 9. Xây dựng module đợt thu thập

### Bước 1. Tạo đợt

Thông tin:

- Tên đợt.
- Mẫu.
- Phiên bản.
- Đơn vị phụ trách.
- Thời gian bắt đầu.
- Hạn cuối.
- Người nhận.
- Người phê duyệt.
- Nội dung thông báo.
- Quy tắc chỉnh sửa.
- Quy tắc mở lại.

### Bước 2. Chọn người nhận

Hỗ trợ:

- Chọn từng người.
- Chọn theo đơn vị.
- Chọn theo vai trò.
- Chọn theo nhóm.
- Import từ Excel.
- Loại trừ người dùng.
- Kiểm tra tài khoản và email.

### Bước 3. Phát hành

Khi phát hành:

1. Tạo phiếu cho từng người.
2. Tạo thông báo trong hệ thống.
3. Tạo tác vụ gửi email.
4. Ghi audit log.
5. Khởi tạo lịch nhắc.
6. Hiển thị nhiệm vụ cho người dùng.

### Bước 4. Đặt lịch

- Phát hành ngay.
- Phát hành theo thời gian.
- Hủy lịch trước khi chạy.
- Ghi lịch sử thay đổi lịch.

### Tiêu chí nghiệm thu

- Không tạo trùng phiếu cho cùng một người.
- Phát hành hàng loạt không làm treo hệ thống.
- Email lỗi không làm hủy toàn bộ đợt.
- Có thể xem trạng thái phát hành.

---

## Giai đoạn 10. Xây dựng module nhập liệu

### Bước 1. Hiển thị nhiệm vụ

Phân nhóm:

- Cần thực hiện.
- Đang nhập.
- Sắp hết hạn.
- Đã hoàn thành.
- Quá hạn.
- Yêu cầu bổ sung.

### Bước 2. Lưu bản nháp

- Lưu thủ công.
- Tự động lưu.
- Hiển thị thời gian lưu.
- Không tính là hoàn thành.
- Cho phép tiếp tục sau.

### Bước 3. Gửi báo cáo

Trước khi gửi:

- Kiểm tra trường bắt buộc.
- Kiểm tra kiểu dữ liệu.
- Kiểm tra file.
- Kiểm tra bảng con.
- Kiểm tra điều kiện nghiệp vụ.

Sau khi gửi:

- Tạo phiên bản mới.
- Ghi thời gian.
- Ghi người gửi.
- Ghi trạng thái.
- Gửi thông báo nếu cần.

### Bước 4. Chỉnh sửa trước hạn

- Cho phép sửa nếu còn hạn.
- Tạo phiên bản mới khi gửi lại.
- Không xóa phiên bản cũ.
- Ghi thay đổi theo trường.

### Bước 5. Khóa sau hạn

- Scheduler kiểm tra hạn.
- Chuyển trạng thái.
- Không cho lưu.
- Hiển thị lý do khóa.
- Cho phép quản trị viên mở lại.

### Tiêu chí nghiệm thu

- Không mất dữ liệu khi mất kết nối ngắn.
- Không gửi được khi thiếu trường bắt buộc.
- Lịch sử phiên bản đầy đủ.
- Khóa đúng thời điểm.

---

## Giai đoạn 11. Xây dựng lịch sử và kiểm toán

### Bước 1. Nhật ký chỉnh sửa

Lưu:

- Người sửa.
- Thời gian.
- Trường thay đổi.
- Giá trị cũ.
- Giá trị mới.
- Phiên bản.
- IP.
- Thiết bị.
- Lý do thay đổi.

### Bước 2. Nhật ký quản trị

Lưu:

- Tạo hoặc sửa mẫu.
- Phát hành.
- Thay đổi hạn.
- Mở lại phiếu.
- Sửa quyền.
- Xuất dữ liệu.
- Tải file.
- Xóa mềm.
- Thay đổi cấu hình.

### Bước 3. Bảo vệ audit log

- Không cho sửa trên giao diện.
- Không cho xóa tùy ý.
- Phân quyền xem.
- Lưu trữ dài hạn.
- Có cơ chế kiểm tra tính toàn vẹn.

### Tiêu chí nghiệm thu

- Có thể truy vết đầy đủ một thay đổi.
- Có thể xác định ai đã xuất dữ liệu.
- Không có thao tác quản trị quan trọng nào thiếu log.

---

## Giai đoạn 12. Xây dựng thông báo và email

### Bước 1. Mẫu email

Các mẫu:

- Thông báo phát hành.
- Nhắc trước hạn.
- Cảnh báo thiếu dữ liệu.
- Cảnh báo quá hạn.
- Yêu cầu bổ sung.
- Xác nhận đã gửi.
- Xác nhận đã phê duyệt.
- Thông báo mở lại.

### Bước 2. Hàng đợi email

- Tạo job.
- Gửi theo lô.
- Giới hạn tốc độ.
- Gửi lại khi lỗi.
- Ghi trạng thái.
- Không gửi trùng.

### Bước 3. Thông báo trong hệ thống

- Chưa đọc.
- Đã đọc.
- Gắn đường dẫn đến nhiệm vụ.
- Phân loại mức độ.
- Lưu lịch sử.

### Bước 4. Scheduler nhắc hạn

- Chạy định kỳ.
- Chỉ chọn người chưa hoàn thành.
- Không nhắc người đã nộp.
- Kiểm tra múi giờ.
- Ghi log.
- Chống gửi trùng.

### Tiêu chí nghiệm thu

- Gửi đúng đối tượng.
- Không gửi dữ liệu nhạy cảm trong email.
- Có thể kiểm tra email thành công hoặc thất bại.
- Scheduler không gửi lặp.

---

## Giai đoạn 13. Xây dựng phê duyệt

MVP có thể triển khai một cấp.

### Bước 1. Gán người phê duyệt

- Theo đợt.
- Theo đơn vị.
- Theo mẫu.
- Theo vai trò.

### Bước 2. Xử lý phiếu

Người phê duyệt có thể:

- Xem dữ liệu.
- Xem lịch sử.
- Phê duyệt.
- Từ chối.
- Yêu cầu bổ sung.
- Ghi ý kiến.

### Bước 3. Xử lý sau phê duyệt

- Phiếu được khóa.
- Nếu yêu cầu bổ sung, người dùng được sửa.
- Mọi thao tác có log.
- Có thể xuất danh sách đã duyệt.

### Tiêu chí nghiệm thu

- Người phê duyệt chỉ xem phạm vi được giao.
- Không phê duyệt phiếu đang thiếu dữ liệu.
- Mọi quyết định có thời gian và người thực hiện.

---

## Giai đoạn 14. Xây dựng tổng hợp Excel

### Bước 1. Xác định cấu trúc file xuất

File nên gồm:

#### Sheet Thông tin đợt

- Tên đợt.
- Tên mẫu.
- Phiên bản.
- Thời gian bắt đầu.
- Hạn cuối.
- Thời gian xuất.
- Người xuất.

#### Sheet Dữ liệu tổng hợp

- STT.
- Người báo cáo.
- Đơn vị.
- Các trường dữ liệu.
- Trạng thái.
- Thời gian gửi lần đầu.
- Thời gian cập nhật cuối.
- Đánh dấu quá hạn.

#### Sheet Chưa hoàn thành

- Người dùng.
- Đơn vị.
- Email.
- Trạng thái.
- Trường còn thiếu.

#### Sheet Thống kê

- Tổng số phiếu.
- Đã hoàn thành.
- Chưa hoàn thành.
- Quá hạn.
- Các chỉ số được cấu hình.

### Bước 2. Các lựa chọn xuất

- Toàn bộ.
- Đã nộp.
- Chưa nộp.
- Theo đơn vị.
- Theo trạng thái.
- Theo khoảng thời gian.
- Phiên bản cuối.
- Tất cả phiên bản.

### Bước 3. Bảo vệ file xuất

- Tạo file theo job.
- File có thời hạn tải.
- Kiểm soát quyền.
- Ghi người xuất.
- Ghi thời gian xuất.
- Ghi mã truy vết.
- Có thể đặt mật khẩu nếu nghiệp vụ yêu cầu.

### Tiêu chí nghiệm thu

- File mở được bằng phần mềm văn phòng phổ biến.
- Dữ liệu không sai cột.
- Không mất số 0 đầu.
- Không tự làm tròn số.
- Ngày tháng đúng định dạng.
- File lớn không làm treo hệ thống.

---

## Giai đoạn 15. Xây dựng dashboard thống kê

### Bước 1. Thống kê tiến độ

- Tổng số người nhận.
- Chưa mở.
- Đang nhập.
- Đã nộp.
- Đã duyệt.
- Quá hạn.
- Thiếu dữ liệu.

### Bước 2. Thống kê theo trường

#### Trường số

- Tổng.
- Trung bình.
- Nhỏ nhất.
- Lớn nhất.
- Tỷ lệ.
- So sánh đơn vị.

#### Trường lựa chọn

- Số lượng.
- Tỷ lệ.
- Phân nhóm.

#### Trường ngày

- Theo ngày.
- Theo tháng.
- Theo quý.
- Theo năm.

#### Trường văn bản

- Danh sách.
- Tìm kiếm.
- Lọc từ khóa.

### Bước 3. Bộ lọc

- Mẫu biểu.
- Đợt.
- Đơn vị.
- Người dùng.
- Trạng thái.
- Khoảng thời gian.
- Phiên bản.

### Bước 4. Tối ưu hiệu năng

- Tạo bảng tổng hợp.
- Cache kết quả.
- Lập chỉ mục.
- Tính toán nền.
- Không truy vấn toàn bộ JSON mỗi lần.

### Tiêu chí nghiệm thu

- Số liệu dashboard khớp file Excel.
- Bộ lọc hoạt động chính xác.
- Người dùng chỉ thấy số liệu trong phạm vi.

---

## Giai đoạn 16. Bảo mật và an toàn thông tin

### Bước 1. Xác thực và phân quyền

- Mật khẩu mạnh.
- Xác thực đa yếu tố.
- Session timeout.
- Khóa đăng nhập sai.
- Kiểm tra quyền ở backend.
- Không chỉ ẩn nút ở frontend.

### Bước 2. Bảo vệ dữ liệu

- HTTPS/TLS.
- Mã hóa dữ liệu nhạy cảm.
- Mã hóa backup.
- Không ghi dữ liệu nhạy cảm vào log.
- Ẩn dữ liệu theo quyền.
- Quản lý khóa mã hóa.

### Bước 3. Bảo vệ file

- Giới hạn loại file.
- Giới hạn kích thước.
- Quét mã độc.
- Đổi tên file lưu trữ.
- Không cho chạy file.
- Link tải có thời hạn.

### Bước 4. Bảo vệ API

- Rate limit.
- Chống CSRF.
- Chống XSS.
- Chống SQL Injection.
- Kiểm tra payload.
- Chống IDOR.
- Phân quyền từng API.
- CORS chặt chẽ.

### Bước 5. Nhật ký và cảnh báo

- Đăng nhập bất thường.
- Xuất dữ liệu số lượng lớn.
- Thay đổi quyền.
- Tải file hàng loạt.
- Đăng nhập từ vị trí bất thường.
- Lỗi hệ thống.

### Bước 6. Yêu cầu môi trường nhà nước

- Phân loại dữ liệu.
- Xác định cấp độ hệ thống.
- Xây dựng hồ sơ an toàn thông tin.
- Xây dựng quy trình vận hành.
- Xây dựng quy trình sao lưu.
- Xây dựng quy trình ứng phó sự cố.
- Rà soát quy định về dữ liệu cá nhân.
- Rà soát dữ liệu thuộc danh mục hạn chế hoặc bí mật nhà nước.
- Chỉ triển khai chính thức sau khi được đơn vị có thẩm quyền phê duyệt.

### Tiêu chí nghiệm thu

- Không có lỗ hổng nghiêm trọng.
- Phân quyền được kiểm thử.
- Backup có thể phục hồi.
- Audit log đầy đủ.
- Có tài liệu ứng phó sự cố.

---

## Giai đoạn 17. Kiểm thử

### Bước 1. Unit Test

Kiểm thử:

- Validation.
- Tính trạng thái.
- Tính hạn.
- Quy tắc nhắc.
- Phân quyền.
- Chuyển đổi dữ liệu.

### Bước 2. Integration Test

Kiểm thử:

- Database.
- Email.
- File storage.
- Scheduler.
- Queue.
- Export Excel.

### Bước 3. End-to-End Test

Kịch bản:

1. Admin tạo mẫu.
2. Admin phát hành.
3. Người dùng nhận email.
4. Người dùng nhập.
5. Người dùng lưu nháp.
6. Người dùng gửi.
7. Người dùng chỉnh sửa.
8. Hệ thống khóa.
9. Admin mở lại.
10. Người dùng gửi lại.
11. Người duyệt phê duyệt.
12. Admin xuất Excel.
13. Dashboard cập nhật.

### Bước 4. Kiểm thử hiệu năng

Kiểm thử:

- Phát hành cho nhiều người.
- Gửi email hàng loạt.
- Nhiều người nhập đồng thời.
- Xuất file lớn.
- Dashboard nhiều dữ liệu.
- File đính kèm lớn.

### Bước 5. Kiểm thử bảo mật

- Phân quyền.
- IDOR.
- XSS.
- CSRF.
- Injection.
- Session.
- Upload file.
- Rate limit.
- Audit log.

### Bước 6. Kiểm thử nghiệp vụ

Đơn vị sử dụng thực hiện UAT với dữ liệu mẫu.

### Tiêu chí nghiệm thu

- Không còn lỗi nghiêm trọng.
- Luồng chính chạy hoàn chỉnh.
- File Excel khớp dữ liệu.
- Không truy cập chéo đơn vị.
- Hệ thống chịu được tải mục tiêu.

---

## Giai đoạn 18. Triển khai thử nghiệm

### Bước 1. Chọn phạm vi pilot

Nên chọn:

- Một đơn vị.
- Một hoặc hai mẫu biểu.
- Số lượng người dùng vừa phải.
- Thời gian thử nghiệm ngắn.
- Dữ liệu không quá nhạy cảm.

### Bước 2. Đào tạo

Đào tạo riêng:

- Quản trị hệ thống.
- Quản trị nghiệp vụ.
- Người dùng.
- Người phê duyệt.

### Bước 3. Theo dõi

Theo dõi:

- Tỷ lệ mở biểu mẫu.
- Tỷ lệ hoàn thành.
- Lỗi nhập liệu.
- Lỗi email.
- Lỗi xuất file.
- Phản hồi người dùng.
- Thời gian xử lý.

### Bước 4. Cải tiến

- Điều chỉnh giao diện.
- Điều chỉnh email.
- Điều chỉnh quy tắc nhắc.
- Bổ sung validation.
- Tối ưu dashboard.
- Tối ưu hiệu năng.

### Tiêu chí nghiệm thu

- Pilot hoàn thành ít nhất một chu kỳ.
- Có phản hồi từ cả admin và người dùng.
- Dữ liệu tổng hợp chính xác.
- Không có sự cố an toàn thông tin.

---

## Giai đoạn 19. Triển khai chính thức

### Bước 1. Chuẩn bị production

- Cấp tên miền.
- Cấu hình SSL.
- Cấu hình firewall.
- Cấu hình database.
- Cấu hình backup.
- Cấu hình monitoring.
- Cấu hình email.
- Cấu hình storage.
- Cấu hình log.
- Cấu hình cảnh báo.

### Bước 2. Chuyển dữ liệu

- Người dùng.
- Đơn vị.
- Vai trò.
- Danh mục.
- Mẫu biểu.
- Dữ liệu thử nghiệm cần giữ lại.

### Bước 3. Go-live

- Khóa phiên bản.
- Chạy migration.
- Kiểm tra smoke test.
- Mở hệ thống.
- Theo dõi log.
- Có nhân sự trực hỗ trợ.

### Bước 4. Kế hoạch quay lui

Cần có:

- Backup trước triển khai.
- Phiên bản ứng dụng trước.
- Script rollback.
- Quy trình khôi phục database.
- Danh sách người chịu trách nhiệm.

### Tiêu chí nghiệm thu

- Hệ thống hoạt động ổn định.
- Email gửi thành công.
- Backup chạy.
- Monitoring hoạt động.
- Có tài liệu vận hành.

---

# 5. Lộ trình thời gian đề xuất

## Phương án MVP trong 16 tuần

| Giai đoạn | Thời lượng |
|---|---:|
| Khảo sát và chốt yêu cầu | 1–2 tuần |
| Phân tích nghiệp vụ | 1 tuần |
| Thiết kế UX/UI | 2 tuần |
| Thiết kế kiến trúc và cơ sở dữ liệu | 1 tuần |
| Nền tảng, xác thực và phân quyền | 2 tuần |
| Người dùng, đơn vị và mẫu biểu | 2 tuần |
| Đợt thu thập và nhập liệu | 2 tuần |
| Email, scheduler và lịch sử | 1 tuần |
| Excel và dashboard | 1–2 tuần |
| Kiểm thử, bảo mật và UAT | 2 tuần |
| Pilot và triển khai | 1 tuần |

Thời gian thực tế phụ thuộc vào:

- Số lượng thành viên.
- Mức độ phức tạp của mẫu biểu.
- Luồng phê duyệt.
- Yêu cầu hạ tầng.
- Mức độ kiểm thử an toàn thông tin.

---

# 6. Phân chia nhân sự đề xuất

## Nhóm tối thiểu

- 01 Product Owner hoặc cán bộ nghiệp vụ.
- 01 Business Analyst.
- 01 UI/UX Designer.
- 01 Backend Developer.
- 01 Frontend Developer.
- 01 Tester.
- 01 DevOps hoặc cán bộ hạ tầng.
- 01 cán bộ an toàn thông tin tham gia theo giai đoạn.

## Nhóm phù hợp hơn

- 01 Product Owner.
- 01 Business Analyst.
- 01 UI/UX Designer.
- 02 Backend Developers.
- 02 Frontend Developers.
- 01 QA Tester.
- 01 DevOps.
- 01 chuyên trách an toàn thông tin.

---

# 7. Thứ tự ưu tiên phát triển

## Mức P0 – Bắt buộc

- Đăng nhập.
- Người dùng.
- Đơn vị.
- Phân quyền.
- Mẫu biểu.
- Phiên bản mẫu.
- Đợt thu thập.
- Người nhận.
- Nhập liệu.
- Lưu nháp.
- Gửi báo cáo.
- Hạn và khóa.
- Lịch sử.
- Email.
- Xuất Excel.
- Audit log.

## Mức P1 – Quan trọng

- Dashboard.
- Phê duyệt một cấp.
- Mở lại.
- Nhóm người dùng.
- Bảng con.
- File đính kèm.
- Import người dùng.
- Import danh sách nhận.
- Cấu hình email.

## Mức P2 – Sau MVP

- Phê duyệt nhiều cấp.
- Ký số.
- SSO.
- Dashboard tùy chỉnh.
- Tích hợp hệ thống văn bản.
- API mở.
- So sánh nhiều kỳ.
- Công thức nâng cao.
- Làm việc ngoại tuyến.

---

# 8. Tiêu chí hoàn thành MVP

MVP được xem là hoàn thành khi:

1. Quản trị viên tạo được một mẫu biểu động.
2. Mẫu đã phát hành được quản lý phiên bản.
3. Quản trị viên tạo được đợt thu thập.
4. Hệ thống gửi biểu mẫu đến đúng người.
5. Người dùng nhận được email và thông báo.
6. Người dùng nhập và lưu bản nháp.
7. Người dùng gửi báo cáo.
8. Người dùng sửa được trước hạn.
9. Hệ thống khóa sau hạn.
10. Quản trị viên xem được tiến độ.
11. Hệ thống gửi nhắc hạn.
12. Hệ thống gửi cảnh báo quá hạn.
13. Mọi thay đổi được lưu lịch sử.
14. Quản trị viên xuất được file Excel chung.
15. Dashboard hiển thị số liệu đúng.
16. Không có truy cập chéo dữ liệu.
17. Backup và phục hồi đã được kiểm thử.
18. Audit log ghi đầy đủ các hành động quan trọng.

---

# 9. Các rủi ro cần kiểm soát

## Rủi ro 1. Cố gắng mô phỏng toàn bộ Excel

Hệ quả:

- Dự án phức tạp.
- Khó kiểm soát dữ liệu.
- Khó thống kê.
- Khó bảo trì.

Giải pháp:

- Chỉ hỗ trợ các loại trường cần thiết.
- Không hỗ trợ macro trong MVP.
- Không hỗ trợ công thức tùy ý trong giai đoạn đầu.

## Rủi ro 2. Thay đổi mẫu đã phát hành

Hệ quả:

- Dữ liệu cũ sai cấu trúc.
- Báo cáo không đối chiếu được.

Giải pháp:

- Quản lý phiên bản bắt buộc.
- Không sửa trực tiếp phiên bản đã phát hành.

## Rủi ro 3. Gửi email hàng loạt làm treo hệ thống

Giải pháp:

- Sử dụng hàng đợi.
- Gửi theo lô.
- Retry.
- Giới hạn tốc độ.

## Rủi ro 4. Dashboard chậm

Giải pháp:

- Cấu hình trường thống kê.
- Index.
- Cache.
- Bảng tổng hợp.
- Job tính toán nền.

## Rủi ro 5. Rò rỉ dữ liệu

Giải pháp:

- Phân quyền backend.
- Mã hóa.
- Audit log.
- Link tải có hạn.
- Kiểm soát xuất dữ liệu.
- Kiểm thử bảo mật.

## Rủi ro 6. Người dùng nhập thiếu

Giải pháp:

- Validation tại frontend và backend.
- Danh sách trường thiếu.
- Nhắc hạn.
- Cảnh báo trước khi gửi.

## Rủi ro 7. Dữ liệu Excel bị sai định dạng

Giải pháp:

- Quy định kiểu cột.
- Không tự làm tròn.
- Giữ số 0 đầu.
- Kiểm thử với nhiều phần mềm văn phòng.

---

# 10. Danh sách công việc bắt đầu ngay

## Tuần đầu tiên

- [ ] Chỉ định Product Owner.
- [ ] Thành lập nhóm dự án.
- [ ] Thu thập 5–10 mẫu Excel thực tế.
- [ ] Phân loại các kiểu trường.
- [ ] Xác định số lượng người dùng.
- [ ] Xác định số đợt báo cáo.
- [ ] Xác định quy trình phê duyệt.
- [ ] Xác định dữ liệu nhạy cảm.
- [ ] Chốt phạm vi MVP.
- [ ] Chọn công nghệ.
- [ ] Tạo repository.
- [ ] Tạo backlog ban đầu.

## Tuần thứ hai

- [ ] Vẽ use case.
- [ ] Vẽ luồng trạng thái.
- [ ] Thiết kế ERD.
- [ ] Thiết kế sitemap.
- [ ] Tạo wireframe.
- [ ] Chốt ma trận phân quyền.
- [ ] Chốt quy tắc thời hạn.
- [ ] Chốt quy tắc email.
- [ ] Chốt định dạng file Excel xuất.

## Trước khi lập trình nghiệp vụ

- [ ] Hoàn thành prototype.
- [ ] Hoàn thành API convention.
- [ ] Hoàn thành database migration.
- [ ] Hoàn thành môi trường development.
- [ ] Hoàn thành CI/CD.
- [ ] Hoàn thành đăng nhập.
- [ ] Hoàn thành logging.
- [ ] Hoàn thành audit log nền tảng.

---

# 11. Kết luận

Dự án nên được triển khai theo hướng một nền tảng biểu mẫu báo cáo động, không phải một ứng dụng chỉnh sửa file Excel trực tuyến.

Thứ tự thực hiện phù hợp nhất:

1. Khảo sát nghiệp vụ.
2. Phân loại dữ liệu.
3. Chốt MVP.
4. Thiết kế use case.
5. Thiết kế UX/UI.
6. Thiết kế kiến trúc.
7. Thiết kế cơ sở dữ liệu.
8. Xây dựng xác thực và phân quyền.
9. Xây dựng mẫu biểu động.
10. Xây dựng đợt thu thập.
11. Xây dựng nhập liệu và lịch sử.
12. Xây dựng email và scheduler.
13. Xây dựng Excel và dashboard.
14. Kiểm thử.
15. Pilot.
16. Triển khai chính thức.
17. Vận hành và cải tiến.

Ba nội dung phải được ưu tiên cao nhất:

- Quản lý phiên bản mẫu và dữ liệu.
- Phân quyền và nhật ký kiểm toán.
- Bảo vệ dữ liệu phù hợp với môi trường cơ quan nhà nước.
