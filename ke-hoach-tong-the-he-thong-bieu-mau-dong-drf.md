# KẾ HOẠCH TỔNG THỂ XÂY DỰNG HỆ THỐNG BIỂU MẪU ĐỘNG, THU THẬP VÀ TỔNG HỢP DỮ LIỆU

## 1. Tổng quan dự án

### 1.1. Tên dự án đề xuất

**Hệ thống quản lý biểu mẫu động, thu thập dữ liệu theo kỳ và tổng hợp báo cáo**

### 1.2. Mục tiêu

Xây dựng một hệ thống dùng trong môi trường cơ quan nhà nước, cho phép:

- Quản trị viên tạo nhiều loại biểu mẫu có cấu trúc cột khác nhau.
- Mỗi biểu mẫu có thể chứa từ vài dòng đến hàng nghìn dòng dữ liệu.
- Quản trị viên gửi biểu mẫu đến từng người dùng, nhóm người dùng hoặc đơn vị.
- Người dùng nhập dữ liệu trực tiếp trên hệ thống.
- Người dùng được phép chỉnh sửa nhiều lần trước thời hạn.
- Hệ thống lưu toàn bộ lịch sử thay đổi.
- Hệ thống tự động gửi thông báo và email khi phát hành, gần hết hạn và quá hạn.
- Quản trị viên phê duyệt hoặc yêu cầu bổ sung.
- Hệ thống khóa biểu mẫu sau khi hết hạn hoặc sau khi phê duyệt.
- Hệ thống tổng hợp dữ liệu của từng loại biểu mẫu thành file Excel chung.
- Hệ thống thống kê dữ liệu theo từng trường thông tin.
- Hệ thống hỗ trợ công thức tính toán và liên kết số liệu giữa các biểu mẫu trong cùng một đợt.
- Hệ thống bảo đảm phân quyền, truy vết, sao lưu và an toàn dữ liệu.

### 1.3. Nguyên tắc thiết kế cốt lõi

Hệ thống không được xem mỗi biểu mẫu như một file Excel độc lập để người dùng chỉnh sửa trực tiếp.

Mô hình đúng:

1. Quản trị viên thiết kế cấu trúc biểu mẫu trên hệ thống.
2. Cấu trúc biểu mẫu được lưu dưới dạng metadata.
3. Người dùng nhập dữ liệu trên giao diện dạng bảng.
4. Dữ liệu được lưu bền vững trong PostgreSQL.
5. Excel chỉ được dùng để nhập dữ liệu ban đầu, tải mẫu hoặc kết xuất báo cáo.
6. Mỗi thay đổi đều có thể truy vết.
7. Mỗi biểu mẫu và công thức đều phải có phiên bản.

---

# 2. Phạm vi nghiệp vụ

## 2.1. Nhóm người dùng

### Quản trị hệ thống

- Quản lý tài khoản.
- Quản lý vai trò và quyền.
- Quản lý đơn vị.
- Quản lý cấu hình hệ thống.
- Theo dõi nhật ký kỹ thuật.
- Quản lý sao lưu và phục hồi.

### Quản trị nghiệp vụ

- Tạo biểu mẫu.
- Tạo phiên bản biểu mẫu.
- Cấu hình trường dữ liệu.
- Cấu hình công thức.
- Tạo đợt thu thập.
- Chọn người nhận.
- Thiết lập thời gian.
- Theo dõi tiến độ.
- Xem thống kê.
- Xuất Excel.

### Người phê duyệt

- Xem biểu mẫu đã nộp.
- Phê duyệt.
- Yêu cầu bổ sung.
- Từ chối.
- Xem lịch sử.
- Mở lại biểu mẫu nếu được phân quyền.

### Người kê khai

- Nhận nhiệm vụ.
- Nhập dữ liệu.
- Lưu bản nháp.
- Gửi báo cáo.
- Chỉnh sửa trước hạn.
- Sửa lại khi được yêu cầu bổ sung.
- Xem lịch sử của chính mình.

## 2.2. Các nghiệp vụ chính

- Quản lý người dùng.
- Quản lý đơn vị.
- Quản lý vai trò.
- Thiết kế biểu mẫu động.
- Quản lý phiên bản biểu mẫu.
- Cấu hình công thức.
- Tạo đợt thu thập.
- Phát hành biểu mẫu.
- Nhập dữ liệu.
- Lưu bản nháp.
- Gửi báo cáo.
- Phê duyệt.
- Nhắc hạn.
- Cảnh báo quá hạn.
- Khóa và mở lại.
- Lưu lịch sử.
- Tổng hợp Excel.
- Thống kê dữ liệu.
- Sao lưu và lưu trữ.

