# Backend Smart Parking (phần Sơn)

Backend dùng Node.js, Express, PostgreSQL và MQTT client theo [hợp đồng MQTT](../docs/mqtt-topics.md). Dữ liệu ban đầu gồm 3 ô đỗ, tài khoản admin và khách mẫu. API công khai chỉ trả trạng thái bãi; các API quản trị và cá nhân dùng Bearer token và kiểm tra role.

## Chạy tại máy phát triển

Cần Node.js 20.19+ (khuyến nghị 22/24), npm và Docker Desktop đang chạy.

Từ thư mục gốc repository:

```powershell
Copy-Item .env.example .env
```

Sửa `.env`: đặt `POSTGRES_PASSWORD` và mật khẩu trong `DATABASE_URL` giống nhau; thay toàn bộ mật khẩu mẫu, đặt `CORS_ORIGIN` bằng URL frontend. File `.env` đã được gitignore. Nếu dùng ký tự đặc biệt trong mật khẩu DB, URL encode phần mật khẩu trong `DATABASE_URL`.

```powershell
docker compose --env-file .env -f infra/postgres/compose.yml up -d
cd backend
npm ci
npm run migrate
npm run seed
npm start
```

Schema được PostgreSQL nạp khi volume mới được tạo. Với volume đã có từ bản backend cũ, `npm run migrate` thêm các bảng/cột MQTT mà không xóa dữ liệu cũ. Nếu volume chưa có schema 001, cần tạo volume mới hoặc nạp `backend/sql/001_schema.sql` trước. `npm run seed` giữ nguyên mật khẩu và dữ liệu đã có khi chạy lại; tài khoản mẫu là `admin` và `demo`, mật khẩu lấy từ `.env` khi tạo lần đầu. API mặc định ở `http://localhost:3000`; kiểm tra `GET /api/health`. Chạy Mosquitto theo [hướng dẫn broker](../infra/mosquitto/README.md). Đặt `MQTT_URL` và `MQTT_TOPIC_PREFIX` trong `.env` trùng broker và `MQTT_TOPIC_PREFIX` của firmware; nếu chưa có broker, đặt `MQTT_ENABLED=false` để chạy API riêng. Thẻ mẫu dùng UID `3A AB 26 35`, khớp `ALLOWED_UIDS` hiện tại của firmware.

## API MVP

Mọi body dùng JSON. Đăng nhập `POST /api/auth/login` với `{ "username": "admin", "password": "..." }`; response có `token`, `role`, `expiresAt`. Gửi `Authorization: Bearer <token>`. `POST /api/auth/logout` hủy token hiện tại; `GET /api/auth/me` trả thông tin tài khoản.

