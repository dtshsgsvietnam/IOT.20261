# Kế hoạch và Biên bản Kiểm thử Hệ thống Smart Parking (Bước 8)

> **Học phần:** IT4735 — IoT và Ứng dụng · **Nhóm:** Tulip  
> **Phạm vi kiểm thử:** Bản tích hợp cuối kỳ (`PR #9`: Firmware ESP32 + Mosquitto MQTT 2 chiều + Node.js/Express + WebSocket `/ws` + PostgreSQL 16 bảng + React Dashboard).  
> **Thư mục ảnh bằng chứng:** `docs/testing/evidence/`

> **Đợt kiểm thử cục bộ:** 24/12/2026 UTC trên Docker Compose, Chrome headless và Newman. `Đạt` chỉ dùng cho phạm vi đã chạy; các phép đo trên ESP32 thật được bổ sung tối 24/12/2026 (giờ Việt Nam). Ảnh UI là ảnh chụp thật từ Chrome; kết quả CLI lưu dạng văn bản/JSON để không giả ảnh màn hình.

**Môi trường:** Đã đồng bộ `origin/main` (bao gồm PR `refactor/docs`); `docker compose up -d --build` thành công, 4 dịch vụ `db`, `broker`, `backend`, `frontend` đều chạy; DB healthy, `/api/health` trả `ok`, frontend trả HTTP 200. Xem [biên bản dựng môi trường](evidence/docker-one-command.md). Mật khẩu thử nghiệm được sinh trong `.env` cục bộ, file này bị Git bỏ qua.

---

## 1. Kiểm thử Thành phần (Mức 1 — Unit Test & Mô phỏng Wokwi)

| Hạng mục | Lệnh / Công cụ | Kết quả kỳ vọng | Kết quả thực tế | Bằng chứng |
|---|---|---|---|---|
| Unit Test Backend (5 bộ: `billing`, `card-sync`, `http`, `mqtt-contract`, `security`) | `cd backend; npm test` | Pass 100%, 0 fail | **Đạt: 12/12 pass, 0 fail** (chạy lại 25/12/2026). | [unit-backend-2026-12-25.txt](evidence/unit-backend-2026-12-25.txt) |
| Mô phỏng Firmware Wokwi (5 kịch bản tự động trong `firmware/wokwi/parking.test.yaml`) | Wokwi Simulator | Pass 5/5 case (vào hợp lệ, đã trong bãi từ chối, ra hợp lệ, thẻ lạ từ chối, bãi đầy từ chối) | **Chưa kiểm thử:** máy chưa có Wokwi CLI / phiên mô phỏng. | — |
| Bộ sưu tập API tự động (Postman Collection) | Newman chạy `docs/postman/smart-parking.postman_collection.json` | Pass 100% các assertion (`200`, `401`, `403`, `409`, `503`) | **Đạt: 29/29 request, 49/49 assertion;** ghi nhận HTTP `200`, `204`, `401`, `403`, `503`. Chưa có case tạo `409` trong collection. Chạy lại 25/12/2026: vẫn 29/29 và 49/49; `test:system` và `test:ui` (9 trang, 0 lỗi JavaScript) cũng đạt, trên bản dựng riêng với cơ sở dữ liệu trống. | [01-postman-runner.md](evidence/01-postman-runner.md) |

---

## 2. Kiểm thử Nghiệm thu Yêu cầu Chức năng (FR1 – FR12)

