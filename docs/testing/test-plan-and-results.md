# Kế hoạch và Biên bản Kiểm thử Hệ thống Smart Parking (Bước 8)

> **Học phần:** IT4735 — IoT và Ứng dụng · **Nhóm:** Tulip  
> **Phạm vi kiểm thử:** Bản tích hợp cuối kỳ (`PR #9`: Firmware ESP32 + Mosquitto MQTT 2 chiều + Node.js/Express + WebSocket `/ws` + PostgreSQL 14 bảng + React Dashboard).  
> **Thư mục ảnh bằng chứng:** `docs/testing/evidence/`

---

## 1. Kiểm thử Thành phần (Mức 1 — Unit Test & Mô phỏng Wokwi)

| Hạng mục | Lệnh / Công cụ | Kết quả kỳ vọng | Kết quả thực tế | Bằng chứng |
|---|---|---|---|---|
| Unit Test Backend (4 bộ: `billing`, `http`, `mqtt-contract`, `security`) | `cd backend; npm test` | Pass 100%, 0 fail | *(Điền kết quả)* | `evidence/unit-backend.png` |
| Mô phỏng Firmware Wokwi (5 kịch bản tự động trong `firmware/wokwi/parking.test.yaml`) | Wokwi Simulator | Pass 5/5 case (vào hợp lệ, đã trong bãi từ chối, ra hợp lệ, thẻ lạ từ chối, bãi đầy từ chối) | *(Điền kết quả)* | `evidence/unit-wokwi.png` |
| Bộ sưu tập API tự động (Postman Collection) | Import `docs/postman/smart-parking.postman_collection.json` → Run Collection | Pass 100% các assertion (`200`, `401`, `403`, `409`, `503`) | *(Điền kết quả)* | `evidence/01-postman-runner.png` |

---

## 2. Kiểm thử Nghiệm thu Yêu cầu Chức năng (FR1 – FR12)