| Method | Route | Quyền | Nội dung |
| --- | --- | --- | --- |
| GET | `/api/parking` | Công khai | Tổng số, số ô free/occupied/unknown, số phiên đang hoạt động, trạng thái 3 ô |
| GET | `/api/admin/parking` | Admin | Trạng thái bãi và 10 log quét thẻ mới nhất |
| GET | `/api/admin/devices` | Admin | Online/offline, thời điểm nhận tin cuối và summary của từng thiết bị |
| GET | `/api/admin/passages` | Admin | 100 lượt qua cổng gần nhất, gồm lượt không thẻ và kết quả ghép phiên |
| PATCH | `/api/admin/slots/:number` | Admin | Cập nhật trạng thái ô mẫu: `{ "state": "free" }`, `occupied` hoặc `unknown` |
| GET | `/api/admin/sessions` | Admin | Lịch sử; lọc `uid`, `from`, `to` (YYYY-MM-DD), `limit`, `offset` |
| POST | `/api/admin/sessions/check-in` | Admin | Tạo lượt vào thủ công: `{ "uid": "3A AB 26 35" }` |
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
Invoke-RestMethod -Uri "http://localhost:3000/api/admin/sessions?uid=3A%20AB%2026%2035" -Headers $headers
```

## Luồng MQTT đã tích hợp

Backend subscribe `slot/+/state`, `access/event`, `access/passed`, `lot/summary`, `device/+/status` dưới `MQTT_TOPIC_PREFIX`. `access/event` chỉ thêm log quét thẻ (`reason` gồm `full`, `unknown_card`, `state_mismatch`...); phiên gửi xe chỉ mở/đóng khi nhận `access/passed` có UID. Lượt `passed` với UID rỗng được ghi vào `gate_passages`, không gán cho khách. Bản tin retained của ô/summary được xử lý lại an toàn; ô chỉ có lịch sử mới khi trạng thái đổi. JSON sai bị bỏ qua và ghi cảnh báo trong log backend.

`GET /api/parking` dùng `lot/summary.free` và `inside` làm số chỗ/xe chính thức, vì cảm biến ô chỉ để hiển thị. Khi thiết bị mất kết nối hoặc quá 45 giây không có tin, số chỗ/xe hiện tại là `null` và ô của thiết bị được hiển thị `unknown`; `lastDeviceSeenAt`, `deviceStatus`, `countSource` giúp frontend giải thích trạng thái đó. Trước khi nhận summary MQTT, API dùng dữ liệu mẫu từ 3 ô. `trackedSessions` là số phiên trong DB, có thể lệch `inside` nếu sự kiện QoS 0 bị mất lúc thiết bị offline; lúc đó tin vào summary của firmware và kiểm tra `/api/admin/passages` để đối soát.

Kiểm tra nhanh bằng `mosquitto_pub` theo [ví dụ trong hợp đồng](../docs/mqtt-topics.md#5-thử-bằng-dòng-lệnh). Publish `access/event` sẽ chỉ thêm log. Publish `access/passed` với UID `3A AB 26 35` và `gate:"in"` sẽ tạo phiên; `gate:"out"` sẽ đóng phiên. Trạng thái ô và summary được kiểm tra riêng vì `free` không tính từ IR ô.

## Giới hạn hiện tại

Hai endpoint check-in/check-out và endpoint sửa ô chỉ dành cho dữ liệu mẫu khi thiết bị MQTT đang offline; khi thiết bị online, API trả `409`. Chúng không gửi lệnh tới ESP32. Tạo, khóa hoặc đổi thẻ trên web thì backend gửi lại danh sách thẻ hợp lệ (tối đa 20 thẻ) xuống ESP32 qua `device/<id>/cards`, xem [hợp đồng MQTT](../docs/mqtt-topics.md). `ALLOWED_UIDS` trong firmware chỉ dùng khi thiết bị chưa từng nhận danh sách này. Tự đối soát các sự kiện bị mất khi offline chưa triển khai. Frontend có thể polling REST API để thấy cập nhật MQTT.

Trong demo nội bộ, PostgreSQL chỉ bind vào localhost. Khi triển khai ngoài máy phát triển, cần TLS cho HTTP/MQTT, broker có xác thực và cấu hình CORS theo domain thực tế.

## Realtime, barrier và thanh toán

Backend phát WebSocket tại `/ws?token=<Bearer token>` (Vite đã proxy `/ws`). Client nhận `{ "type": "slot:state|lot:summary|access:event|access:passed|device:status|barrier:state|billing:*", "payload": ... }`. Token được kiểm tra với DB; sự kiện quẹt thẻ, lượt qua cổng và ACK chỉ gửi cho Admin. Thanh toán của từng khách chỉ gửi tới tài khoản đó.

Admin điều khiển cổng qua `POST /api/admin/barriers` với `{ "gate": "in|out", "action": "open|close" }`; kết quả `accepted` chỉ là ACK, trạng thái thực lấy từ `GET /api/admin/barriers` hoặc WebSocket `barrier:state`. Nếu thiết bị offline/broker ngắt, API trả `503`; nếu không ACK sau 5 giây, trả `504`. Xem [hợp đồng MQTT](../docs/mqtt-topics.md#61-điều-khiển-barrier-từ-web). Cần nạp lại firmware mới để nhận lệnh.

Bảng giá lưu ở `pricing_config`; lịch sử xác nhận thanh toán ở `payments`. API Admin: `GET/PUT /api/admin/pricing`, `GET /api/admin/invoices`, `POST /api/admin/invoices/:sessionId/confirm`. API khách: `GET /api/customer/billing`, `POST /api/customer/billing/:sessionId/notify`. Phí được tính ở server; số tiền client gửi chỉ để kiểm tra stale UI. Chỉ phiên đã check-out mới thanh toán. Thông báo đã chuyển khoản QR có trạng thái `pending_confirm`; Admin xác nhận mới thành `paid` (không xác minh giao dịch ngân hàng tự động). Hóa đơn đã thu hoặc đang chờ xác nhận giữ nguyên số tiền dù bảng giá sau đó đổi.

Sau khi pull, chạy `npm run migrate` trong `backend` để thêm schema `003_billing.sql` và `004_barriers.sql`, rồi khởi động lại backend.