| Mã | Yêu cầu chức năng | Phương pháp kiểm chứng khi nghiệm thu | Kết quả thực tế | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| **FR1** | Phát hiện trạng thái `FREE` / `OCCUPIED` của 3 ô đỗ | Đặt xe mô hình che lần lượt IR ô 1, 2, 3 giữ `> 2s`, sau đó nhấc ra `> 2s`. | Serial báo `O 1`, `O 2`, `O 3: CO XE`; web đổi màu đúng A1, A2, A3. Trên web chỉ A1–A3 là ô thật có cảm biến, 9 ô còn lại là ô minh họa. | **Đạt** | [fr1-slots.png](evidence/fr1-slots.png) |
| **FR2** | Phát hiện xe tại cổng & an toàn chống kẹt barie | (1) Giữ xe dưới IR cổng khi barie mở → barie không hạ; (2) Che IR ngay khi cần đang hạ → barie lập tức bật mở ngược lên. | (1) Che IR cổng ra, barie giữ mở, 7 lệnh đóng đều bị từ chối. (2) Che IR khi cần đang hạ: Serial báo `CO XE KHI DANG DONG -> MO LAI`, hết xe mới đóng. Cổng vào thử lại 25/12: 3 lần che IR lúc cần đang hạ, cả 3 lần cần nâng lại. | **Đạt** | [fr2-safety.png](evidence/fr2-safety.png), [fr8-new-card.txt](evidence/fr8-new-card.txt) (02:01), [fr11-barrier-commands.txt](evidence/fr11-barrier-commands.txt) |
| **FR3** | Xác thực thẻ RFID RC522 & tự động đóng/mở 2 barie | Test 4 trường hợp: thẻ hợp lệ vào (`ok`), thẻ đang trong bãi quẹt lại (`already_inside`), thẻ lạ (`unknown_card`), bãi đầy 3/3 (`full`). | Đủ 4 trường hợp trên mạch thật: cho phép, thẻ đang trong bãi, thẻ lạ `AE 37 EC 9E`, bãi đầy. | **Đạt** | [fr3-rfid.png](evidence/fr3-rfid.png) |
| **FR4** | Hiển thị số chỗ trống & thông báo trên LCD 1602 | Quan sát LCD ở 3 trạng thái: chờ (`Free`), từ chối thẻ lạ, và bãi đầy (`Full`). | LCD hiện `CHO TRONG: 3/3` khi trống, `BAI XE DA DAY!` khi đủ 3 xe và `THE KO HOP LE!` khi từ chối thẻ. | **Đạt** | [fr4-lcd-real.jpg](evidence/fr4-lcd-real.jpg), [fr4-lcd-full.jpg](evidence/fr4-lcd-full.jpg), [fr4-lcd-denied.jpg](evidence/fr4-lcd-denied.jpg) |
| **FR5** | Truyền thông MQTT hai chiều (9 nhóm topic) | Chạy `mosquitto_sub -h 127.0.0.1 -t "parking/#" -v`, cho 1 xe vào bãi, đỗ ô 1 và bấm mở cổng từ Web. | Publish MQTT ô 1 `occupied` → DB cập nhật và cả hai WS nhận `slot:state`; 100 sự kiện `access/event` được ghi. ESP32 thật gửi trạng thái ô, summary, barie và nhận lệnh barie có ACK. | **Đạt** | [system-checks.json](evidence/system-checks.json), [nfr2-mqtt-log.txt](evidence/nfr2-mqtt-log.txt), [fr11-barrier-commands.txt](evidence/fr11-barrier-commands.txt) |
| **FR6** | Giao diện Khách hàng realtime | Đăng nhập `demo`, kiểm tra trạng thái xe (Trong/Ngoài bãi), lịch sử cá nhân, thông tin thẻ và đổi mật khẩu. | Đăng nhập và mở đủ 4 trang khách hàng thành công, 0 lỗi JavaScript; WS nhận sự kiện ô đỗ và `billing:paid`; đã thử đổi mật khẩu trực tiếp trên `/customer/account` (`uitest_092244`), hệ thống hủy token đá về `/login` và đăng nhập lại bằng mật khẩu mới thành công. | **Đạt** | [fr6-customer-ui.png](evidence/fr6-customer-ui.png), [ui-checks.json](evidence/ui-checks.json) |
| **FR7** | Giao diện Admin giám sát & tra cứu lịch sử | Đăng nhập `admin`, mở `/admin/sessions`, lọc theo UID `3A AB 26 35` và khoảng ngày `from` – `to`. | Mở trang lịch sử, nhập lọc UID `3A AB 26 35` và khoảng ngày `2026-12-17` – `2026-12-24` trên UI trả về đúng 1 bản ghi, sau đó xóa lọc bình thường. Các lượt quẹt thẻ thật hiện đúng giờ vào, giờ ra. | **Đạt** | [fr7-sessions.png](evidence/fr7-sessions.png), [fr7-real-sessions.png](evidence/fr7-real-sessions.png), [ui-checks.json](evidence/ui-checks.json) |
| **FR8** | Quản lý Khách hàng & Thẻ RFID | Trên `/admin/customers`: thêm khách mới kèm UID, sửa SĐT, khóa/mở khóa thẻ. | Đã thực hiện trọn vẹn trên UI: tạo mới `uitest_092244` (thẻ `UI 09 22 44`), sửa SĐT sang `0988888888`, khóa thẻ và mở khóa lại thành công. Mạch thật 25/12: thêm thẻ `AE 37 EC 9E` trên web rồi quẹt vào được ngay; khóa thẻ khi xe đang trong bãi, xe vẫn ra được. | **Đạt** | [fr8-customers.png](evidence/fr8-customers.png), [fr8-new-card.txt](evidence/fr8-new-card.txt), [fr8-new-card-web.png](evidence/fr8-new-card-web.png), [fr8-locked-inside-web.png](evidence/fr8-locked-inside-web.png), [ui-checks.json](evidence/ui-checks.json) |
| **FR9** | Giám sát thiết bị & cảnh báo mất kết nối | Mở `/admin/hardware` khi ESP32 `ONLINE` và sau khi rút nguồn `> 23s` (`OFFLINE` + 3 ô chuyển `UNKNOWN`). | Rút nguồn ESP32: web báo ngoại tuyến, 3 ô chuyển không xác định; cắm lại thì trực tuyến. | **Đạt** | [fr9-hardware.png](evidence/fr9-hardware.png), [fr9-hardware-offline.png](evidence/fr9-hardware-offline.png) |
| **FR10** | Đăng nhập, phân quyền RBAC & cô lập WebSocket | Token `customer` gọi `/api/admin/*` trả `403`; kết nối `/ws?token=...` trả `101` và chỉ nhận tin đúng phạm vi role. | Customer gọi API admin trả `403`; token WS sai bị từ chối; WS admin nhận `access:event`, WS customer không nhận; cả hai nhận `slot:state`. | **Đạt phạm vi API/WS** | [system-checks.json](evidence/system-checks.json) |
| **FR11** | Điều khiển Barie từ xa có ACK & chống kẹt `obstacle` | (1) Bấm Mở cổng trên `/admin/parking` → servo mở (`ack: accepted`); (2) Che IR cổng rồi bấm Đóng → bị từ chối `409` (`ack: rejected / obstacle`). | (1) Lệnh mở từ web được ESP32 xác nhận `accepted`. (2) Đóng khi IR có xe: `rejected / obstacle`, API trả `409`, cần giữ mở. Lúc đo, thông báo lỗi trên web bị xóa gần như ngay lập tức; đã sửa để hiện 5 giây và kiểm tra lại bằng trình duyệt với tin giả lập. | **Đạt** | [fr11-remote-barrier.png](evidence/fr11-remote-barrier.png), [fr11-barrier-commands.txt](evidence/fr11-barrier-commands.txt) |
| **FR12** | Tính phí gửi xe & Thanh toán QR realtime | Sửa bảng giá (`PUT /api/admin/pricing`), xe ra tạo hóa đơn, khách bấm báo đã chuyển khoản (`pending_confirm`) → Admin thấy tức thì qua WS và xác nhận (`paid`). | Giá đồng lượt 10.000đ; MQTT xe ra tạo hóa đơn; API customer báo chuyển khoản → WS admin nhận `billing:pending`; API admin xác nhận → WS customer nhận `billing:paid`; UI admin hiển thị hóa đơn đã thu. 25/12: lượt gửi thật 17 phút tính đúng 5.000đ; bấm nút báo và nút xác nhận trên web bằng trình duyệt tự động, hai trang đổi trạng thái không cần tải lại. Chưa chuyển khoản ngân hàng thật. | **Đạt** | [system-checks.json](evidence/system-checks.json), [fr12-web-buttons.txt](evidence/fr12-web-buttons.txt), [fr12-web-pending-admin.png](evidence/fr12-web-pending-admin.png), [fr12-web-pending-resident.png](evidence/fr12-web-pending-resident.png), [fr12-web-paid-resident.png](evidence/fr12-web-paid-resident.png), [fr12-real-invoice.png](evidence/fr12-real-invoice.png), [fr12-billing-realtime.png](evidence/fr12-billing-realtime.png) |

