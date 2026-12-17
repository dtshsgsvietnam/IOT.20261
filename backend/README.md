# Backend Smart Parking (phần Sơn)

Backend MVP dùng Node.js, Express và PostgreSQL. Dữ liệu ban đầu gồm 3 ô đỗ, tài khoản admin và khách mẫu. API công khai chỉ trả trạng thái bãi; các API quản trị và cá nhân dùng Bearer token và kiểm tra role.

## Chạy tại máy phát triển

Cần Node.js 20.12+ (khuyến nghị 22/24), npm và Docker Desktop đang chạy.

Từ thư mục gốc repository:

```powershell
Copy-Item .env.example .env
```

Sửa `.env`: đặt `POSTGRES_PASSWORD` và mật khẩu trong `DATABASE_URL` giống nhau; thay toàn bộ mật khẩu mẫu, đặt `CORS_ORIGIN` bằng URL frontend. File `.env` đã được gitignore. Nếu dùng ký tự đặc biệt trong mật khẩu DB, URL encode phần mật khẩu trong `DATABASE_URL`.

```powershell
docker compose --env-file .env -f infra/postgres/compose.yml up -d
cd backend
npm install
npm run seed
npm start
```

Schema được PostgreSQL nạp khi volume mới được tạo. Nếu đã có volume cũ, chạy file `backend/sql/001_schema.sql` bằng `psql` trước khi seed. `npm run seed` giữ nguyên mật khẩu và dữ liệu đã có khi chạy lại; tài khoản mẫu là `admin` và `demo`, mật khẩu lấy từ `.env` khi tạo lần đầu. API mặc định ở `http://localhost:3000`; kiểm tra `GET /api/health`.

## API MVP

Mọi body dùng JSON. Đăng nhập `POST /api/auth/login` với `{ "username": "admin", "password": "..." }`; response có `token`, `role`, `expiresAt`. Gửi `Authorization: Bearer <token>`. `POST /api/auth/logout` hủy token hiện tại; `GET /api/auth/me` trả thông tin tài khoản.

| Method | Route | Quyền | Nội dung |
| --- | --- | --- | --- |
| GET | `/api/parking` | Công khai | Tổng số, số ô free/occupied/unknown, số phiên đang hoạt động, trạng thái 3 ô |
| GET | `/api/admin/parking` | Admin | Trạng thái bãi và 10 log quét thẻ mới nhất |
| PATCH | `/api/admin/slots/:number` | Admin | Cập nhật trạng thái ô mẫu: `{ "state": "free" }`, `occupied` hoặc `unknown` |
| GET | `/api/admin/sessions` | Admin | Lịch sử; lọc `uid`, `from`, `to` (YYYY-MM-DD), `limit`, `offset` |
| POST | `/api/admin/sessions/check-in` | Admin | Tạo lượt vào thủ công: `{ "uid": "DEMO-001" }` |
| POST | `/api/admin/sessions/:id/check-out` | Admin | Kết thúc lượt thủ công |
| GET | `/api/admin/customers` | Admin | Danh sách khách, tài khoản và thẻ |
| POST | `/api/admin/customers` | Admin | Thêm `{ "fullName", "phone", "username", "uid", "password" }`; bỏ `password` để dùng `DEFAULT_CUSTOMER_PASSWORD` |
| PATCH | `/api/admin/customers/:id` | Admin | Sửa `fullName`, `phone` |
| PATCH | `/api/admin/customers/:id/card` | Admin | Đổi `uid`, hoặc `locked: true/false` |
| GET | `/api/customer/parking` | Khách | Trạng thái bãi và xe của mình đang trong/ngoài bãi |
| GET | `/api/customer/sessions` | Khách | Lịch sử của chính tài khoản |
| GET | `/api/customer/card` | Khách | Thông tin cá nhân và thẻ |
| POST | `/api/customer/change-password` | Khách | `{ "currentPassword", "newPassword" }`; hủy toàn bộ token cũ |

Các API trả lỗi dạng `{ "error": "..." }`. Mã thường gặp: `400` dữ liệu sai, `401` chưa đăng nhập hoặc sai mật khẩu, `403` sai role, `404` không tìm thấy, `409` trùng tài khoản/thẻ hoặc lượt vào không hợp lệ. `from`/`to` lọc theo ngày check-in UTC, bao gồm cả ngày `to`.

Ví dụ PowerShell:

```powershell
$login = Invoke-RestMethod -Uri http://localhost:3000/api/auth/login -Method Post -ContentType 'application/json' -Body '{"username":"admin","password":"YOUR_PASSWORD"}'
$headers = @{ Authorization = "Bearer $($login.token)" }
Invoke-RestMethod -Uri http://localhost:3000/api/admin/parking -Headers $headers
Invoke-RestMethod -Uri http://localhost:3000/api/admin/sessions?uid=DEMO-001 -Headers $headers
```

## Giới hạn của giai đoạn này

Hai endpoint check-in/check-out là thao tác thủ công để ghép UI với dữ liệu mẫu; chúng chưa điều khiển barrier hay xác nhận xe đi qua cổng. Endpoint cập nhật ô là mock cho cảm biến. MQTT client, WebSocket, cảnh báo thiết bị, thanh toán và điều khiển barrier thuộc giai đoạn sau. Firmware hiện publish `parking/slot/{n}/state`, `parking/gate/{in|out}/event`, `parking/lot/summary` và `parking/device/{id}/status`; khi tích hợp MQTT, các bản tin cần được kiểm tra và ghi vào `parking_slots`/`slot_events` qua một consumer riêng. Bản tin gate IR hiện chỉ cho biết phát hiện xe, chưa chứa UID RFID, nên không thể tự tạo phiên gửi xe đúng khách chỉ từ bản tin đó.

Trong demo nội bộ, PostgreSQL chỉ bind vào localhost. Khi triển khai ngoài máy phát triển, cần TLS cho HTTP/MQTT, broker có xác thực và cấu hình CORS theo domain thực tế.
