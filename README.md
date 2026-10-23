# Hệ Thống Biểu Mẫu Động (Dynamic Form System) - Phiên Bản Local Development

Dự án xây dựng hệ thống thu thập báo cáo số liệu và tính toán công thức động bằng **Django REST Framework (DRF)** ở Backend và **React + Vite + TypeScript** ở Frontend.

---

## 📂 1. Cấu Trúc Thư Mục Dự Án

```text
dynamic-form-system/
├── backend/            # Mã nguồn Django REST Framework (Python)
├── frontend/           # Mã nguồn React + Vite + TypeScript (Frontend)
├── storage/            # Thư mục lưu trữ file (local storage)
│   ├── uploads/        # Lưu trữ các tệp tải lên
│   └── exports/        # Lưu trữ các tệp Excel xuất bản
├── docs/               # Tài liệu thiết kế và đặc tả hệ thống
│   ├── business/
│   ├── architecture/
│   ├── database/
│   └── api/
├── docker-compose.yml  # File cấu hình Docker Compose cho local
├── .env.example        # Cấu hình mẫu biến môi trường
├── .gitignore          # Cấu hình bỏ qua tệp tin của Git
└── README.md           # Hướng dẫn này
```

---

## 🛠️ 2. Yêu Cầu Hệ Thống

Để chạy hệ thống trên máy cá nhân, bạn cần cài đặt trước:
*   [Docker](https://www.docker.com/products/docker-desktop/) (đã bao gồm Docker Compose).
*   [Git](https://git-scm.com/).

---

## 🚀 3. Hướng Dẫn Chạy Dự Án Trên Local

### Bước 1: Sao chép tệp cấu hình môi trường
Từ thư mục gốc của dự án, chạy lệnh sau để tạo file cấu hình `.env` cho local:
```bash
cp .env.example .env
```
*(Nếu trên Windows PowerShell, sử dụng: `copy .env.example .env`)*

### Cấu hình đăng nhập Google cho cán bộ

1. Trong Google Cloud Console, tạo OAuth 2.0 Client ID loại **Web application**.
2. Thêm `http://localhost:5173` vào **Authorized JavaScript origins**.
3. Khi chưa có cấu hình trong database, local có thể tạm điền Client ID vào
   `GOOGLE_OAUTH_CLIENT_ID` trong `.env`.
4. Trên VPS, đăng nhập bằng superuser rồi cấu hình OAuth, Drive, Apps Script,
   Service Account và SMTP tại menu **Cấu hình hệ thống**.

Cán bộ phải được quản trị viên tạo trước bằng đúng email Google. Hệ thống không tự tạo tài khoản từ một Google Account lạ.

### Bước 2: Khởi chạy toàn bộ hệ thống bằng Docker Compose
Chạy lệnh bên dưới để tự động tải các image, build mã nguồn và khởi động các container:
```bash
docker compose up --build
```

Sau khi các dịch vụ khởi động thành công, các địa chỉ truy cập trên local:
*   **Frontend App**: [http://localhost:5173](http://localhost:5173)
*   **Backend API**: [http://localhost:8000](http://localhost:8000)
*   **Django Admin Dashboard**: [http://localhost:8000/admin](http://localhost:8000/admin)
*   **Tài liệu API Swagger**: [http://localhost:8000/api/docs](http://localhost:8000/api/docs)
*   **Giám sát Celery (Flower)**: [http://localhost:5555](http://localhost:5555)

---

## 📦 4. Các Dịch Vụ Chạy Trên Local
*   `postgres`: Cơ sở dữ liệu chính lưu trữ cấu trúc biểu mẫu, dữ liệu dòng và lịch sử truy vết.
*   `redis`: Đóng vai trò là Message Broker cho Celery và bộ nhớ Cache.
*   `backend`: Ứng dụng DRF xử lý logic nghiệp vụ và tính toán dữ liệu.
*   `frontend`: Ứng dụng React cung cấp giao diện nhập liệu dạng bảng (AG Grid).
*   `celery-worker`: Xử lý các tác vụ bất đồng bộ (gửi email, xuất Excel).
*   `celery-beat`: Chạy các tác vụ định kỳ (quản lý hạn chót, khóa phiếu quá hạn).
*   `flower`: Giao diện web trực quan để theo dõi và quản lý hàng đợi Celery.