FR1–FR4, FR9, FR11 được kiểm thử trên mạch ESP32 thật tối 24/12/2026 (giờ Việt Nam), nạp bằng Arduino IDE với bộ board esp32 4.0.0. Trong đợt này phát hiện và sửa một lỗi: ESP32 tự khởi động lại khi broker dừng, xem [bug-watchdog-reboot.txt](evidence/bug-watchdog-reboot.txt). Các ca FR, NFR và KB2 chạy trước khi sửa; sau khi sửa đã thử lại việc dừng server 4 lần, không còn khởi động lại.

**Đồng bộ thẻ từ web (thêm sau đợt đo trên):** thử trên mạch thật lúc 23:33 ngày 24/12/2026. Khóa thẻ `FA 12 ED 9E` trên web: mạch nhận danh sách còn 2 thẻ và từ chối ở cổng vào. Mở khóa: nhận lại 3 thẻ, thẻ vào và ra bình thường. Chưa thử: khởi động lại khi không có mạng. Bằng chứng: [card-sync.png](evidence/card-sync.png).

---

## 3. Kiểm thử Đo kiểm Yêu cầu Phi chức năng (NFR1 – NFR7)

| Mã | Chỉ tiêu cam kết | Cách đo kiểm thực tế | Số liệu đo thực tế | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| **NFR1** *(Độ trễ)* | ESP32 → Server → Web (WebSocket `/ws`) `≤ 2,0s`; ACK lệnh barie `≤ 5,0s` | Đo chênh lệch timestamp giữa Serial Monitor ESP32, `mosquitto_sub -F "%I %t %p"` và Chrome DevTools WS Messages (5 lần lấy TB). | Ô đỗ: 8 lần, chậm nhất 55 ms, ghi nhận dưới 100 ms (sai số vài chục ms do cách đóng dấu giờ của Arduino IDE). ACK barie: 36 lệnh, trung bình khoảng 173 ms, chậm nhất 312 ms. | **Đạt** | [nfr1-latency-ws.png](evidence/nfr1-latency-ws.png), [nfr1-latency.txt](evidence/nfr1-latency.txt), [fr11-barrier-commands.txt](evidence/fr11-barrier-commands.txt) |
| **NFR2** *(Chống nhiễu)* | Ô đỗ debounce `2,0s`; cổng `80ms`; không có xe tự đóng sau `10,0s` | (A) Quơ tay qua Ô 1 trong `~1,2s` (5 lần); (B) Đặt xe Ô 1 bấm giờ; (C) Mở cổng không cho xe qua bấm giờ đóng. | (A) Báo giả 0/5. (B) Chưa bấm giờ riêng. (C) Từ lúc mở tới lúc hạ 12,15 s = 0,6 s nâng cần + 10 s chờ xe + 1,5 s trễ; không có tin `access/passed`. | **Đạt (A), (C)** | [nfr2-debounce.png](evidence/nfr2-debounce.png), [nfr2-mqtt-log.txt](evidence/nfr2-mqtt-log.txt) |
| **NFR3** *(Độc lập biên & NVS)* | Mất Wi-Fi cổng & LCD vẫn chạy; mất điện không mất trạng thái thẻ; tự nối lại `≤ 10s` | Cho xe vào (`inside=1`), rút điện 10s cắm lại gõ `l` trên Serial; tắt Wi-Fi quẹt thẻ ra; bật lại Wi-Fi bấm giờ đồng bộ. | Rút điện 24 s, thẻ vẫn ghi trong bãi. Mất Wi-Fi: barie mở 39 ms sau khi quẹt thẻ. Nối lại 3,9 s kể từ khi laptop chạy broker vào lại mạng. | **Đạt** | [nfr3-nvs-offline.png](evidence/nfr3-nvs-offline.png), [nfr3-offline-gate.png](evidence/nfr3-offline-gate.png), [nfr3-reconnect.txt](evidence/nfr3-reconnect.txt) |
| **NFR4** *(Giám sát lỗi)* | Phát hiện sập nguồn `≤ 30s` (LWT `~22,5s`) hoặc treo mạng `≤ 45s`; đổi ô sang `UNKNOWN` | Rút nguồn ESP32, bấm đồng hồ tới khi Broker phát `offline` và `GET /api/parking` trả 3 ô `unknown`, `free: null`. | Rút nguồn: broker báo `offline` sau 11,2 s, 3 ô `unknown` sau 11,3 s (1 lần đo). Chậm nhất theo lý thuyết 22,5 s, vì broker đếm từ tin cuối cùng. Thiết bị treo (giả lập, 1 lần): API đổi ô sang `unknown` sau 45,0 s dù MQTT vẫn nối. | **Đạt (đo ở API)** | [nfr4-hung-device.txt](evidence/nfr4-hung-device.txt), [nfr4-lwt-unknown.png](evidence/nfr4-lwt-unknown.png), [nfr4-timing.txt](evidence/nfr4-timing.txt) |
| **NFR5** *(Đa thiết bị)* | Chạy mượt trên trình duyệt Desktop & Mobile (`≥ 375px`), không vỡ khung | Mở trên Laptop (1920×1080) và điện thoại / DevTools Mobile (375×812). | Chrome headless mở 9 trang ở desktop 1920×1080; cả 9 trang ở mobile 375×812 có `documentWidth=375`, không tràn ngang; 0 lỗi JavaScript. Chưa đo hiệu năng/độ mượt. | **Đạt phạm vi bố cục** | [nfr5-mobile-all-pages.txt](evidence/nfr5-mobile-all-pages.txt), [nfr5-responsive.png](evidence/nfr5-responsive.png), [ui-checks.json](evidence/ui-checks.json) |
| **NFR6** *(Bảo mật)* | Mật khẩu băm `scrypt` + salt; token băm `SHA-256`; không lộ bí mật trong Git; WS kiểm tra token | Truy vấn SQL kiểm tra `password_hash`, `token_hash`; kiểm tra `git ls-files .env firmware/parking_node/config.h` rỗng; thử WS token sai. | DB có 2 mật khẩu dạng `scrypt:salt:hash`, 16 token hash 64 ký tự hex; `git ls-files` cho hai đường dẫn không có kết quả; WS token sai bị từ chối, customer gọi admin API trả `403`. Mật khẩu 7 ký tự bị từ chối; `npm audit` không báo lỗ hổng. | **Đạt** | [nfr6-password-length.txt](evidence/nfr6-password-length.txt), [nfr6-npm-audit.txt](evidence/nfr6-npm-audit.txt), [system-checks.json](evidence/system-checks.json) |
| **NFR7** *(Ổn định)* | Chạy liên tục `≥ 24 giờ` không reset thủ công; tỷ lệ bản tin đến đích `> 99%` | Lấy từ kết quả đợt Vận hành thử (`docs/testing/trial-operation-log.md`). | Ghi log 23:40 ngày 24/12 – 07:01 ngày 25/12/2026 (7 giờ 21 phút). Chạy liên tục dài nhất 4 giờ 21 phút; nhận 799/882 bản tin định kỳ (90,6%); mất kết nối 61 lần, 58 lần từ 05:08 trở đi; can thiệp 1 lần (đổi nguồn lúc 02:40). | **Chưa đạt** | [trial-operation-log.md](trial-operation-log.md), [nfr7-trial.txt](evidence/nfr7-trial.txt) |

