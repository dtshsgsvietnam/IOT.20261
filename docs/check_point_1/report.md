# THIẾT KẾ VÀ XÂY DỰNG MÔ HÌNH BÃI ĐỖ XE THÔNG MINH (SMART PARKING)

**Báo cáo tiến độ dự án lần 1 (Project Checkpoint 1)**
Học phần IT4735 — IoT và Ứng dụng

---

## 1. Giới thiệu dự án

| | |
|---|---|
| **Tên đề tài** | Thiết kế và xây dựng mô hình bãi đỗ xe thông minh (Smart Parking) |
| **Tên nhóm** | Tulip |
| **Kho mã nguồn** | https://github.com/dtshsgsvietnam/IOT.20261 |

**Thành viên**

| STT | Họ và tên | MSSV |
|---|---|---|
| 1 | Hoàng Gia Huy | 202400047 |
| 2 | Đinh Thái Sơn | 202416746 |
| 3 | Vũ Hoàng Tuấn | 202400080 |
| 4 | Đoàn Đức Mạnh | 202400058 |

---

## 2. Vấn đề và đối tượng người dùng

**Vấn đề**

- Tài xế phải đi vòng quanh bãi để tìm chỗ trống, gây mất thời gian và ùn tắc trong bãi.
- Thông tin "còn bao nhiêu chỗ" thường không có hoặc không chính xác.
- Quản lý xe vào/ra thủ công (vé giấy, ghi chép tay) tốn nhân lực và dễ sai sót.

**Đối tượng người dùng**

| Người dùng | Nhu cầu | Hệ thống đáp ứng |
|---|---|---|
| Tài xế | Biết còn chỗ trước khi vào bãi | Hiển thị số chỗ trống trên LCD tại cổng và trên web |
| Nhân viên quản lý | Theo dõi toàn bãi mà không cần đi kiểm tra | Dashboard trạng thái từng ô theo thời gian thực, lịch sử xe vào/ra, cảnh báo khi thiết bị mất kết nối |

**Giải pháp:** dùng cảm biến tại từng ô đỗ và cổng để tự động xác định trạng thái bãi,
gửi dữ liệu về máy chủ và hiển thị theo thời gian thực cho cả hai nhóm người dùng.

---

## 3. Yêu cầu hệ thống

### 3.1. Yêu cầu chức năng

| Mã | Yêu cầu | Trạng thái |
|---|---|---|
| FR1 | Phát hiện trạng thái **trống / có xe** của từng ô đỗ (3 ô) | Đã xong |
| FR2 | Phát hiện xe đi qua **cổng vào** và **cổng ra** | Đã xong |
| FR3 | Gửi trạng thái ô đỗ, sự kiện cổng và số chỗ trống lên server qua MQTT | Đã xong |
| FR4 | Hiển thị số chỗ trống tại bãi trên LCD | Có code, chưa lắp phần cứng |
| FR5 | Web hiển thị sơ đồ ô đỗ và số chỗ trống theo thời gian thực | Đang làm |
| FR6 | Lưu lịch sử thay đổi trạng thái ô đỗ và xe vào/ra | Đang làm |
| FR7 | Theo dõi trạng thái kết nối của thiết bị, cảnh báo khi thiết bị mất kết nối | Thiết bị đã hỗ trợ, chưa có giao diện |
| FR8 | Xác thực xe vào/ra bằng thẻ RFID và điều khiển barrier | Giai đoạn sau |

### 3.2. Yêu cầu phi chức năng

| Mã | Loại | Yêu cầu |
|---|---|---|
| NFR1 | Thời gian thực | Trạng thái ô đỗ cập nhật lên giao diện trong vòng **2 giây** kể từ khi thiết bị xác nhận thay đổi |
| NFR2 | Chống nhiễu | Không đổi trạng thái ô khi vật cản xuất hiện dưới **0,9 giây** (người đi ngang, xe đang lùi) |
| NFR3 | Tin cậy | Mất Wi-Fi hoặc mất server thì thiết bị **vẫn đọc cảm biến và hiển thị LCD**; tự kết nối lại và gửi lại toàn bộ trạng thái |
| NFR4 | Giám sát | Phát hiện thiết bị mất kết nối trong vòng **30 giây**, phân biệt được "ô trống" với "cảm biến hỏng" |
| NFR5 | Dễ sử dụng | Giao diện web chạy trên trình duyệt (máy tính và điện thoại), không cần cài đặt |
| NFR6 | Bảo mật | Mật khẩu Wi-Fi và cơ sở dữ liệu không đưa lên kho mã nguồn; broker chỉ hoạt động trong mạng nội bộ |

---

## 4. Sơ đồ kiến trúc 4 lớp

