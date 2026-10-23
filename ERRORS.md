# ERRORS.md - Hệ Thống Ghi Nhận Lỗi & Tự Học

## [2026-07-04 08:50] - Lỗi thiếu import create_google_sheet trong views.py

- **Type**: Integration
- **Severity**: High
- **File**: `backend/apps/campaigns/views.py:267`
- **Agent**: Dango
- **Root Cause**: Hàm `create_google_sheet` được gọi trong API action `import_excel` nhưng chưa được import ở đầu file `views.py`. Điều này dẫn đến lỗi `NameError: name 'create_google_sheet' is not defined` khi admin tạo biểu mẫu từ file Excel đính kèm và làm tiến trình tạo Google Sheets bị treo vĩnh viễn ở Frontend.
- **Error Message**: 
  ```
  Error creating Google Sheet for imported form: name 'create_google_sheet' is not defined
  ```
- **Fix Applied**: 
  1. Thêm import `create_drive_folder` và `create_google_sheet` từ `.google_services` vào đầu file `backend/apps/campaigns/views.py`.
  2. Loại bỏ import cục bộ không cần thiết của `create_drive_folder` để giữ code sạch.
  3. Cải tiến API action `sync_google_sheet` tích hợp cơ chế tự phục hồi (Self-healing): tự động tạo thư mục Drive và Google Sheet mới nếu `spreadsheet_id` bị trống/lỗi trước khi tiến hành đồng bộ dữ liệu.
- **Prevention**: Kiểm tra kỹ các phần import khi gọi hàm từ file utility/services khác ở các API action mới. Thêm cơ chế tự động khởi tạo (Self-healing) cho các liên kết bên ngoài (như Google API) để tránh hệ thống bị kẹt trạng thái khi tiến trình ngầm thất bại.
- **Status**: Fixed

---

## [2026-07-04 16:45] - Lỗi biên dịch TypeScript khi refactor Assign Modal

- **Type**: Syntax
- **Severity**: Low
- **File**: `frontend/src/views/CampaignDetailView.tsx`
- **Agent**: Dango
- **Root Cause**:
  1. Biến state cũ `selectedUserId` và setter của nó vẫn được khai báo nhưng không còn được sử dụng sau khi chuyển sang chế độ chọn hàng loạt.
  2. Mảng tên đơn vị được tạo từ `.filter(Boolean)` bị hiểu là loại `(string | null)[]` thay vì `string[]` do kiểu dữ liệu của `organization_name` trong Schema, gây ra lỗi kiểu dữ liệu ở thẻ option React.
- **Error Message**:
  ```
  src/views/CampaignDetailView.tsx(143,10): error TS6133: 'selectedUserId' is declared but its value is never read.
  src/views/CampaignDetailView.tsx(1123,47): error TS2322: Type 'string | null' is not assignable to type 'string | number | readonly string[] | undefined'.
  ```
- **Fix Applied**:
  1. Loại bỏ khai báo biến state `selectedUserId` không sử dụng.
  2. Ép kiểu rõ ràng mảng lọc đơn vị thành `string[]` bằng cách thêm `as string[]` sau `.filter(Boolean)`.
- **Prevention**: Khi chuyển đổi kiểu dữ liệu/phương thức từ đơn lẻ sang hàng loạt, hãy dọn sạch các biến state không dùng tới. Khi sử dụng `.filter(Boolean)` trên React/TypeScript, chú ý ép kiểu rõ ràng nếu nguồn ban đầu chấp nhận giá trị `null` để tránh lỗi biên dịch.
- **Status**: Fixed

---

## [2026-07-07 16:37] - Lỗi biên dịch TypeScript do import Mail không sử dụng trong App.tsx

- **Type**: Syntax
- **Severity**: Low
- **File**: `frontend/src/App.tsx:33`
- **Agent**: Dango
- **Root Cause**: Khai báo import `Mail` từ `lucide-react` ở đầu file `App.tsx` nhưng không được sử dụng trong mã nguồn, dẫn đến lỗi biên dịch nghiêm ngặt của TypeScript (unused variable).
- **Error Message**:
  ```
  src/App.tsx(33,3): error TS6133: 'Mail' is declared but its value is never read.
  ```