---

## 4. Kiểm thử 4 Kịch bản Điều kiện Bất lợi Bắt buộc (Mức 3)

### KB1 — Mất mạng / Rút nguồn ESP32 giữa chừng
- **Thao tác:** Đang `ONLINE` (Ô 1 `OCCUPIED`), rút nguồn ESP32; đồng thời gọi `POST /api/admin/barriers`.
- **Kết quả kỳ vọng:** Sau `~22,5s` Broker tự phát `offline` (LWT), Web báo `OFFLINE` + 3 ô chuyển `UNKNOWN`, API barie trả `503 Device offline`. Khi chỉ tắt Wi-Fi (còn nguồn), cổng RFID và LCD vẫn hoạt động bình thường nhờ Core 0/1 tách biệt và NVS.
- **Kết quả thực tế:** Rút nguồn: `offline` sau 11,2 s, 3 ô `unknown`, cắm lại 4,9 s thì online. Tắt Wi-Fi: cổng RFID vẫn mở. Chưa gọi API barie trong lúc mạch thật offline (ca `503` đã có trong Postman). · **Bằng chứng:** [nfr4-timing.txt](evidence/nfr4-timing.txt), [fr9-hardware-offline.png](evidence/fr9-hardware-offline.png), [nfr3-offline-gate.png](evidence/nfr3-offline-gate.png)