```text
┌──────────────────────────────────────────────────────────────┐
│ LỚP 1 — THIẾT BỊ                                             │
│   5× cảm biến IR (3 ô đỗ + cổng vào + cổng ra)               │
│   LCD 16x2, 2× servo barrier                                 │
└──────────────────────────────────────────────────────────────┘
          │ GPIO digital (IR) · I2C (LCD) · PWM (servo)
          ▼
┌──────────────────────────────────────────────────────────────┐
│ LỚP 2 — GATEWAY (tích hợp trong ESP32)                       │
│   ESP32 DevKit V1: đọc cảm biến, chống nhiễu, đóng gói JSON  │
└──────────────────────────────────────────────────────────────┘
          │ Wi-Fi 2.4 GHz (802.11n) · TCP/IP · MQTT 3.1.1 (cổng 1883)
          ▼
┌──────────────────────────────────────────────────────────────┐
│ LỚP 3 — SERVER                                               │
│   Mosquitto (MQTT broker) ──MQTT──► Backend Node.js          │
│                                        │ SQL qua TCP (5432)  │
│                                        ▼                     │
│                                    PostgreSQL                │
└──────────────────────────────────────────────────────────────┘
          │ HTTP REST (truy vấn lịch sử) · WebSocket (đẩy realtime)
          ▼
┌──────────────────────────────────────────────────────────────┐
│ LỚP 4 — ỨNG DỤNG                                             │
│   Web dashboard: giao diện tài xế + giao diện nhân viên      │
└──────────────────────────────────────────────────────────────┘
```

### Giao thức từng chặng

| Chặng | Giao thức | Lý do |
|---|---|---|
| Thiết bị → Gateway | GPIO digital (IR), I2C (LCD), PWM (servo) | Cảm biến IR chỉ trả mức HIGH/LOW; nối dây trực tiếp vào ESP32, không cần giao thức phức tạp |
| Gateway → Server | Wi-Fi + MQTT | Gửi theo **sự kiện** khi trạng thái thay đổi, giữ kết nối liên tục, gói tin nhỏ; hỗ trợ gửi lệnh ngược xuống thiết bị (barrier) |
| Trong Server | MQTT (broker → backend), SQL/TCP (backend → PostgreSQL) | Backend subscribe broker để nhận dữ liệu, lưu vào database |
| Server → Ứng dụng | HTTP REST + WebSocket | REST cho dữ liệu tra cứu (lịch sử); WebSocket để server **chủ động đẩy** thay đổi, giao diện đổi màu ngay không cần tải lại |

**Ghi chú thiết kế:** ESP32 vừa là thiết bị đọc cảm biến vừa đóng vai trò gateway
(chuyển tín hiệu điện từ cảm biến thành gói tin MQTT trên mạng IP), vì đã có sẵn Wi-Fi và TCP/IP.
Gateway riêng (ví dụ Raspberry Pi) chỉ cần khi cảm biến dùng giao thức không có IP như Zigbee, LoRa, BLE.
Với quy mô 1 bãi nhỏ, thêm gateway riêng chỉ làm tăng chi phí và điểm hỏng mà không mang lại lợi ích.

---

## 5. Danh sách thiết bị và chi phí

| STT | Thiết bị / Linh kiện | SL | Vai trò trong mô hình |
|---|---|---|---|
| 1 | ESP32 Wi-Fi + Bluetooth CH340 | 1 | Vi điều khiển trung tâm: đọc cảm biến, xử lý logic, điều khiển Servo/LCD và kết nối MQTT qua Wi-Fi tới Server |
| 2 | Module cảm biến hồng ngoại IR | 5 | 3 cảm biến phát hiện xe tại từng ô đỗ; 2 cảm biến phát hiện xe tại cổng vào và cổng ra |
| 3 | Động cơ Servo SG90 | 2 | Đóng/mở thanh chắn barrier tại cổng vào và cổng ra bằng xung PWM từ ESP32 (hiện mới chạy thử bằng lệnh, chưa tự động) |
| 4 | Màn hình LCD 1602 + Module I2C | 1 | Hiển thị tại bãi: số chỗ trống, trạng thái từng ô, trạng thái cảm biến cổng và kết nối Wi-Fi/MQTT |
| 5 | Breadboard, dây cắm, điện trở | 1 bộ | Kết nối nguồn và tín hiệu giữa các module; điện trở kéo lên cho 2 chân GPIO34/35 không có pull-up nội |

**Ước tính chi phí hiện tại: 450.000 VNĐ** (linh kiện phổ biến, chi phí thấp, dễ thay thế và mở rộng).

**Lợi ích dự kiến**

- Tài xế biết ngay số chỗ trống, không phải đi vòng tìm chỗ.
- Nhân viên giám sát toàn bãi từ xa, giảm công kiểm tra thủ công.
- Phát hiện thiết bị hỏng hoặc mất kết nối, tránh hiển thị sai trạng thái bãi.
- Chi phí thấp, dễ nhân rộng: thêm ô đỗ chỉ cần thêm cảm biến IR, không phải đổi kiến trúc.

---

## 6. Lựa chọn công nghệ

