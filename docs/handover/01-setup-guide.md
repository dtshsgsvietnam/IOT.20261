# 01. Hướng dẫn Dựng lại Hệ thống (Setup Guide)

> **Hồ sơ bàn giao — Phần 1/6 (Mẫu 5.7.5, IT4735)**  
> Mục tiêu: Cho phép một nhóm khác dựng lại và chạy hoàn chỉnh hệ thống Smart Parking trên máy sạch mà không cần hỏi nhóm phát triển.

---

## 1. Yêu cầu môi trường & Phiên bản đã kiểm chứng

| Thành phần | Phiên bản yêu cầu | Mục đích |
|---|---|---|
| **Node.js & npm** | `>= 20.19` (khuyến nghị `22.x` / `24.x`) | Chạy Backend API, WebSocket và Frontend Vite |
| **Docker Desktop** | Bản mới nhất (có Docker Compose v2) | Chạy PostgreSQL 16 (và Mosquitto nếu không cài trực tiếp) |
| **Eclipse Mosquitto** | `2.0.x` | MQTT Broker trung tâm (cổng TCP `1883`) |
| **Arduino IDE** | `2.3.x` + Board `esp32 by Espressif` | Biên dịch và nạp firmware lên ESP32 DevKit V1 |
| **Thư viện Arduino (4 gói)** | `ESP32Servo` (Kevin Harrington), `LiquidCrystal I2C` (Frank de Brabander), `MFRC522` (GithubCommunity/miguelbalboa — **không** dùng `MFRC522v2`), `PubSubClient` (Nick O'Leary) | Điều khiển ngoại vi & MQTT trên ESP32 |

---

## 2. Cách 1 (Khuyên dùng): Dựng toàn bộ hệ thống bằng 1 lệnh Docker Compose

```powershell
git clone https://github.com/dtshsgsvietnam/IOT.20261.git
cd IOT.20261
Copy-Item .env.example .env
```

Mở `.env`, thay toàn bộ mật khẩu mẫu (tối thiểu **8 ký tự**). Sau đó mở **Docker Desktop** và chạy đúng 1 lệnh:

```powershell
docker compose up -d --build
```

Kiểm tra `docker compose ps` thấy cả 4 dịch vụ (`db`, `broker`, `backend`, `frontend`) ở trạng thái `Up / healthy`, rồi truy cập **`http://localhost:5173`**.
- **Admin:** `admin` / `SEED_ADMIN_PASSWORD` trong `.env`.
- **Khách hàng mẫu:** `demo` / `SEED_CUSTOMER_PASSWORD` trong `.env` (gắn sẵn thẻ `3A AB 26 35`).
- Giả lập MQTT khi chưa cài Mosquitto trên máy: `docker compose exec broker mosquitto_sub -t "parking/#" -v`.
- Dừng hệ thống: `docker compose stop`.

*(Lưu ý: không chạy song song Cách 1 và Cách 2 vì dùng chung cổng `5432`, `1883`, `3000`, `5173`.)*

---

## 3. Cách 2 (Chế độ phát triển): Dựng từng thành phần (Windows PowerShell)

### Bước 1: Sao chép kho mã & tạo tệp cấu hình `.env`

```powershell
git clone https://github.com/dtshsgsvietnam/IOT.20261.git
cd IOT.20261
Copy-Item .env.example .env
```

Mở `.env`, thay toàn bộ mật khẩu mẫu (tối thiểu **8 ký tự**, đảm bảo `POSTGRES_PASSWORD` khớp mật khẩu trong `DATABASE_URL`).

### Bước 2: Khởi chạy PostgreSQL 16 (16 bảng)

Mở Docker Desktop, sau đó chạy:

```powershell
docker compose --env-file .env -f infra/postgres/compose.yml up -d
docker ps
```

Xác nhận container PostgreSQL ở trạng thái `(healthy)`.

### Bước 3: Khởi chạy Mosquitto Broker (Terminal 1)

- **Cách A (Mosquitto cài sẵn trên Windows):**
  ```powershell
  <PATH_TO_MOSQUITTO>\mosquitto.exe -c infra\mosquitto\mosquitto.conf -v
  ```
- **Cách B (Chạy bằng Docker):**
  ```powershell
  docker run -d --name sp-mosquitto -p 1883:1883 -v "${PWD}\infra\mosquitto\mosquitto.conf:/mosquitto/config/mosquitto.conf:ro" eclipse-mosquitto:2
  ```

### Bước 4: Cài đặt, Migrate Schema, Seed & Chạy Backend (Terminal 2)

```powershell
cd backend
npm ci
npm run migrate
npm run seed
npm test
npm start
```

Xác nhận log hiện `Smart Parking API listening on 3000` và `[MQTT] subscribed: ...`. Kiểm tra `http://localhost:3000/api/health` trả `{"status":"ok"}`.

### Bước 5: Cài đặt & Chạy Frontend (Terminal 3)

```powershell
cd frontend
npm ci
npm run dev
```

Mở trình duyệt tại **`http://localhost:5173`**:
- **Admin:** `admin` / `SEED_ADMIN_PASSWORD` trong `.env`.
- **Khách hàng mẫu:** `demo` / `SEED_CUSTOMER_PASSWORD` trong `.env` (gắn sẵn thẻ `3A AB 26 35`).

### Bước 6: Kết nối phần cứng ESP32 thật (tùy chọn khi có sa bàn)

1. Chạy `ipconfig` lấy `IPv4 Address` Wi-Fi của laptop và mở Firewall cổng `1883` (PowerShell Run as Administrator, chạy 1 lần):
   ```powershell
   New-NetFirewallRule -DisplayName "Mosquitto MQTT 1883" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow
   ```
2. Tạo cấu hình mạng cho firmware:
   ```powershell
   Copy-Item firmware\parking_node\config.example.h firmware\parking_node\config.h
   ```
   Điền `WIFI_SSID` / `WIFI_PASSWORD` (**bắt buộc Wi-Fi 2.4 GHz**) và `MQTT_BROKER` bằng IPv4 LAN của laptop.
3. Mở `firmware/parking_node/parking_node.ino` trong Arduino IDE, chọn Board **ESP32 Dev Module**, nạp code và mở Serial Monitor **115200 baud** (`Newline`).

---

## 4. Biên bản Phép thử bàn giao (Mục 5.2.10.d Chương 5)

| Thông tin | Kết quả thực tế |
|---|---|
| Người thực hiện dựng lại *(ngoài nhóm / máy sạch)* | *(Điền họ tên & ngày thử)* |
| Thời gian hoàn thành từ lúc clone tới khi đăng nhập được Web | *(Điền số phút)* |
| Vướng mắc phát sinh trong tài liệu đã được bổ sung | *(Điền các mục đã cập nhật nếu có)* |
| Kết luận nghiệm thu bàn giao | `[ ] Đạt` |