### KB2 — Máy chủ Backend / Mosquitto dừng rồi chạy lại
- **Thao tác:** Nhấn `Ctrl+C` dừng Backend và Mosquitto trong 30 giây (cho 1 xe qua cổng ESP32 trong lúc tắt), sau đó bật lại.
- **Kết quả kỳ vọng:** ESP32 tự kết nối lại sau `3s`, đẩy lại bản tin `retained` (`slot`, `lot/summary`, `barrier/state`); bảng `slot_events` không bị nhân đôi bản ghi nếu trạng thái ô không đổi.
- **Kết quả thực tế:** Đã khởi động lại riêng backend khi broker chứa `access/passed` retained: số `gate_passages` cùng khóa giữ nguyên 1 và log ghi `ignored retained event`. Trên mạch thật: dừng cả broker và backend khoảng 25 s, cho 1 xe vào; bật lại thì ESP32 tự nối lại, web hiện đúng `inside = 1`, `slot_events` giữ 24 → 24. Trong lúc dừng, ESP32 bị khởi động lại do lỗi watchdog, đã sửa. · **Bằng chứng:** [adverse-2-restart.png](evidence/adverse-2-restart.png), [adverse-2-restart.txt](evidence/adverse-2-restart.txt), [bug-watchdog-reboot.txt](evidence/bug-watchdog-reboot.txt), [system-checks.json](evidence/system-checks.json), [adverse-3-malformed.txt](evidence/adverse-3-malformed.txt)