---

# 3. Luồng nghiệp vụ tổng thể

```mermaid
flowchart LR
    A[Tạo mẫu biểu] --> B[Tạo phiên bản]
    B --> C[Cấu hình trường và công thức]
    C --> D[Tạo đợt thu thập]
    D --> E[Chọn người nhận]
    E --> F[Phát hành]
    F --> G[Người dùng nhập dữ liệu]
    G --> H[Lưu bản nháp]
    H --> I[Nộp báo cáo]
    I --> J[Phê duyệt hoặc yêu cầu bổ sung]
    J --> K[Tổng hợp dữ liệu]
    K --> L[Dashboard và Excel]
    L --> M[Lưu trữ]
```

---

# 4. Luồng trạng thái phiếu

## 4.1. Trạng thái đề xuất

- `DRAFT`: Bản nháp.
- `SUBMITTED`: Đã nộp.
- `REVISION_REQUIRED`: Yêu cầu bổ sung.
- `APPROVED`: Đã phê duyệt.
- `REJECTED`: Từ chối hoàn toàn.
- `REOPENED`: Được mở lại.
- `EXPIRED`: Quá hạn.
- `LOCKED`: Đã khóa.

## 4.2. Luồng trạng thái

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted : Người dùng nộp
    Submitted --> Approved : Người phê duyệt duyệt
    Submitted --> RevisionRequired : Yêu cầu bổ sung
    RevisionRequired --> Draft : Mở cho người dùng sửa
    Draft --> Submitted : Nộp lại
    Submitted --> Rejected : Từ chối
    Approved --> Reopened : Mở lại có lý do
    Reopened --> Draft
    Draft --> Expired : Quá hạn
    Expired --> Reopened : Admin mở lại
    Approved --> Locked
```

## 4.3. Quy tắc

- Người dùng chỉ được sửa khi phiếu ở trạng thái `DRAFT`, `REVISION_REQUIRED` hoặc `REOPENED`.
- Phiếu ở trạng thái `SUBMITTED` chỉ được xem.
- Phiếu `APPROVED` bị khóa.
- Người có quyền mở lại phải ghi rõ lý do.
- Mọi lần chuyển trạng thái đều phải có audit log.
- `REVISION_REQUIRED` và `REJECTED` phải được tách riêng.

---

# 5. Kiến trúc công nghệ chính thức

## 5.1. Kiến trúc tổng thể

```mermaid
flowchart TB
    FE[React hoặc Next.js] --> API[Django REST Framework]
    API --> PG[(PostgreSQL)]
    API --> REDIS[(Redis)]
    API --> MQ[RabbitMQ]
    MQ --> CELERY[Celery Workers]
    CELERY --> PG
    CELERY --> STORAGE[MinIO hoặc Object Storage]
    API --> STORAGE
    CELERY --> MAIL[Mail Server]
    API --> LOG[Log và Monitoring]