| Mã | Yêu cầu chức năng | Phương pháp kiểm chứng khi nghiệm thu | Kết quả thực tế | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| **FR1** | Phát hiện trạng thái `FREE` / `OCCUPIED` của 3 ô đỗ | Đặt xe mô hình che lần lượt IR ô 1, 2, 3 giữ `> 2s`, sau đó nhấc ra `> 2s`. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr1-slots.png` |
| **FR2** | Phát hiện xe tại cổng & an toàn chống kẹt barie | (1) Giữ xe dưới IR cổng khi barie mở → barie không hạ; (2) Che IR ngay khi cần đang hạ → barie lập tức bật mở ngược lên. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr2-safety.png` |
| **FR3** | Xác thực thẻ RFID RC522 & tự động đóng/mở 2 barie | Test 4 trường hợp: thẻ hợp lệ vào (`ok`), thẻ đang trong bãi quẹt lại (`already_inside`), thẻ lạ (`unknown_card`), bãi đầy 3/3 (`full`). | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr3-rfid.png` |
| **FR4** | Hiển thị số chỗ trống & thông báo trên LCD 1602 | Quan sát LCD ở 3 trạng thái: chờ (`Free`), từ chối thẻ lạ, và bãi đầy (`Full`). | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr4-lcd-real.jpg` |
| **FR5** | Truyền thông MQTT hai chiều (8 nhóm topic) | Chạy `mosquitto_sub -h 127.0.0.1 -t "parking/#" -v`, cho 1 xe vào bãi, đỗ ô 1 và bấm mở cổng từ Web. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr5-mqtt.png` |
| **FR6** | Giao diện Khách hàng realtime | Đăng nhập `demo`, kiểm tra trạng thái xe (Trong/Ngoài bãi), lịch sử cá nhân, thông tin thẻ và đổi mật khẩu. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr6-customer-ui.png` |
| **FR7** | Giao diện Admin giám sát & tra cứu lịch sử | Đăng nhập `admin`, mở `/admin/sessions`, lọc theo UID `3A AB 26 35` và khoảng ngày `from` – `to`. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr7-sessions.png` |
| **FR8** | Quản lý Khách hàng & Thẻ RFID | Trên `/admin/customers`: thêm khách mới kèm UID, sửa SĐT, khóa/mở khóa thẻ. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr8-customers.png` |
| **FR9** | Giám sát thiết bị & cảnh báo mất kết nối | Mở `/admin/hardware` khi ESP32 `ONLINE` và sau khi rút nguồn `> 23s` (`OFFLINE` + 3 ô chuyển `UNKNOWN`). | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr9-hardware.png` |
| **FR10** | Đăng nhập, phân quyền RBAC & cô lập WebSocket | Token `customer` gọi `/api/admin/*` trả `403`; kết nối `/ws?token=...` trả `101` và chỉ nhận tin đúng phạm vi role. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr10-rbac-ws.png` |
| **FR11** | Điều khiển Barie từ xa có ACK & chống kẹt `obstacle` | (1) Bấm Mở cổng trên `/admin/parking` → servo mở (`ack: accepted`); (2) Che IR cổng rồi bấm Đóng → bị từ chối `409` (`ack: rejected / obstacle`). | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr11-remote-barrier.png` |
| **FR12** | Tính phí gửi xe & Thanh toán QR realtime | Sửa bảng giá (`PUT /api/admin/pricing`), xe ra tạo hóa đơn, khách bấm báo đã chuyển khoản (`pending_confirm`) → Admin thấy tức thì qua WS và xác nhận (`paid`). | *(Điền kết quả)* | `[ ] Đạt` | `evidence/fr12-billing-realtime.png` |

---

## 3. Kiểm thử Đo kiểm Yêu cầu Phi chức năng (NFR1 – NFR7)

| Mã | Chỉ tiêu cam kết | Cách đo kiểm thực tế | Số liệu đo thực tế | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| **NFR1** *(Độ trễ)* | ESP32 → Server → Web (WebSocket `/ws`) `≤ 2,0s`; ACK lệnh barie `≤ 5,0s` | Đo chênh lệch timestamp giữa Serial Monitor ESP32, `mosquitto_sub -F "%I %t %p"` và Chrome DevTools WS Messages (5 lần lấy TB). | TB: `... ms` (Min `...`, Max `...`) | `[ ] Đạt` | `evidence/nfr1-latency-ws.png` |
| **NFR2** *(Chống nhiễu)* | Ô đỗ debounce `2,0s`; cổng `80ms`; không có xe tự đóng sau `10,0s` | (A) Quơ tay qua Ô 1 trong `~1,2s` (5 lần); (B) Đặt xe Ô 1 bấm giờ; (C) Mở cổng không cho xe qua bấm giờ đóng. | Báo giả: `0/5`; Đổi ô: `~2,0s`; Tự đóng: `~10,0s` | `[ ] Đạt` | `evidence/nfr2-debounce.png` |
| **NFR3** *(Độc lập biên & NVS)* | Mất Wi-Fi cổng & LCD vẫn chạy; mất điện không mất trạng thái thẻ; tự nối lại `≤ 10s` | Cho xe vào (`inside=1`), rút điện 10s cắm lại gõ `l` trên Serial; tắt Wi-Fi quẹt thẻ ra; bật lại Wi-Fi bấm giờ đồng bộ. | NVS giữ đúng `INSIDE`; tự nối lại sau `...s` | `[ ] Đạt` | `evidence/nfr3-nvs-offline.png` |
| **NFR4** *(Giám sát lỗi)* | Phát hiện sập nguồn `≤ 30s` (LWT `~22,5s`) hoặc treo mạng `≤ 45s`; đổi ô sang `UNKNOWN` | Rút nguồn ESP32, bấm đồng hồ tới khi Broker phát `offline` và `GET /api/parking` trả 3 ô `unknown`, `free: null`. | Thực đo: `... giây` | `[ ] Đạt` | `evidence/nfr4-lwt-unknown.png` |
| **NFR5** *(Đa thiết bị)* | Chạy mượt trên trình duyệt Desktop & Mobile (`≥ 375px`), không vỡ khung | Mở trên Laptop (1920×1080) và điện thoại / DevTools Mobile (375×812). | *(Điền nhận xét)* | `[ ] Đạt` | `evidence/nfr5-responsive.png` |
| **NFR6** *(Bảo mật)* | Mật khẩu băm `scrypt` + salt; token băm `SHA-256`; không lộ bí mật trong Git; WS kiểm tra token | Truy vấn SQL kiểm tra `password_hash`, `token_hash`; kiểm tra `git ls-files .env firmware/parking_node/config.h` rỗng; thử WS token sai. | *(Điền kết quả)* | `[ ] Đạt` | `evidence/nfr6-security.png` |
| **NFR7** *(Ổn định)* | Chạy liên tục `≥ 24 giờ` không reset thủ công; tỷ lệ bản tin đến đích `> 99%` | Lấy từ kết quả đợt Vận hành thử (`docs/testing/trial-operation-log.md`). | `uptime = ...s` (`... giờ`), `...%` | `[ ] Đạt` | `evidence/nfr7-uptime.png` |

---

## 4. Kiểm thử 4 Kịch bản Điều kiện Bất lợi Bắt buộc (Mức 3)

### KB1 — Mất mạng / Rút nguồn ESP32 giữa chừng
- **Thao tác:** Đang `ONLINE` (Ô 1 `OCCUPIED`), rút nguồn ESP32; đồng thời gọi `POST /api/admin/barriers`.
- **Kết quả kỳ vọng:** Sau `~22,5s` Broker tự phát `offline` (LWT), Web báo `OFFLINE` + 3 ô chuyển `UNKNOWN`, API barie trả `503 Device offline`. Khi chỉ tắt Wi-Fi (còn nguồn), cổng RFID và LCD vẫn hoạt động bình thường nhờ Core 0/1 tách biệt và NVS.
- **Kết quả thực tế:** *(Điền số đo & ghi chú)* · **Bằng chứng:** `evidence/nfr4-lwt-unknown.png`

### KB2 — Máy chủ Backend / Mosquitto dừng rồi chạy lại
- **Thao tác:** Nhấn `Ctrl+C` dừng Backend và Mosquitto trong 30 giây (cho 1 xe qua cổng ESP32 trong lúc tắt), sau đó bật lại.
- **Kết quả kỳ vọng:** ESP32 tự kết nối lại sau `3s`, đẩy lại bản tin `retained` (`slot`, `lot/summary`, `barrier/state`); bảng `slot_events` không bị nhân đôi bản ghi nếu trạng thái ô không đổi.
- **Kết quả thực tế:** *(Điền ghi chú)* · **Bằng chứng:** `evidence/adverse-2-restart.png`

### KB3 — Dữ liệu sai định dạng / Gói tin trái hợp đồng gửi lên Broker
- **Lệnh kiểm thử (PowerShell):**
  ```powershell
  mosquitto_pub -h 127.0.0.1 -t "parking/slot/1/state" -m "{broken_json"
  mosquitto_pub -h 127.0.0.1 -t "parking/slot/99/state" -m '{\"slot\":99,\"state\":\"free\",\"device\":\"esp32-01\",\"uptime\":1}'
  mosquitto_pub -h 127.0.0.1 -r -t "parking/access/passed" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"device\":\"esp32-01\",\"uptime\":9}'
  Invoke-RestMethod http://localhost:3000/api/health
  ```
- **Kết quả kỳ vọng:** Backend ghi log cảnh báo bỏ qua tin lỗi (`ignored message` / `ignored retained event`), process không crash, `/api/health` trả `{"status":"ok"}`.
- **Kết quả thực tế:** *(Điền ghi chú)* · **Bằng chứng:** `evidence/adverse-3-malformed.png`

### KB4 — Tải đột biến & Chống trùng lặp sự kiện đồng thời
- **Lệnh kiểm thử (PowerShell):**
  ```powershell
  1..100 | ForEach-Object { mosquitto_pub -h 127.0.0.1 -t "parking/access/event" -m "{\`"uid\`":\`"3A AB 26 35\`",\`"gate\`":\`"in\`",\`"result\`":\`"granted\`",\`"reason\`":\`"ok\`",\`"device\`":\`"esp32-01\`",\`"uptime\`":$_}" }
  1..10 | ForEach-Object { mosquitto_pub -h 127.0.0.1 -t "parking/access/passed" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"device\":\"esp32-01\",\"uptime\":777}' }
  ```
- **Kết quả kỳ vọng:** Backend xử lý tuần tự trọn vẹn 100 bản tin `card_scans` không lỗi pool DB; 10 tin `access/passed` trùng `uptime=777` chỉ mở đúng **1 phiên duy nhất** nhờ khóa `FOR UPDATE` và chống trùng 30 giây.
- **Kết quả thực tế:** *(Điền số dòng DB đếm được)* · **Bằng chứng:** `evidence/adverse-4-burst.png`