### KB3 — Dữ liệu sai định dạng / Gói tin trái hợp đồng gửi lên Broker
- **Lệnh kiểm thử (PowerShell):**
  ```powershell
  mosquitto_pub -h 127.0.0.1 -t "parking/slot/1/state" -m "{broken_json"
  mosquitto_pub -h 127.0.0.1 -t "parking/slot/99/state" -m '{\"slot\":99,\"state\":\"free\",\"device\":\"esp32-01\",\"uptime\":1}'
  mosquitto_pub -h 127.0.0.1 -r -t "parking/access/passed" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"device\":\"esp32-01\",\"uptime\":9}'
  Invoke-RestMethod http://localhost:3000/api/health
  ```
- **Kết quả kỳ vọng:** Backend ghi log cảnh báo bỏ qua tin lỗi (`ignored message` / `ignored retained event`), process không crash, `/api/health` trả `{"status":"ok"}`.
- **Kết quả thực tế:** JSON lỗi và `slot/99` bị bỏ qua, backend vẫn trả HTTP 200 `/api/health`, `gate_passages` giữ 6 → 6. Sự kiện `access/passed` gắn cờ retained được xử lý **một lần khi publish trực tiếp** theo ngữ nghĩa MQTT; khi backend kết nối lại, bản retained được phát lại nhưng bị bỏ qua, số lượt vẫn 1 → 1. · **Bằng chứng:** [adverse-3-malformed.txt](evidence/adverse-3-malformed.txt), [system-checks.json](evidence/system-checks.json)

### KB4 — Tải đột biến & Chống trùng lặp sự kiện đồng thời
- **Lệnh kiểm thử (PowerShell):**
  ```powershell
  1..100 | ForEach-Object { mosquitto_pub -h 127.0.0.1 -t "parking/access/event" -m "{\`"uid\`":\`"3A AB 26 35\`",\`"gate\`":\`"in\`",\`"result\`":\`"granted\`",\`"reason\`":\`"ok\`",\`"device\`":\`"esp32-01\`",\`"uptime\`":$_}" }
  1..10 | ForEach-Object { mosquitto_pub -h 127.0.0.1 -t "parking/access/passed" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"device\":\"esp32-01\",\"uptime\":777}' }
  ```
- **Kết quả kỳ vọng:** Backend xử lý tuần tự trọn vẹn 100 bản tin `card_scans` không lỗi pool DB; 10 tin `access/passed` trùng `uptime=777` chỉ mở đúng **1 phiên duy nhất** nhờ khóa `FOR UPDATE` và chống trùng 30 giây.
- **Kết quả thực tế:** `card_scans` 201 → 301 (**+100**); 10 tin `access/passed` trùng `uptime` chỉ tạo **1** `gate_passages` và **1** phiên mở. · **Bằng chứng:** [system-checks.json](evidence/system-checks.json)

---

## 5. Chạy lại đợt kiểm thử tự động

Tạo `.env` cục bộ từ `.env.example` với mật khẩu riêng, rồi chạy tại gốc repo:

```powershell
docker compose up -d --build
cd backend
npm ci
npm test
npm run test:system
npm run test:ui
```

`test:system` thử MQTT/DB/WS, luồng thanh toán và restart riêng backend; nó ghi số liệu mới vào `evidence/system-checks.json`. `test:ui` dùng Chrome cài trên Windows tại `C:/Program Files/Google/Chrome/Application/chrome.exe`, kiểm tra 9 trang và ghi ảnh/báo cáo mới vào `evidence/`. Hai script dùng dữ liệu thử trong Docker Compose và có ghi thêm phiên, lượt quét thẻ, hóa đơn. Newman chạy collection trong `docs/postman/` với hai biến `adminPassword`, `customerPassword` lấy từ `.env`; không lưu mật khẩu hoặc token vào Git.

Mục Wokwi vẫn cần chạy lại với firmware hiện tại. Nhật ký vận hành 24 giờ nằm trong [trial-operation-log.md](trial-operation-log.md): đợt chạy đêm 24–25/12/2026 mới được 7 giờ 21 phút, chưa đạt mục tiêu.