```

## 5.2. Tech stack

| Thành phần | Công nghệ |
|---|---|
| Backend | Django REST Framework |
| Kiến trúc | Modular Monolith |
| ORM | Django ORM |
| Database | PostgreSQL |
| Cache và Session | Redis |
| Message Broker | RabbitMQ |
| Background Worker | Celery |
| Scheduler | Celery Beat |
| Frontend | React hoặc Next.js |
| Data Grid | AG Grid Community cho MVP |
| Excel | openpyxl |
| Biến đổi dữ liệu | SQL và pandas khi cần |
| File Storage | MinIO hoặc lưu trữ nội bộ |
| Formula Engine | DSL riêng |
| Monitoring | Prometheus, Grafana và log tập trung |
| Deployment | Docker |

## 5.3. Lý do chọn DRF

- Có sẵn nền tảng authentication.
- Hỗ trợ permission và object permission.
- Tích hợp tốt PostgreSQL.
- Django Admin hỗ trợ danh mục nội bộ.
- Phù hợp hệ thống nghiệp vụ.
- Dễ kiểm thử và bảo trì.
- Celery tích hợp thuận lợi.

## 5.4. Giới hạn của Django có sẵn

Django không tự động đáp ứng toàn bộ phân quyền theo đơn vị.

Cần xây dựng thêm:

- `get_queryset()` để lọc theo phạm vi.
- Custom permission class.
- Object-level permission.
- Permission theo đợt.
- Permission theo mẫu.
- Permission theo đơn vị.
- Permission theo vai trò.

---

# 6. Thiết kế dữ liệu

## 6.1. Nguyên tắc

- PostgreSQL là nguồn dữ liệu chính.
- Redis không được giữ bản nháp duy nhất.
- Không lưu toàn bộ hàng nghìn dòng trong một JSONB lớn.
- Mỗi dòng nghiệp vụ là một bản ghi.
- Mỗi dòng có một JSONB riêng.
- Chỉ các trường cần thống kê mới được lập chỉ mục phụ.
- Lịch sử lưu dạng delta.
- Snapshot chỉ tạo tại mốc quan trọng.

## 6.2. Các bảng chính

### Người dùng và phân quyền

- `users`
- `organizations`
- `departments`
- `roles`
- `permissions`
- `user_roles`
- `role_permissions`
- `user_organizations`

### Mẫu biểu

- `form_templates`
- `form_template_versions`
- `form_sections`
- `form_fields`
- `field_options`
- `field_validation_rules`
- `field_visibility_rules`
- `field_statistic_configs`

### Công thức

- `formula_definitions`
- `formula_versions`
- `formula_dependencies`
- `formula_results`
- `formula_calculation_logs`

### Đợt thu thập

- `campaigns`
- `campaign_recipients`
- `campaign_reminder_rules`
- `campaign_approvers`
- `campaign_status_logs`

### Phiếu dữ liệu

- `submissions`
- `submission_rows`
- `submission_versions`
- `submission_change_logs`
- `submission_status_logs`
- `submission_snapshots`

### Thống kê

- `indexed_values`
- `report_projections`
- `report_aggregates`

### Hệ thống

- `notifications`
- `email_jobs`
- `email_logs`
- `audit_logs`
- `outbox_events`
- `export_jobs`
- `export_logs`
- `file_storage_records`
- `system_settings`

## 6.3. Bảng submissions

```text
id
campaign_id
form_version_id
user_id
organization_id
status
current_version
submitted_at
approved_at
created_at
updated_at
```

## 6.4. Bảng submission_rows

```text
id
submission_id
row_uuid
row_order
data_jsonb
row_version
created_at
updated_at
```

Ví dụ:

```json
{
  "employee_code": "NV001",
  "full_name": "Nguyễn Văn A",
  "quantity": 15,
  "amount": 2500000
}
```

## 6.5. Bảng indexed_values

Chỉ lưu các trường được đánh dấu:

- Dùng để tìm kiếm.
- Dùng để lọc.
- Dùng để thống kê.
- Dùng để tham chiếu công thức.
- Dùng để sắp xếp.

```text
submission_row_id
field_id
value_text
value_number
value_date
value_boolean
```

## 6.6. Lịch sử thay đổi

Không lưu toàn bộ snapshot sau mỗi lần autosave.

`submission_change_logs` lưu:

```text
submission_id
row_id
field_code
old_value
new_value
changed_by
changed_at
client_request_id
```

Snapshot đầy đủ chỉ tạo khi:

- Nộp lần đầu.
- Nộp lại.
- Phê duyệt.
- Mở lại.
- Chốt đợt.

---

# 7. Kiểm soát dung lượng database

## 7.1. Nguyên nhân làm database tăng nhanh

- Quá nhiều index.
- GIN index trên toàn bộ JSONB.
- Snapshot đầy đủ sau mỗi autosave.
- Audit log lưu toàn bộ document.
- Lưu file trực tiếp trong PostgreSQL.
- Không archive dữ liệu cũ.
- Không có chính sách retention.
- Không tối ưu VACUUM.
- Projection sao chép toàn bộ dữ liệu.

## 7.2. Giải pháp

- Một dòng hiện hành là một record.
- Mỗi dòng chỉ có một JSONB nhỏ.
- Chỉ index trường quan trọng.
- Lịch sử dạng delta.
- Snapshot tại mốc chính thức.
- File lưu ngoài database.
- Partition dữ liệu theo năm hoặc thời gian.
- Archive đợt cũ.
- Theo dõi database bloat.
- Cấu hình autovacuum phù hợp.

## 7.3. Partitioning

Ưu tiên:

- Partition theo năm.
- Hoặc partition theo quý khi dữ liệu lớn.
- Index `campaign_id`, `submission_id`, `organization_id`.
- Không tạo một partition cho mỗi biểu mẫu nhỏ.

## 7.4. Archive

Sau khi đợt đã kết thúc:

- Chuyển trạng thái archive.
- Không cho chỉnh sửa.
- Có thể chuyển partition cũ sang storage khác.
- Giữ metadata trong database chính.
- Dữ liệu chi tiết có thể lưu dạng Parquet hoặc bản snapshot nén.
- Chỉ xóa khi có chính sách lưu trữ được phê duyệt.

---

# 8. Lưu nháp và xử lý dữ liệu lớn

## 8.1. Luồng autosave

```mermaid
flowchart LR
    A[Người dùng sửa dữ liệu] --> B[Frontend gom thay đổi]
    B --> C[Gửi batch 50-200 dòng]
    C --> D[DRF Validate]
    D --> E[PostgreSQL Transaction]
    E --> F[Ghi dữ liệu]
    F --> G[Ghi change log]
    G --> H[Commit]
    H --> I[Trả trạng thái Đã lưu]
