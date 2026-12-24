# 03. Danh sách Tài sản Thiết bị và Dịch vụ (Asset Inventory — OWASP I8)

> **Hồ sơ bàn giao — Phần 3/6 (Mẫu 5.7.5, IT4735)**

---

## 1. Danh mục Thiết bị Phần cứng

| Mã tài sản / Device ID | Loại thiết bị | Vị trí lắp đặt | Phiên bản Firmware | Thông tin định danh / Cấu hình | Ngày cập nhật |
|---|---|---|---|---|---|
| `esp32-01` | ESP32 DevKit V1 (CH340, 30 chân) | Trung tâm mô hình bãi xe | `v2.0 (PR #9 — 2-way MQTT)` | MAC Wi-Fi: `0c:b8:15:79:2b:b0` | 24/12/2026 |
| `ir-gate-in` | Cảm biến hồng ngoại IR LM393 | Cổng vào (sát thanh chắn) | — | `GPIO32`, active `LOW`, debounce `80 ms` | 23/12/2026 |
| `ir-gate-out` | Cảm biến hồng ngoại IR LM393 | Cổng ra (sát thanh chắn) | — | `GPIO33`, active `LOW`, debounce `80 ms` | 23/12/2026 |
| `ir-slot-1..3` | 3× Cảm biến hồng ngoại IR LM393 | Ô đỗ số 1, 2, 3 | — | `GPIO34`, `GPIO35`, `GPIO27`, debounce `2000 ms` | 23/12/2026 |
| `servo-in`, `servo-out` | 2× Động cơ Servo SG90 | Barie cổng vào & cổng ra | — | `GPIO25`, `GPIO26` (`CLOSED=180°`, `OPEN=90°`) | 23/12/2026 |
| `rfid-rc522-01` | Đầu đọc RFID MFRC522 (13.56 MHz) | Khu vực cổng (dùng chung 2 cổng) | — | SPI (`GPIO5/18/19/23/4`), nguồn `3.3V` | 23/12/2026 |
| `lcd-1602-01` | Màn hình LCD 1602 + I2C | Cổng chính bãi xe | — | I2C `0x27` (`GPIO21/22`), nguồn `5V` | 23/12/2026 |

---

## 2. Danh sách Thẻ RFID Đang Quản lý

| STT | UID Thẻ (Hex) | Chủ sở hữu / Tài khoản gắn | Trạng thái trong Firmware (`ALLOWED_UIDS`) | Trạng thái trên DB (`rfid_cards`) | Mục đích demo |
|---|---|---|---|---|---|
| 1 | `3A AB 26 35` | Khách hàng mẫu (`demo`) | Hợp lệ | Đang hoạt động (`locked = false`) | Test luồng vào/ra & thanh toán QR |
| 2 | `FA 12 ED 9E` | Khách thêm trên web Admin | Hợp lệ | Đang hoạt động | Test nhiều xe cùng vào bãi |
| 3 | `A7 3E ED 9E` | Khách thêm trên web Admin | Hợp lệ | Đang hoạt động | Test nhiều xe, bãi đầy (`full`) |
| 4 | `AE 37 EC 9E` | Không gắn tài khoản | Không có trong danh sách | Không có | Test từ chối `unknown_card` |

---

## 3. Danh sách Dịch vụ Phần mềm & Cổng Mạng

| Dịch vụ | Công nghệ / Phiên bản | Địa chỉ Bind | Cổng mạng | Ghi chú vận hành |
|---|---|---|---|---|
| **Database** | PostgreSQL `16-alpine` (Docker) | `127.0.0.1` *(chỉ nội bộ)* | `5432/TCP` | 16 bảng (`001`→`004`), lưu dữ liệu lâu dài tại volume `parking_pgdata` |
| **MQTT Broker** | Eclipse Mosquitto `2.x` | `0.0.0.0` *(mạng LAN demo)* | `1883/TCP` | Cần mở Firewall Inbound TCP `1883` cho ESP32 |
| **Backend API + WS** | Node.js + Express 5 + `ws` | `0.0.0.0` | `3000/TCP` | 28 REST endpoints + WebSocket `/ws?token=...` |
| **Frontend Web** | React 18 + Vite / Nginx 1.27 (Docker) | `0.0.0.0` (Docker) / `localhost` (dev) | `5173/TCP` | Proxy sẵn `/api` và `/ws` về cổng `3000` |