| Hạng mục | Lựa chọn | Phương án khác | Lý do chọn |
|---|---|---|---|
| Firmware | Arduino (C++) trên ESP32 | ESP-IDF, MicroPython | Nhiều thư viện và tài liệu, dễ học; đủ cho bài toán đọc cảm biến và gửi MQTT |
| Giao thức truyền thông | **MQTT** | HTTP | Dữ liệu bãi xe là **sự kiện** (chỉ gửi khi có thay đổi), không cần hỏi định kỳ. MQTT giữ kết nối sẵn, header chỉ 2 byte, hỗ trợ gửi lệnh ngược xuống thiết bị (barrier) và có sẵn **Last Will** để phát hiện thiết bị mất kết nối |
| MQTT broker | **Mosquitto** (tự cài) | HiveMQ Cloud, AWS IoT | Miễn phí, nhẹ, chạy ngay trên laptop; không phụ thuộc Internet và giới hạn của gói cloud miễn phí |
| Cơ sở dữ liệu | **PostgreSQL** | InfluxDB, MongoDB | Dữ liệu là các **sự kiện rời rạc** (xe vào, xe ra, ô đổi trạng thái), không phải chuỗi đo liên tục, nên không cần cơ sở dữ liệu chuỗi thời gian. Dữ liệu có quan hệ rõ (thiết bị – ô đỗ – sự kiện), phù hợp SQL |
| Backend | **Node.js + Express** | Python + FastAPI | Backend chủ yếu chờ dữ liệu vào/ra (I/O), phù hợp mô hình event loop của Node.js. Có thư viện MQTT ổn định; dùng chung JavaScript với frontend |
| Frontend | **HTML + JavaScript thuần** | React | Không cần bước build, mở trình duyệt là chạy; đủ cho dashboard 3 ô đỗ |
| Realtime | **WebSocket** | Polling (hỏi định kỳ) | Server chủ động đẩy thay đổi, giao diện đổi màu ngay; polling vừa chậm vừa tốn tài nguyên |

**Nguyên tắc chung:** ưu tiên công nghệ phổ biến, miễn phí, chạy được hoàn toàn trong mạng nội bộ,
để cả nhóm hiểu và giải thích được từng thành phần.

---

## 7. Tiến độ hiện tại

### 7.1. Luồng dữ liệu đầu cuối

```text
Cảm biến IR ──► ESP32 ──► Wi-Fi/MQTT ──► Mosquitto ──► Backend ──► PostgreSQL ──► Web
   [ĐÃ CHẠY]   [ĐÃ CHẠY]   [ĐÃ CHẠY]     [ĐÃ CHẠY]    [NGUYÊN MẪU, CHƯA TÍCH HỢP]
```

| Thành phần | Trạng thái | Kết quả |
|---|---|---|
| 5 cảm biến IR + ESP32 | Hoàn thành | Đọc ổn định, có chống nhiễu (ô đỗ 0,9 s, cổng 0,3 s) |
| Kết nối Wi-Fi + MQTT | Hoàn thành | ESP32 publish lên Mosquitto qua mạng nội bộ, tự kết nối lại khi mất mạng |
| Mosquitto broker | Hoàn thành | Nhận đủ 4 loại tin: trạng thái ô, sự kiện cổng, tổng quan bãi, trạng thái thiết bị |
| Hợp đồng MQTT | Hoàn thành | Đã chốt topic và payload trong `docs/mqtt-topics.md` |
| Backend, database, web | Nguyên mẫu | Đã có bản thử chạy bằng dữ liệu giả lập, chưa nối với thiết bị thật |

### 7.2. Minh hoạ dữ liệu thực tế

Dữ liệu nhận được tại broker khi đặt xe vào ô 1 (`mosquitto_sub -t "parking/#" -v`):

```text
parking/slot/1/state {"slot":1,"state":"occupied","device":"esp32-01","uptime":120}
parking/lot/summary  {"total":3,"free":2,"device":"esp32-01","uptime":120}
```

Các tình huống đã kiểm chứng:

- Đặt xe vào ô → tin trạng thái mới gửi lên sau khoảng 1 giây.
- Vẫy tay nhanh qua cảm biến → không gửi tin (chống nhiễu hoạt động).
- Client mới kết nối → nhận ngay trạng thái hiện tại của cả 3 ô (retained).
- Rút điện ESP32 → broker tự báo thiết bị `offline` (Last Will).
- Tắt broker → ESP32 vẫn đọc cảm biến; bật lại thì tự kết nối và gửi lại trạng thái.

### 7.3. Khó khăn đã gặp

| Khó khăn | Cách giải quyết |
|---|---|
| Arduino IDE không biên dịch được khi đường dẫn có dấu tiếng Việt | Chuyển toàn bộ dự án sang đường dẫn không dấu |
| ESP32 không kết nối được broker (`rc=-2`) | Mosquitto 2.x mặc định chỉ nhận kết nối nội bộ → cấu hình lại cho phép kết nối từ mạng LAN |
| Đổi mạng Wi-Fi thì ESP32 mất kết nối | IP của máy chạy broker thay đổi theo mạng → kiểm tra IP và cập nhật cấu hình trước khi chạy |
| Backend và firmware được phát triển song song nhưng chưa khớp nhau | Đã chốt hợp đồng MQTT chung; backend sẽ điều chỉnh theo hợp đồng này |