```

## 8.2. Quy tắc

- Chỉ gửi các dòng đã thay đổi.
- Mỗi request có `client_request_id`.
- Mỗi dòng có `row_version`.
- Khi xung đột phiên bản, báo người dùng tải lại.
- Không gửi toàn bộ 5.000 dòng sau mỗi lần gõ.
- Debounce 2–3 giây.
- Lưu khi rời ô.
- Retry khi mất mạng.
- Hiển thị trạng thái đang lưu, đã lưu, lỗi.

## 8.3. Redis

Redis chỉ dùng cho:

- Session.
- Cache metadata biểu mẫu.
- Distributed lock.
- Rate limiting.
- Cache dashboard.
- Trạng thái job.
- Gộp thay đổi ngắn hạn.

Hệ thống chỉ hiển thị “Đã lưu” sau khi dữ liệu được commit vào PostgreSQL.

---

# 9. Validation và DRF Serializer

## 9.1. Không bỏ validation

Không được bỏ toàn bộ DRF Serializer để lưu trực tiếp JSONB.

Phương án:

- Dùng `orjson` cho parser và renderer.
- Dùng custom `BaseSerializer`.
- Validation theo metadata biểu mẫu.
- Batch validation.
- Bulk create hoặc bulk update.
- Transaction.
- Giới hạn kích thước request.

## 9.2. Các loại validation

- Trường bắt buộc.
- Kiểu dữ liệu.
- Độ dài.
- Giá trị nhỏ nhất và lớn nhất.
- Định dạng ngày.
- Danh sách lựa chọn.
- Mã trùng.
- Khóa nghiệp vụ.
- Quan hệ liên trường.
- File đính kèm.
- Quy tắc công thức.
- Quyền của người dùng.

---

# 10. Formula Engine và liên kết liên biểu mẫu

## 10.1. Không dùng row_index

Không tham chiếu:

```text
REF(form_code, row_index, field_code)
```

Thay vào đó dùng:

- `row_uuid`
- Hoặc khóa nghiệp vụ ổn định.

Ví dụ:

```text
VALUE("FORM_A", "total_employee")
```

```text
LOOKUP(
    "FORM_A",
    "employee_code",
    CURRENT("employee_code"),
    "salary"
)
```

```text
SUM(
    "FORM_A",
    "amount",
    "organization_id",
    CURRENT_ORGANIZATION()
)
```

## 10.2. Phạm vi tham chiếu

Mỗi công thức phải xác định:

- Đợt.
- Phiên bản biểu mẫu.
- Đơn vị.
- Phiếu nguồn.
- Dòng nguồn.
- Trường nguồn.
- Trạng thái nguồn.
- Phiên bản dữ liệu nguồn.

## 10.3. DSL riêng

Chỉ hỗ trợ các hàm được kiểm soát:

- `+`
- `-`
- `*`
- `/`
- `IF`
- `SUM`
- `AVG`
- `MIN`
- `MAX`
- `COUNT`
- `COUNTIF`
- `ROUND`
- `COALESCE`
- `VALUE`
- `LOOKUP`

Không cho phép:

- `eval`
- `exec`
- Python code
- Import module
- Gọi hàm tùy ý
- Truy cập file
- Truy cập mạng

## 10.4. Dependency graph

Hệ thống phải:

- Phân tích phụ thuộc.
- Xác định thứ tự tính.
- Phát hiện vòng lặp.
- Đánh dấu kết quả cũ.
- Tính lại khi nguồn thay đổi.
- Không duyệt biểu mẫu khi công thức lỗi.

## 10.5. Trạng thái kết quả công thức

- `PENDING`
- `CALCULATING`
- `VALID`
- `STALE`
- `FAILED`

## 10.6. Lưu kết quả

`formula_results` cần có:

```text
submission_id
row_id
field_id
formula_version_id
result_value
source_submission_version
source_row_version
calculated_at
calculation_status
source_snapshot
```

---

# 11. Celery và xử lý nền

## 11.1. Nhiệm vụ Celery

- Gửi email.
- Gửi nhắc hạn.
- Cảnh báo quá hạn.
- Tính công thức.
- Cập nhật projection.
- Tạo file Excel.
- Quét file đính kèm.
- Dọn file hết hạn.
- Rebuild dashboard.

## 11.2. Message Broker

Chốt:

- RabbitMQ làm broker.
- Redis dùng cho cache, session, lock.
- Celery Beat chạy lịch định kỳ.

## 11.3. Quy tắc job

Job chỉ chứa ID:

```json
{
  "submission_id": "uuid",
  "source_version": 5
}
```

Không truyền toàn bộ hàng nghìn dòng qua RabbitMQ.

## 11.4. Transactional Outbox

Khi nộp:

1. Khóa submission.
2. Kiểm tra version.
3. Validate dữ liệu.
4. Lưu dữ liệu.
5. Chuyển trạng thái.
6. Ghi audit log.
7. Ghi `outbox_events`.
8. Commit.
9. Worker đọc outbox và phát Celery task.

---

# 12. Dashboard và dữ liệu thống kê

## 12.1. Projection

Dữ liệu gốc được giữ tại `submission_rows`.

Celery tạo:

- `report_projections`
- `report_aggregates`

## 12.2. Trạng thái projection

- `PENDING`
- `PROCESSING`
- `READY`
- `FAILED`

## 12.3. Dashboard

Thống kê:

- Tổng số người nhận.
- Chưa mở.
- Đang nhập.
- Đã nộp.
- Đã duyệt.
- Quá hạn.
- Thiếu dữ liệu.
- Tổng, trung bình, lớn nhất, nhỏ nhất.
- Thống kê theo đơn vị.
- Thống kê theo thời gian.
- So sánh giữa các đợt.

## 12.4. Eventual consistency

Dashboard không được mô tả là cập nhật tức thì tuyệt đối.

Nếu worker đang xử lý, giao diện hiển thị:

> Dữ liệu đang được tổng hợp.

---

# 13. Excel Import và Export

## 13.1. openpyxl

Dùng để:

- Tạo workbook.
- Tạo nhiều sheet.
- Định dạng.
- Freeze pane.
- Header.
- Data validation.
- Công thức.
- File mẫu.

## 13.2. pandas

Dùng khi cần:

- Group by.
- Pivot.
- Chuẩn hóa dữ liệu.
- Biến đổi dữ liệu.
- Tổng hợp tạm thời.

## 13.3. File xuất đề xuất

### Sheet Thông tin đợt

- Tên đợt.
- Tên mẫu.
- Phiên bản.
- Thời gian bắt đầu.
- Hạn cuối.
- Người xuất.
- Thời gian xuất.

### Sheet Dữ liệu tổng hợp

- STT.
- Người báo cáo.
- Đơn vị.
- Các trường dữ liệu.
- Trạng thái.
- Thời gian nộp.
- Thời gian cập nhật.
- Đánh dấu quá hạn.

### Sheet Chưa hoàn thành

- Người dùng.
- Đơn vị.
- Email.
- Trạng thái.
- Trường còn thiếu.

### Sheet Thống kê

- Các chỉ số đã cấu hình.

## 13.4. Kiểm soát xuất file

Mỗi lần xuất cần lưu:

- Người xuất.
- Thời gian.
- Biểu mẫu.
- Đợt.
- Bộ lọc.
- Số dòng.
- Mã file.
- Thời gian hết hạn link tải.

File thật lưu tại MinIO hoặc storage nội bộ.

---

# 14. Thông báo và email

## 14.1. Các loại thông báo

- Khi phát hành.
- Trước hạn.
- Đúng hạn.
- Quá hạn.
- Yêu cầu bổ sung.
- Xác nhận đã nộp.
- Xác nhận đã duyệt.
- Mở lại biểu mẫu.

## 14.2. Quy tắc

- Không gửi dữ liệu nhạy cảm trong email.
- Email chỉ chứa thông tin và đường dẫn.
- Đường dẫn yêu cầu đăng nhập.
- Không dùng token công khai không hết hạn.
- Có retry.
- Có chống gửi trùng.
- Có log thành công hoặc thất bại.

---

# 15. Bảo mật

## 15.1. Xác thực

- Mật khẩu mạnh.
- Xác thực đa yếu tố cho tài khoản quản trị.
- Session timeout.
- Giới hạn đăng nhập sai.
- Khóa tài khoản.
- Đăng xuất toàn bộ thiết bị.

## 15.2. Phân quyền

- RBAC.
- Theo đơn vị.
- Theo biểu mẫu.
- Theo đợt.
- Theo trạng thái.
- Theo phạm vi dữ liệu.
- Kiểm tra tại backend.

## 15.3. Bảo vệ API

- Rate limit.
- Chống CSRF.
- Chống XSS.
- Chống SQL Injection.
- Chống IDOR.
- CORS chặt chẽ.
- Giới hạn payload.
- Kiểm tra file upload.
- Idempotency key.

## 15.4. Audit log

Audit log phải ghi:

- Đăng nhập.
- Thay đổi quyền.
- Tạo biểu mẫu.
- Sửa biểu mẫu.
- Phát hành.
- Nộp báo cáo.
- Phê duyệt.
- Mở lại.
- Xuất dữ liệu.
- Tải file.
- Thay đổi cấu hình.

Audit log phải append-only và không cho sửa trực tiếp.

## 15.5. File

- Giới hạn loại file.
- Giới hạn dung lượng.
- Quét mã độc.
- Đổi tên file khi lưu.
- Link tải có thời hạn.
- Không lưu file trực tiếp trong PostgreSQL.

---

# 16. Sao lưu, phục hồi và lưu trữ

## 16.1. Backup

- Backup PostgreSQL.
- Backup MinIO.
- Backup cấu hình.
- Mã hóa backup.
- Kiểm thử restore.
- Có bản sao ngoài hệ thống chính.

## 16.2. Chỉ số vận hành

- RPO.
- RTO.
- Tần suất backup.
- Thời gian lưu backup.
- Thời gian lưu audit log.
- Thời gian lưu file Excel.
- Thời gian lưu file đính kèm.

## 16.3. Retention

Cần được cơ quan phê duyệt:

- Bản nháp giữ bao lâu.
- Phiên bản cũ giữ bao lâu.
- Log giữ bao lâu.
- File xuất giữ bao lâu.
- Dữ liệu archive giữ bao lâu.
- Khi nào được phép xóa.

---

# 17. Giao diện và trải nghiệm

## 17.1. Màn hình quản trị

- Dashboard.
- Người dùng.
- Đơn vị.
- Vai trò.
- Mẫu biểu.
- Trình tạo mẫu.
- Công thức.
- Phiên bản.
- Đợt thu thập.
- Người nhận.
- Theo dõi tiến độ.
- Phê duyệt.
- Dashboard thống kê.
- Xuất Excel.
- Email.
- Audit log.
- Cấu hình.

## 17.2. Màn hình người dùng

- Công việc cần thực hiện.
- Đang nhập.
- Sắp hết hạn.
- Đã nộp.
- Yêu cầu bổ sung.
- Đã duyệt.
- Quá hạn.
- Thông báo.
- Lịch sử.

## 17.3. AG Grid

AG Grid Community phù hợp MVP nếu:

- Khoảng 1.000–5.000 dòng.
- Số cột không quá lớn.
- Client đủ tài nguyên.
- Đã benchmark thực tế.

Nếu vượt quy mô này, cân nhắc:

- AG Grid Enterprise.
- Infinite loading.
- Server-side row model.
- Grid khác hỗ trợ server-side miễn phí.

---

# 18. Kế hoạch triển khai theo giai đoạn

## Giai đoạn 1. Khảo sát

- Thu thập 5–10 file Excel thực tế.
- Phân loại biểu mẫu.
- Xác định số người dùng.
- Xác định số dòng và số cột.
- Xác định công thức.
- Xác định quy trình duyệt.
- Phân loại dữ liệu.
- Chốt MVP.

### Đầu ra

- Tài liệu yêu cầu.
- Danh sách use case.
- Ma trận phân quyền.
- Danh sách biểu mẫu.
- Danh sách kiểu dữ liệu.
- Danh sách công thức.

## Giai đoạn 2. Thiết kế nghiệp vụ

- Vẽ use case.
- Vẽ luồng trạng thái.
- Chốt quy tắc thời hạn.
- Chốt quy tắc thông báo.
- Chốt quy tắc mở lại.
- Chốt quy tắc phê duyệt.
- Chốt quy tắc dữ liệu nguồn cho công thức.

### Đầu ra

- BPMN hoặc sơ đồ quy trình.
- State machine.
- Business rules.
- Danh sách ngoại lệ.

## Giai đoạn 3. Thiết kế UX/UI

- Sitemap.
- Wireframe.
- Prototype.
- Trình tạo biểu mẫu.
- Giao diện nhập liệu.
- Dashboard.
- Phê duyệt.
- Lịch sử.

## Giai đoạn 4. Thiết kế kiến trúc

- Kiến trúc modular monolith.
- Sơ đồ module.
- ERD.
- API convention.
- Logging.
- Monitoring.
- Backup.
- Security baseline.

## Giai đoạn 5. Nền tảng

- Repository.
- CI/CD.
- Docker.
- Development environment.
- Authentication.
- Authorization.
- User.
- Organization.
- Role.

## Giai đoạn 6. Mẫu biểu động

- Form template.
- Form version.
- Field types.
- Validation.
- Preview.
- Formula definition.
- Formula version.

## Giai đoạn 7. Đợt thu thập

- Campaign.
- Recipient.
- Schedule.
- Notification.
- Email.
- Phiếu người dùng.

## Giai đoạn 8. Nhập liệu

- AG Grid.
- Autosave.
- Batch API.
- Optimistic locking.
- Idempotency.
- Change log.
- Snapshot.

## Giai đoạn 9. Công thức

- DSL parser.
- AST whitelist.
- Dependency graph.
- Cycle detection.
- Celery calculation.
- Stale detection.
- Source snapshot.

## Giai đoạn 10. Phê duyệt

- Submitted.
- Revision required.
- Approved.
- Rejected.
- Reopened.
- Audit log.

## Giai đoạn 11. Dashboard và Excel

- Projection.
- Aggregate.
- Dashboard.
- Excel export.
- Export log.
- File storage.

## Giai đoạn 12. Bảo mật và kiểm thử

- Unit test.
- Integration test.
- End-to-end test.
- Performance test.
- Security test.
- Backup restore test.
- UAT.

## Giai đoạn 13. Pilot

- Chọn một đơn vị.
- Chọn một hoặc hai biểu mẫu.
- Chạy một chu kỳ thật.
- Ghi nhận phản hồi.
- Điều chỉnh.

## Giai đoạn 14. Production

- Domain.
- SSL.
- Firewall.
- Backup.
- Monitoring.
- Migration.
- Smoke test.
- Go-live.
- Rollback plan.

---

# 19. Lộ trình thời gian đề xuất

| Giai đoạn | Thời lượng |
|---|---:|
| Khảo sát và chốt yêu cầu | 2 tuần |
| Phân tích nghiệp vụ | 1 tuần |
| UX/UI | 2 tuần |
| Kiến trúc và ERD | 1–2 tuần |
| Nền tảng và phân quyền | 2 tuần |
| Mẫu biểu động | 2 tuần |
| Đợt thu thập và nhập liệu | 2–3 tuần |
| Công thức liên biểu mẫu | 2 tuần |
| Phê duyệt và thông báo | 1 tuần |
| Dashboard và Excel | 2 tuần |
| Kiểm thử và bảo mật | 2 tuần |
| Pilot và triển khai | 1–2 tuần |

Tổng thời gian MVP dự kiến:

> Khoảng 18–22 tuần, tùy quy mô đội ngũ và độ phức tạp của công thức.

---

# 20. Thứ tự ưu tiên

## P0 – Bắt buộc

- Authentication.
- Authorization.
- User.
- Organization.
- Form template.
- Form version.
- Campaign.
- Recipient.
- Submission.
- Submission rows.
- Autosave.
- Submit.
- Approval.
- Deadline.
- Notification.
- Email.
- Audit log.
- Excel export.
- Backup.

## P1 – Quan trọng

- Công thức liên biểu mẫu.
- Dashboard.
- Indexed values.
- Projection.
- File đính kèm.
- Import Excel.
- Reopen.
- Nhóm người dùng.
- Report comparison.

## P2 – Sau MVP

- Ký số.
- SSO.
- Phê duyệt nhiều cấp.
- Dashboard kéo thả.
- Công thức nâng cao.
- API tích hợp ngoài.
- Offline mode.
- Server-side grid nâng cao.

---

# 21. Tiêu chí nghiệm thu MVP

MVP được xem là hoàn thành khi:

1. Admin tạo được biểu mẫu.
2. Mẫu có quản lý phiên bản.
3. Admin tạo được đợt.
4. Hệ thống gửi đúng người nhận.
5. Người dùng nhận email và thông báo.
6. Người dùng nhập hàng nghìn dòng.
7. Autosave không làm mất dữ liệu.
8. Người dùng nộp báo cáo.
9. Người duyệt xử lý báo cáo.
10. Hệ thống khóa đúng hạn.
11. Có lịch sử thay đổi.
12. Công thức hoạt động đúng.
13. Công thức phát hiện vòng lặp.
14. Dashboard khớp dữ liệu.
15. Excel xuất đúng.
16. Không truy cập chéo đơn vị.
17. Redis không phải nơi lưu duy nhất.
18. Backup phục hồi được.
19. Audit log đầy đủ.
20. Pilot hoàn thành một chu kỳ thực tế.

---

# 22. Rủi ro chính

## Rủi ro 1. Mô phỏng toàn bộ Excel

Giải pháp:

- Chỉ hỗ trợ trường cần thiết.
- Không hỗ trợ macro.
- Không hỗ trợ công thức tự do.

## Rủi ro 2. Database tăng nhanh

Giải pháp:

- Một JSONB cho mỗi dòng.
- Index có chọn lọc.
- Lịch sử dạng delta.
- Snapshot tại mốc chính thức.
- Partition.
- Archive.
- File ngoài DB.

## Rủi ro 3. Công thức sai hoặc vòng lặp

Giải pháp:

- DSL riêng.
- Dependency graph.
- Cycle detection.
- Formula version.
- Snapshot nguồn.

## Rủi ro 4. Mất bản nháp

Giải pháp:

- PostgreSQL là source of truth.
- Redis chỉ cache.
- Batch autosave.
- Transaction.
- Retry.

## Rủi ro 5. Dashboard sai dữ liệu

Giải pháp:

- Projection version.
- Source version.
- Rebuild.
- Kiểm tra chéo với Excel.

## Rủi ro 6. Rò rỉ dữ liệu

Giải pháp:

- Phân quyền backend.
- Audit log.
- Mã hóa.
- Kiểm soát xuất file.
- Link tải có hạn.

---

# 23. Danh sách việc cần làm ngay

## Tuần 1

- [ ] Chỉ định Product Owner.
- [ ] Thu thập file Excel thực tế.
- [ ] Thống kê số dòng, số cột.
- [ ] Thống kê kiểu dữ liệu.
- [ ] Thống kê công thức.
- [ ] Xác định dữ liệu nhạy cảm.
- [ ] Chốt phạm vi MVP.
- [ ] Chốt đội dự án.

## Tuần 2

- [ ] Vẽ use case.
- [ ] Chốt state machine.
- [ ] Chốt ma trận phân quyền.
- [ ] Chốt quy tắc thời hạn.
- [ ] Chốt quy tắc email.
- [ ] Chốt công thức DSL.
- [ ] Chốt cấu trúc Excel xuất.

## Tuần 3

- [ ] Thiết kế ERD.
- [ ] Thiết kế API.
- [ ] Thiết kế wireframe.
- [ ] Tạo repository.
- [ ] Tạo Docker environment.
- [ ] Tạo CI/CD.
- [ ] Tạo database migration đầu tiên.

---

# 24. Kết luận

Kiến trúc chính thức nên được triển khai theo mô hình:

> **Django REST Framework + PostgreSQL + Redis + RabbitMQ + Celery + React/Next.js**

Nguyên tắc dữ liệu:

> **Một record cho mỗi dòng hiện hành, một JSONB nhỏ cho mỗi dòng, lịch sử dạng delta, snapshot tại mốc chính thức, index có chọn lọc và archive theo thời gian.**

Nguyên tắc công thức:

> **DSL riêng, khóa tham chiếu ổn định, dependency graph, versioning, snapshot nguồn và phát hiện vòng lặp.**

Nguyên tắc lưu nháp:

> **PostgreSQL là nguồn dữ liệu chính; Redis chỉ là cache và công cụ hỗ trợ.**

Ba ưu tiên cao nhất:

1. Bảo toàn dữ liệu.
2. Truy vết đầy đủ.
3. Phân quyền và bảo mật phù hợp môi trường cơ quan nhà nước.
