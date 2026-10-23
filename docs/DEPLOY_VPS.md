# Triển khai ManageExcel trên VPS

Tài liệu này triển khai ManageExcel độc lập với n8n hiện có. Không chạy
`docker compose down` trong `/root`, vì đó là Compose project của n8n.

## 1. Điều kiện trước khi triển khai

- Có domain/subdomain, ví dụ `bieumau.example.gov.vn`, với bản ghi A trỏ về IP VPS.
- VPS đã có Docker Engine + Docker Compose plugin, Nginx và quyền `root` hoặc `sudo`.
- Cổng 80/443 được mở trên firewall; cổng 8087 **không cần** mở public.
- Google OAuth, Apps Script Web App, thư mục Drive và SMTP đã được cấu hình.

Kiểm tra trước để không đụng vào n8n:

```bash
docker compose -f /root/docker-compose.yml ps
ss -ltnp
```

## 2. Đưa mã nguồn lên VPS

Ví dụ dùng Git; nếu chưa có Git repository, có thể dùng SFTP/rsync để chép mã vào
đúng thư mục này.

```bash
mkdir -p /var/www/manageexcel
cd /var/www/manageexcel
git clone <DIA_CHI_GIT_REPOSITORY> .
mkdir -p storage/uploads storage/exports
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production
```

Điền domain thật, mật khẩu PostgreSQL mạnh, `SECRET_KEY` và
`SYSTEM_CONFIG_ENCRYPTION_KEY` mới. Google và SMTP sẽ được nhập trong giao diện
quản trị sau khi hệ thống khởi động. Tạo từng khóa bằng lệnh sau và không dùng
chung hai kết quả:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(64))"
```

## 3. Build và khởi tạo dữ liệu

Các lệnh dưới đây chỉ tác động Compose project tên `manageexcel`, không tác động
project n8n tên `root`.

```bash
cd /var/www/manageexcel
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml build
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml run --rm backend python manage.py migrate
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml up -d
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml ps
curl http://127.0.0.1:8087/api/health/
```

Lần đầu tạo tài khoản quản trị hệ thống bằng `admin@gmail.com` và mật khẩu:

```bash
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml exec backend python manage.py createsuperuser
```

Đăng nhập hệ thống bằng tài khoản này, mở menu **Cấu hình hệ thống**, sau đó nhập
Gmail quản lý Google, OAuth Client ID, Drive Root Folder, Apps Script URL/token,
Service Account JSON và Gmail App Password. Bấm lần lượt **Lưu bản nháp**,
**Kiểm tra kết nối** rồi **Kích hoạt**. Chỉ sau đó mới tạo các đợt báo cáo.
Gmail quản lý Google không cần trùng với `admin@gmail.com`; tài khoản này chỉ
được dùng cho Drive, Sheets, Apps Script và gửi email.

## 4. Nginx và HTTPS

Sao chép mẫu cấu hình host rồi thay domain:

```bash
cp /var/www/manageexcel/deploy/nginx/manageexcel.conf.example /etc/nginx/sites-available/manageexcel
nano /etc/nginx/sites-available/manageexcel
ln -s /etc/nginx/sites-available/manageexcel /etc/nginx/sites-enabled/manageexcel
nginx -t
systemctl reload nginx
```

Sau khi DNS đã trỏ đúng về VPS, cấp chứng chỉ HTTPS:

```bash
certbot --nginx -d bieumau.example.gov.vn
```

Khi HTTPS hoạt động, truy cập `https://bieumau.example.gov.vn/api/health/` phải trả
`status: healthy`.

## 5. Cập nhật cấu hình Google

Trong Google Cloud Console, bổ sung chính xác:

```text
Authorized JavaScript origins: https://bieumau.example.gov.vn
```

Trong `.env.production`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` và
`CSRF_TRUSTED_ORIGINS` phải cùng domain HTTPS đó. Apps Script Web App phải dùng
bản `Code.gs` mới có action `health_check`; token trong Script Properties phải
trùng với token nhập ở menu **Cấu hình hệ thống**.

## 6. Kiểm tra sau triển khai

```bash
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml logs --tail=100 backend
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml logs --tail=100 celery-worker
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml logs --tail=100 celery-beat
```

Kiểm tra lần lượt: Google login, tạo đợt, tạo khung mẫu, tạo file đơn vị, cập nhật
tiến độ và gửi email. Worker và Beat phải luôn ở trạng thái `Up`, vì chúng chạy các
tác vụ nền và lịch nhắc hạn.

## 7. Cập nhật phiên bản và sao lưu

Trước mỗi lần cập nhật, sao lưu database và thư mục tệp:

```bash
mkdir -p /var/backups/manageexcel
cd /var/www/manageexcel
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > /var/backups/manageexcel/postgres-$(date +%F-%H%M).sql
tar -C /var/www/manageexcel -czf /var/backups/manageexcel/storage-$(date +%F-%H%M).tar.gz storage
```

Sau đó cập nhật mã và khởi động lại riêng dự án này:

```bash
git pull
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml build
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml run --rm backend python manage.py migrate
docker compose --project-name manageexcel --env-file .env.production -f docker-compose.production.yml up -d
```
