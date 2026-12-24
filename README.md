# Smart Parking – IoT-Based Smart Parking System

> **Tài liệu nhanh:** [Hướng dẫn chạy toàn hệ thống](#11-hướng-dẫn-cài-đặt-và-chạy-thử-toàn-hệ-thống) · [Backend](backend/README.md) · [Frontend](frontend/README.md) · [Hợp đồng MQTT](docs/mqtt-topics.md) · [Mosquitto Broker](infra/mosquitto/README.md) · [Kiểm thử](docs/testing/test-plan-and-results.md) · [Hồ sơ bàn giao](docs/handover/01-setup-guide.md)

## 1. Giới thiệu

**Smart Parking** là mô hình bãi đỗ xe thông minh ứng dụng IoT (Đồ án học phần **IT4735 — IoT và Ứng dụng**, Nhóm Tulip), hướng tới việc tự động hóa quá trình giám sát ô đỗ, kiểm soát xe vào/ra bằng RFID, điều khiển barie hai chiều và quản lý phí gửi xe theo thời gian thực.

Các chức năng chính đã hoàn thiện của hệ thống:

- Theo dõi trạng thái **trống / có xe / không xác định** (`FREE` / `OCCUPIED` / `UNKNOWN`) của từng ô đỗ có chống nhiễu.
- Quản lý xe **vào / ra** tự động bằng thẻ RFID RC522, lưu trạng thái thẻ bền vững trên Flash NVS của ESP32.
- Điều khiển **2 barrier tự động và từ xa qua Web** (MQTT hai chiều có ACK, chống kẹt khi IR phát hiện vật cản).
- Hiển thị số chỗ còn trống và thông báo trạng thái tại chỗ trên màn hình LCD 1602.
- Đồng bộ dữ liệu thời gian thực lên trình duyệt qua **WebSocket (`/ws`)** có xác thực và cô lập theo vai trò.
- Cung cấp giao diện web **Admin** (5 màn hình) và **Khách hàng** (4 màn hình), tích hợp **tính phí gửi xe & thanh toán QR** lưu trên PostgreSQL.
- Lưu lịch sử các phiên gửi xe, lượt qua cổng, log quét thẻ và quản lý danh sách khách hàng/thẻ RFID.
- Theo dõi trạng thái kết nối của thiết bị IoT (`ONLINE` / `OFFLINE` qua MQTT Last Will & timeout 45s).

---

## 2. Ý tưởng hệ thống

Hệ thống được chia thành ba khu vực chính.

### 2.1. Khu vực cổng vào / ra

Tại cổng sử dụng:

- **RFID Reader** để đọc thẻ gửi xe.
- **Cảm biến IR** để phát hiện xe và xác định xe đã đi qua cổng.
- **Cảm biến IR an toàn** để phát hiện vật cản trong vùng hoạt động của barrier.
- **Barrier** để kiểm soát xe vào / ra.
- **LCD** để hiển thị số chỗ còn trống và thông báo trạng thái.

Khi xe vào, hệ thống kiểm tra thẻ RFID và số chỗ còn trống. Nếu điều kiện hợp lệ, barrier được mở và hệ thống ghi nhận một phiên gửi xe.

Khi xe ra, hệ thống kiểm tra phiên gửi xe tương ứng với thẻ RFID. Nếu hợp lệ, barrier được mở và phiên gửi xe được kết thúc sau khi xe đi qua cổng.

---

### 2.2. Khu vực ô đỗ

Mỗi ô đỗ sử dụng cảm biến IR để xác định trạng thái:

- `FREE`: ô đang trống.
- `OCCUPIED`: ô đang có xe.
- `UNKNOWN`: không xác định được trạng thái.

Khi trạng thái ô đỗ thay đổi, thiết bị IoT xử lý và gửi thông tin về hệ thống trung tâm.

---

### 2.3. Máy chủ và giao diện web

Máy chủ tiếp nhận dữ liệu từ thiết bị IoT và quản lý:

- trạng thái các ô đỗ;
- số chỗ còn trống;
- số xe đang có trong bãi;
- các phiên gửi xe;
- lịch sử xe vào / ra;
- trạng thái hoạt động của thiết bị.

#### Giao diện khách hàng

Khách hàng có thể:

- xem tổng số chỗ;
- xem số chỗ còn trống;
- xem trạng thái từng ô đỗ.

#### Giao diện nhân viên quản lý

Nhân viên có thể:

- theo dõi trạng thái toàn bãi;
- xem số xe đang gửi;
- theo dõi các phiên gửi xe;
- tra cứu lịch sử xe vào / ra;
- theo dõi trạng thái kết nối của thiết bị;
- nhận cảnh báo khi thiết bị mất kết nối.

---

## 3. Kiến trúc tổng quát

```text
Cảm biến IR ───────┐
                   │
RFID Reader ───────┼────> Thiết bị IoT
                   │          │
                   │          ├────> Barrier
                   │          │
                   │          └────> LCD
                   │
                   └───────────────> Wi-Fi / Internet
                                         │
                                         v
                                      Server
                                         │
                              ┌──────────┴──────────┐
                              │                     │
                              v                     v
                           Database              Web App
```

Luồng dữ liệu chính:

```text
Cảm biến / RFID
       ↓
Thiết bị IoT
       ↓
Wi-Fi / Internet
       ↓
Server
       ↓
Database + Web App
```

Ngoài việc gửi dữ liệu lên server, hệ thống cũng hỗ trợ truyền dữ liệu theo chiều ngược lại để gửi lệnh điều khiển xuống thiết bị IoT.

---

## 4. Ví dụ luồng xe vào

```text
Xe tới cổng
    ↓
Quét thẻ RFID
    ↓
Kiểm tra thẻ
    ↓
Kiểm tra số chỗ còn trống
    ↓
Thẻ hợp lệ và còn chỗ?
    │
    ├── Có
    │    ↓
    │  Mở barrier
    │    ↓
    │  Xe đi qua cổng
    │    ↓
    │  Cảm biến xác nhận xe đã qua
    │    ↓
    │  Ghi nhận thời gian vào
    │    ↓
    │  Cập nhật trạng thái hệ thống
    │
    └── Không
         ↓
       Không mở barrier
         ↓
       Hiển thị thông báo
```

---

## 5. Dữ liệu IoT

Hệ thống sử dụng bốn nhóm dữ liệu chính.

### Metadata

Thông tin mô tả thiết bị:

- Device ID.
- Vị trí lắp đặt.
- Loại thiết bị.
- Danh sách cảm biến.
- Danh sách các ô đỗ mà thiết bị quản lý.
- Phiên bản phần cứng / phần mềm.

### Telemetry

Các dữ liệu và sự kiện phát sinh theo thời gian:

- tín hiệu cảm biến IR;
- thời điểm thay đổi trạng thái ô đỗ;
- sự kiện xe vào / ra;
- UID của thẻ RFID;
- thời điểm quét RFID.

### State

Trạng thái hiện tại của hệ thống:

- trạng thái từng ô đỗ;
- số chỗ còn trống;
- số xe đang có trong bãi;
- trạng thái barrier;
- trạng thái kết nối của thiết bị;
- thời điểm cập nhật gần nhất.

### Commands

Một số lệnh có thể được server gửi xuống thiết bị:

```text
OPEN_GATE
CLOSE_GATE
ENABLE_ENTRY
DISABLE_ENTRY
SET_REPORT_INTERVAL
REQUEST_STATUS
RESTART_DEVICE
```

---

## 6. Công nghệ truyền thông

Trong phiên bản hiện tại, hệ thống dự kiến sử dụng **Wi-Fi** để kết nối thiết bị IoT với máy chủ.

Wi-Fi phù hợp vì:

- Bãi đỗ xe có phạm vi tương đối giới hạn.
- Có thể bố trí router hoặc access point.
- Hệ thống có nguồn điện cố định.
- Dữ liệu cần được cập nhật nhanh lên giao diện web.
- Hệ thống cần truyền dữ liệu hai chiều giữa thiết bị và server.
- Không cần triển khai thêm gateway chuyên dụng.

---

## 7. Phạm vi phiên bản hiện tại

Các chức năng đã triển khai và tích hợp đầu cuối (End-to-End):

- [x] Phát hiện trạng thái từng ô đỗ (3 cảm biến IR, debounce 2 giây).
- [x] Đọc thẻ RFID RC522 tại cổng (dùng chung 1 đầu đọc cho 2 cổng, lưu trạng thái thẻ trên NVS).
- [x] Quản lý xe vào & xe ra tự động qua 2 cổng độc lập.
- [x] Điều khiển barrier tự động tại biên và **điều khiển barrier từ xa qua Web** (MQTT 2 chiều + ACK).
- [x] Phát hiện vật cản an toàn tại barrier (không hạ cần / từ chối lệnh đóng `obstacle` khi có xe).
- [x] Hiển thị số chỗ còn trống và thông báo trạng thái trên LCD 1602 I2C.
- [x] Gửi dữ liệu hai chiều qua MQTT (Mosquitto) và đẩy cập nhật thời gian thực qua **WebSocket (`/ws`)**.
- [x] Giao diện web React cho **Khách hàng** và **Admin** có phân quyền RBAC.
- [x] Lưu lịch sử phiên gửi xe, lượt qua cổng, log quét thẻ trên PostgreSQL (14 bảng).
- [x] Tính phí gửi xe theo cấu hình bảng giá và quy trình **thanh toán QR realtime** (Admin xác nhận).
- [x] Theo dõi trạng thái kết nối thiết bị (`ONLINE` / `OFFLINE` qua Last Will + cảnh báo `UNKNOWN`).

**Giới hạn phạm vi hiện tại:**

- Danh sách thẻ hợp lệ (`ALLOWED_UIDS`) lưu cố định trong firmware ESP32; thêm/khóa thẻ trên Web chưa đẩy xuống cổng.
- Thanh toán QR xác nhận thủ công bởi Admin (`pending_confirm` → `paid`), chưa nối webhook ngân hàng.
- Broker Mosquitto chạy cổng `1883` anonymous trong mạng LAN demo (khi triển khai thực tế nâng cấp lên MQTTS `8883` + mTLS).

---

## 8. Hướng phát triển

Sau khi hoàn thiện phiên bản đồ án, hệ thống có thể mở rộng thêm:

- Bật mã hóa kênh truyền **MQTTS (cổng 8883)** với CA nội bộ và xác thực hai chiều (mTLS) cho từng ESP32.
- Đồng bộ danh sách thẻ RFID (thêm/khóa/mở khóa) từ Web xuống thiết bị qua MQTT.
- Nhận diện biển số bằng camera (ANPR) liên kết với phiên gửi xe.
- Tích hợp webhook ngân hàng tự động xác nhận thanh toán VietQR và mở cổng ra.
- Mở rộng nhiều khu vực / nhiều tầng (thêm node `esp32-02...` theo hợp đồng MQTT sẵn có) và dùng cảm biến địa từ cho bãi ngoài trời.

---

## 9. Cấu trúc repository

```text
IOT.20261/
├── README.md                              # Tổng quan hệ thống & hướng dẫn chạy
├── docker-compose.yml                     # Dựng toàn bộ 4 dịch vụ (DB, Broker, Backend, Frontend) bằng 1 lệnh
├── .env.example                           # Mẫu cấu hình biến môi trường (không commit .env)
├── firmware/
│   ├── parking_node/                      # Firmware ESP32 (RFID, 5 IR, 2 Servo, LCD, MQTT 2 chiều, NVS)
│   └── wokwi/                             # Sơ đồ mô phỏng & kịch bản kiểm thử tự động Wokwi
├── backend/
│   ├── sql/                               # 4 migration schema PostgreSQL (14 bảng)
│   ├── src/                               # Express API (25 endpoints), MQTT client, WebSocket /ws, Billing
│   ├── scripts/                           # Script kiểm thử tự động hệ thống & giao diện (Playwright)
│   └── test/                              # 4 bộ unit test (Node test runner)
├── frontend/
│   └── src/                               # Ứng dụng React + Vite (5 trang Admin, 4 trang Customer)
├── infra/
│   ├── mosquitto/                         # Cấu hình Mosquitto 2.x cho LAN
│   └── postgres/                          # Docker Compose PostgreSQL 16 riêng cho chế độ dev
└── docs/
    ├── mqtt-topics.md                     # Hợp đồng MQTT 2 chiều (8 nhóm topic)
    ├── check_point_1/                     # Báo cáo tiến độ Checkpoint 1
    ├── postman/                           # Bộ sưu tập kiểm thử Postman (25 API, 29 requests)
    ├── testing/                           # Kế hoạch & biên bản kiểm thử FR/NFR, 4 kịch bản bất lợi, vận hành thử
    └── handover/                          # Hồ sơ bàn giao (6 phần) & Hồ sơ an toàn thông tin 12 mục
```

---

## 10. Trạng thái dự án

Dự án đã **hoàn thiện tích hợp toàn hệ thống (End-to-End)** gồm Firmware ESP32, Mosquitto Broker, Backend Node.js/Express + WebSocket + PostgreSQL và Frontend React (tính tới PR #9), đang trong giai đoạn **kiểm thử nghiệm thu, vận hành thử và hoàn thiện hồ sơ bàn giao bảo vệ cuối kỳ**.

---

## 11. Hướng dẫn cài đặt và chạy thử toàn hệ thống

### 11.1. Yêu cầu môi trường

- **Node.js 20.19+** (khuyến nghị Node 22/24) và `npm`.
- **Docker Desktop** (để chạy PostgreSQL, và có thể dùng chạy Mosquitto nếu chưa cài sẵn).
- **Eclipse Mosquitto 2.x** (cài trực tiếp trên máy hoặc chạy bằng Docker).
- **Arduino IDE** (chỉ cần khi nạp firmware lên ESP32 thật).

---

### 11.2. Cách 1 (Khuyên dùng): Chạy toàn bộ hệ thống bằng 1 lệnh Docker Compose

Phù hợp cho demo, nghiệm thu và bàn giao (chỉ cần **Docker Desktop**, không cần cài Node.js hay Mosquitto trên máy):

1. Tạo file `.env` từ mẫu và đổi toàn bộ mật khẩu (tối thiểu 8 ký tự):
   ```powershell
   Copy-Item .env.example .env
   ```
2. Khởi chạy đồng thời **PostgreSQL 16 + Mosquitto 2 + Backend (tự migrate & seed) + Frontend Nginx**:
   ```powershell
   docker compose up -d --build
   ```
3. Mở trình duyệt tại **`http://localhost:5173`** (`admin` / `demo` dùng mật khẩu trong `.env`).
   - Xem log realtime: `docker compose logs -f broker backend`
   - Giả lập bản tin MQTT không cần cài Mosquitto: `docker compose exec broker mosquitto_pub -h 127.0.0.1 -t "parking/..." -m "..."`
   - Dừng hệ thống (giữ dữ liệu DB): `docker compose stop` (hoặc `docker compose down` để gỡ container).

*(Lưu ý: không chạy đồng thời Cách 1 và Cách 2 vì dùng chung các cổng `5432`, `1883`, `3000`, `5173`. Nếu trước đó đã bật Postgres riêng bằng `infra/postgres/compose.yml`, hãy chạy `docker compose -f infra/postgres/compose.yml stop` trước.)*

---

### 11.3. Cách 2 (Phát triển / Hot Reload): Chạy từng thành phần (Windows PowerShell)

Thực hiện lần lượt từ thư mục gốc repository:

#### Bước 1: Tạo file cấu hình `.env`

```powershell
Copy-Item .env.example .env
```

Mở `.env` và sửa toàn bộ mật khẩu mẫu (tối thiểu **8 ký tự**; giữ `POSTGRES_PASSWORD` khớp với mật khẩu trong `DATABASE_URL`):

```env
POSTGRES_PASSWORD=your-db-password
POSTGRES_PORT=5432
DATABASE_URL=postgresql://parking:your-db-password@localhost:5432/smart_parking
PORT=3000
CORS_ORIGIN=http://localhost:5173
TOKEN_HOURS=12
SEED_ADMIN_PASSWORD=your-admin-password
SEED_CUSTOMER_PASSWORD=your-customer-password
DEFAULT_CUSTOMER_PASSWORD=your-temp-password

MQTT_ENABLED=true
MQTT_URL=mqtt://127.0.0.1:1883
MQTT_TOPIC_PREFIX=parking
MQTT_DEVICE_ID=esp32-01
MQTT_USER=
MQTT_PASSWORD=
```

*(Nếu chỉ muốn chạy thử Web + DB mà chưa cần MQTT, đặt `MQTT_ENABLED=false` và bỏ qua Bước 3.)*

#### Bước 2: Chạy PostgreSQL

Mở **Docker Desktop**, sau đó chạy:

```powershell
docker compose --env-file .env -f infra/postgres/compose.yml up -d
```

Kiểm tra `docker ps` thấy container PostgreSQL ở trạng thái `(healthy)`.

#### Bước 3: Chạy Mosquitto Broker (Terminal 1 — giữ cửa sổ mở)

- **Cách A (dùng Mosquitto cài trên máy):** thay `<PATH_TO_MOSQUITTO>` bằng thư mục cài đặt trên máy bạn (ví dụ `C:\Program Files\mosquitto` hoặc `D:\mosquitto`):

  ```powershell
  <PATH_TO_MOSQUITTO>\mosquitto.exe -c infra\mosquitto\mosquitto.conf -v
  ```

  *(Lưu ý: không nháy đúp `mosquitto.exe` trực tiếp vì cần truyền `-c infra\mosquitto\mosquitto.conf`. Nếu báo trùng cổng `1883`, mở PowerShell **Run as Administrator** chạy `net stop mosquitto` rồi chạy lại.)*

- **Cách B (chạy bằng Docker nếu máy chưa cài Mosquitto):**

  ```powershell
  docker run -d --name sp-mosquitto -p 1883:1883 -v "${PWD}\infra\mosquitto\mosquitto.conf:/mosquitto/config/mosquitto.conf:ro" eclipse-mosquitto:2
  ```

#### Bước 4: Cài đặt và chạy Backend (Terminal 2 — giữ cửa sổ mở)

```powershell
cd backend
npm ci
npm run migrate
npm run seed
npm test
npm start
```

Thành công khi thấy `Smart Parking API listening on 3000` (và `[MQTT] subscribed: ...` nếu bật MQTT). Kiểm tra nhanh tại `http://localhost:3000/api/health` → trả `{"status":"ok"}`.

#### Bước 5: Cài đặt và chạy Frontend (Terminal 3 — giữ cửa sổ mở)

```powershell
cd frontend
npm ci
npm run dev
```

Mở trình duyệt tại **`http://localhost:5173`**:

- **Tài khoản Admin:** `admin` / mật khẩu `SEED_ADMIN_PASSWORD` trong `.env`.
- **Tài khoản Khách hàng mẫu:** `demo` / mật khẩu `SEED_CUSTOMER_PASSWORD` trong `.env` *(gắn sẵn thẻ RFID mẫu `3A AB 26 35`)*.

*(Lưu ý: `npm run seed` chỉ đặt mật khẩu khi tạo tài khoản lần đầu; chạy lại `seed` sẽ không ghi đè mật khẩu cũ.)*

---

### 11.4. Kiểm thử nhanh luồng MQTT (không cần phần cứng)

Mở Terminal 4 và gửi bản tin giả lập ESP32 (thay `mosquitto_pub.exe` bằng `docker exec sp-mosquitto mosquitto_pub` nếu chạy Mosquitto bằng Docker):

```powershell
# Giả lập ESP32 online, ô 1 có xe, thẻ 3A AB 26 35 đi vào bãi
mosquitto_pub -h 127.0.0.1 -r -t "parking/device/esp32-01/status" -m "online"
mosquitto_pub -h 127.0.0.1 -r -t "parking/slot/1/state" -m '{\"slot\":1,\"state\":\"occupied\",\"device\":\"esp32-01\",\"uptime\":10}'
mosquitto_pub -h 127.0.0.1 -r -t "parking/slot/2/state" -m '{\"slot\":2,\"state\":\"free\",\"device\":\"esp32-01\",\"uptime\":10}'
mosquitto_pub -h 127.0.0.1 -r -t "parking/slot/3/state" -m '{\"slot\":3,\"state\":\"free\",\"device\":\"esp32-01\",\"uptime\":10}'
mosquitto_pub -h 127.0.0.1 -t "parking/access/event" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"result\":\"granted\",\"reason\":\"ok\",\"device\":\"esp32-01\",\"uptime\":11}'
mosquitto_pub -h 127.0.0.1 -t "parking/access/passed" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"device\":\"esp32-01\",\"uptime\":14}'
mosquitto_pub -h 127.0.0.1 -r -t "parking/lot/summary" -m '{\"capacity\":3,\"inside\":1,\"free\":2,\"full\":false,\"device\":\"esp32-01\",\"uptime\":14}'
```

Kiểm tra trên web (cập nhật tức thì qua **WebSocket `/ws`**, fallback polling 8 giây):
- Trang **Trạng thái bãi đỗ**: badge chuyển `● ESP32 Online (MQTT)`, còn nhận `2 / 3`, ô 1 đỏ, ô 2–3 xanh, log quét thẻ có `3A AB 26 35`, hỗ trợ bấm **Mở / Đóng barie từ xa**.
- Trang **Trạng thái phần cứng**: `esp32-01` hiển thị `● ONLINE` kèm summary `1/3` và trạng thái thực của 2 barie.
- Trang **Lịch sử ra/vào**: mở phiên mới cho thẻ `3A AB 26 35` (khi xe ra tự động tạo hóa đơn trên trang **Thanh toán**).

Giả lập **ESP32 mất kết nối (Last Will)**:

```powershell
mosquitto_pub -h 127.0.0.1 -r -t "parking/device/esp32-01/status" -m "offline"
```

→ Web hiện cảnh báo `OFFLINE`, 3 ô chuyển `UNKNOWN`, số chỗ trống còn nhận hiện `—`.

---

### 11.5. Kiểm thử trên phần cứng ESP32 thật

1. **Lấy IP LAN của máy chạy Mosquitto & mở Firewall cổng `1883`:**
   - Chạy `ipconfig` để lấy `IPv4 Address` Wi-Fi của laptop (ví dụ `192.168.1.10`; **không** dùng `localhost` hay `127.0.0.1` cho ESP32).
   - Mở Windows Firewall cho cổng TCP `1883` (PowerShell **Run as Administrator**, chạy 1 lần):

     ```powershell
     New-NetFirewallRule -DisplayName "Mosquitto MQTT 1883" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow
     ```

2. **Tạo file cấu hình `firmware/parking_node/config.h`:**

   ```powershell
   Copy-Item firmware\parking_node\config.example.h firmware\parking_node\config.h
   ```

   Mở `firmware/parking_node/config.h` điền `WIFI_SSID` / `WIFI_PASSWORD` (**bắt buộc Wi-Fi 2.4 GHz**, cùng mạng LAN với laptop) và `MQTT_BROKER` bằng IP LAN vừa lấy. Giữ nguyên `MQTT_PORT 1883`, `DEVICE_ID "esp32-01"`, `MQTT_TOPIC_PREFIX "parking"`. *(File `config.h` đã được gitignore.)*

3. **Cài thư viện & nạp firmware (Arduino IDE):**
   - Board: **ESP32 Dev Module**; Serial Monitor: **115200 baud** (`Newline`).
   - Cài 4 thư viện: `ESP32Servo`, `LiquidCrystal I2C` (Frank de Brabander), `MFRC522` (GithubCommunity/miguelbalboa — **không** dùng `MFRC522v2`), `PubSubClient`.
   - Mở `firmware/parking_node/parking_node.ino` và Upload. *(Lưu ý đấu dây: **RC522 cấp nguồn 3.3V, không cắm 5V**; sơ đồ chân nằm ở đầu file `.ino`.)*

4. **Khớp UID thẻ RFID thật:**
   - Quẹt thẻ lên RC522, đọc UID trên Serial Monitor (dạng `3A AB 26 35`), cập nhật vào `ALLOWED_UIDS[]` trong `firmware/parking_node/parking_node.ino` (hoặc dùng lệnh `a` trên Serial để thêm thẻ tạm 15 giây) và cập nhật cùng UID đó cho khách hàng trên web Admin → **Khách hàng**.

5. **Kiểm thử thực tế:**
   - Che cảm biến IR ô đỗ liên tục **> 2 giây** → ô trên web đổi `Có xe`; bỏ ra > 2 giây → đổi `Trống`.
   - Che IR cổng vào + quẹt thẻ hợp lệ → barie mở → bỏ che IR cổng vào → barie tự đóng sau 1.5s và web mở phiên mới.
   - Che IR cổng ra + quẹt lại thẻ → barie mở → bỏ che IR cổng ra → web đóng phiên.
   - Rút nguồn ESP32 → sau ~22 giây broker tự phát `offline` (Last Will) → web báo mất kết nối và chuyển 3 ô sang `UNKNOWN`.
   - Các lệnh nhanh trên Serial Monitor: `s` (xem trạng thái), `l` (xem danh sách thẻ), `x` (reset toàn bộ thẻ về ngoài bãi), `v` / `r` (mở tay cổng vào / ra), `a` (thêm thẻ tạm).

---

### 11.6. Dừng hệ thống

- Nhấn `Ctrl + C` ở các cửa sổ đang chạy Mosquitto, Backend và Frontend.
- Dừng container PostgreSQL (giữ lại dữ liệu):

  ```powershell
  docker compose --env-file .env -f infra/postgres/compose.yml stop
  ```