## [2026-09-14 21:50] - Lỗi màn hình trắng xóa do vi phạm React Rules of Hooks trong ReportBatchDetailView

- **Type**: Runtime
- **Severity**: High
- **File**: `frontend/src/views/ReportBatchDetailView.tsx:166`
- **Agent**: Dango
- **Root Cause**: Khai báo hook `useMemo` (`completedReports`, `incompleteReports`) nằm phía sau các lệnh return sớm (`if (loading) return ...`, `if (!batch) return ...`). Khi component chuyển từ trạng thái `loading=true` sang `loading=false`, số lượng hook được gọi giữa các lần render bị thay đổi, dẫn đến vi phạm quy tắc React Rules of Hooks ("Rendered fewer hooks than expected") và làm sập ứng dụng (trắng màn hình).
- **Error Message**: 
  ```
  React Hook "useMemo" is called conditionally. React Hooks must be called in the exact same order in every component render.
  ```
- **Fix Applied**: Di chuyển toàn bộ các hook `useMemo` lên phần đầu của component (ngay sau hook `failedReports` và trước tất cả các điều kiện `if (loading) return ...`). Đồng thời bổ sung optional chaining an toàn cho các thuộc tính mảng (`r.editors || []`, `batch.organization_reports || []`).
- **Prevention**: Luôn đảm bảo tất cả React Hooks (`useState`, `useEffect`, `useMemo`, `useCallback`) được gọi ở đầu component, tuyệt đối không đặt sau bất kỳ câu lệnh `return` sớm hoặc trong khối điều kiện `if/else`.
- **Status**: Fixed

---

## [2026-09-25 15:45] - Backend restart liên tục do mất kết nối mạng nội bộ Docker và cấu hình cổng

- **Type**: Integration
- **Severity**: High
- **File**: `docker-compose.yml`, `.env`, `frontend/src/api.ts`
- **Agent**: Dango
- **Root Cause**:
  1. Container `dynamic_form_postgres` và `dynamic_form_backend` bị rớt khỏi bridge network `manageexcel_default` do tàn dư container cũ (`dynamic_form_gateway`) giữ mạng, dẫn đến Django báo lỗi `psycopg.OperationalError: failed to resolve host 'postgres': [Errno -3] Temporary failure in name resolution` và thoát với exit code 1 làm Docker restart liên tục.
  2. Người dùng nghi ngờ trùng cổng 8000 với dự án khác (`DetectImg`). Dự án DetectImg thực tế sử dụng cả port 8000 và 5432 trên host, nếu chạy đồng thời sẽ gây xung đột cổng.
- **Error Message**:
  ```
  psycopg.OperationalError: failed to resolve host 'postgres': [Errno -3] Temporary failure in name resolution
  django.db.utils.OperationalError: failed to resolve host 'postgres': [Errno -3] Temporary failure in name resolution
  ```
- **Fix Applied**:
  1. Dọn dẹp container mồ côi cũ (`dynamic_form_gateway`), xóa và tạo mới bridge network `manageexcel_default`.
  2. Tham số hóa cổng trong `docker-compose.yml`: `${BACKEND_PORT:-8000}:8000` và `${POSTGRES_PORT:-5432}:5432`, `${FRONTEND_PORT:-5173}:5173`.
  3. Cập nhật frontend `src/api.ts` đọc URL API từ biến môi trường `import.meta.env.VITE_API_URL` thay vì hardcode.
  4. Cập nhật `.env` thêm biến `BACKEND_PORT=8000`, `FRONTEND_PORT=5173`, và sửa `VITE_API_URL=http://localhost:8000/api`.
  5. Khởi động lại toàn bộ hệ thống bằng `docker compose up -d`, kiểm tra API healthcheck đạt trạng thái healthy (db, redis, backend, celery worker, celery beat, frontend).
- **Prevention**: Luôn sử dụng biến môi trường cho các cổng public của container trong docker-compose để dễ dàng chuyển đổi khi chạy song song nhiều dự án. Khi gặp lỗi restart liên tục, kiểm tra log `docker logs` để phân biệt rõ giữa lỗi bind port và lỗi phân giải tên miền / DNS nội bộ Docker.
- **Status**: Fixed

---

