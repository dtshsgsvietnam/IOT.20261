# Kế hoạch và Biên bản Kiểm thử Hệ thống Smart Parking (Bước 8)

> **Học phần:** IT4735 — IoT và Ứng dụng · **Nhóm:** Tulip  
> **Phạm vi kiểm thử:** Bản tích hợp cuối kỳ (`PR #9`: Firmware ESP32 + Mosquitto MQTT 2 chiều + Node.js/Express + WebSocket `/ws` + PostgreSQL 14 bảng + React Dashboard).  
> **Thư mục ảnh bằng chứng:** `docs/testing/evidence/`

> **Đợt kiểm thử cục bộ:** 24/12/2026 UTC trên Docker Compose, Chrome headless và Newman. `Đạt` chỉ dùng cho phạm vi đã chạy; các phép đo cần ESP32 thật hoặc Wokwi được để `Chưa kiểm thử`. Ảnh UI là ảnh chụp thật từ Chrome; kết quả CLI lưu dạng văn bản/JSON để không giả ảnh màn hình.

**Môi trường:** Đã đồng bộ `origin/main` (bao gồm PR `refactor/docs`); `docker compose up -d --build` thành công, 4 dịch vụ `db`, `broker`, `backend`, `frontend` đều chạy; DB healthy, `/api/health` trả `ok`, frontend trả HTTP 200. Xem [biên bản dựng môi trường](evidence/docker-one-command.md). Mật khẩu thử nghiệm được sinh trong `.env` cục bộ, file này bị Git bỏ qua.

---

## 1. Kiểm thử Thành phần (Mức 1 — Unit Test & Mô phỏng Wokwi)

| Hạng mục | Lệnh / Công cụ | Kết quả kỳ vọng | Kết quả thực tế | Bằng chứng |
|---|---|---|---|---|
| Unit Test Backend (4 bộ: `billing`, `http`, `mqtt-contract`, `security`) | `cd backend; npm test` | Pass 100%, 0 fail | **Đạt: 9/9 pass, 0 fail.** | [unit-backend.txt](evidence/unit-backend.txt) |
| Mô phỏng Firmware Wokwi (5 kịch bản tự động trong `firmware/wokwi/parking.test.yaml`) | Wokwi Simulator | Pass 5/5 case (vào hợp lệ, đã trong bãi từ chối, ra hợp lệ, thẻ lạ từ chối, bãi đầy từ chối) | **Chưa kiểm thử:** máy chưa có Wokwi CLI / phiên mô phỏng. | — |
| Bộ sưu tập API tự động (Postman Collection) | Newman chạy `docs/postman/smart-parking.postman_collection.json` | Pass 100% các assertion (`200`, `401`, `403`, `409`, `503`) | **Đạt: 29/29 request, 49/49 assertion;** ghi nhận HTTP `200`, `204`, `401`, `403`, `503`. Chưa có case tạo `409` trong collection. | [01-postman-runner.md](evidence/01-postman-runner.md) |

---

## 2. Kiểm thử Nghiệm thu Yêu cầu Chức năng (FR1 – FR12)

| Mã | Yêu cầu chức năng | Phương pháp kiểm chứng khi nghiệm thu | Kết quả thực tế | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| **FR1** | Phát hiện trạng thái `FREE` / `OCCUPIED` của 3 ô đỗ | Đặt xe mô hình che lần lượt IR ô 1, 2, 3 giữ `> 2s`, sau đó nhấc ra `> 2s`. | Chưa thao tác IR thực tế. | Chưa kiểm thử | — |
| **FR2** | Phát hiện xe tại cổng & an toàn chống kẹt barie | (1) Giữ xe dưới IR cổng khi barie mở → barie không hạ; (2) Che IR ngay khi cần đang hạ → barie lập tức bật mở ngược lên. | Chưa thao tác IR/servo thực tế. | Chưa kiểm thử | — |
| **FR3** | Xác thực thẻ RFID RC522 & tự động đóng/mở 2 barie | Test 4 trường hợp: thẻ hợp lệ vào (`ok`), thẻ đang trong bãi quẹt lại (`already_inside`), thẻ lạ (`unknown_card`), bãi đầy 3/3 (`full`). | Chưa quẹt RFID thực tế/Wokwi. | Chưa kiểm thử | — |
| **FR4** | Hiển thị số chỗ trống & thông báo trên LCD 1602 | Quan sát LCD ở 3 trạng thái: chờ (`Free`), từ chối thẻ lạ, và bãi đầy (`Full`). | Chưa quan sát LCD thực tế/Wokwi. | Chưa kiểm thử | — |
| **FR5** | Truyền thông MQTT hai chiều (8 nhóm topic) | Chạy `mosquitto_sub -h 127.0.0.1 -t "parking/#" -v`, cho 1 xe vào bãi, đỗ ô 1 và bấm mở cổng từ Web. | Publish MQTT ô 1 `occupied` → DB cập nhật và cả hai WS nhận `slot:state`; 100 sự kiện `access/event` được ghi. Chưa thử lệnh barie với ESP32. | Chưa đủ phạm vi | [system-checks.json](evidence/system-checks.json) |
| **FR6** | Giao diện Khách hàng realtime | Đăng nhập `demo`, kiểm tra trạng thái xe (Trong/Ngoài bãi), lịch sử cá nhân, thông tin thẻ và đổi mật khẩu. | Đăng nhập và mở đủ 4 trang khách hàng thành công, 0 lỗi JavaScript; WS nhận sự kiện ô đỗ và `billing:paid`; đã thử đổi mật khẩu trực tiếp trên `/customer/account` (`uitest_092244`), hệ thống hủy token đá về `/login` và đăng nhập lại bằng mật khẩu mới thành công. | **Đạt** | [fr6-customer-ui.png](evidence/fr6-customer-ui.png), [ui-checks.json](evidence/ui-checks.json) |
| **FR7** | Giao diện Admin giám sát & tra cứu lịch sử | Đăng nhập `admin`, mở `/admin/sessions`, lọc theo UID `3A AB 26 35` và khoảng ngày `from` – `to`. | Mở trang lịch sử, nhập lọc UID `3A AB 26 35` và khoảng ngày `2026-12-17` – `2026-12-24` trên UI trả về đúng 1 bản ghi, sau đó xóa lọc bình thường. | **Đạt** | [fr7-sessions.png](evidence/fr7-sessions.png), [ui-checks.json](evidence/ui-checks.json) |
| **FR8** | Quản lý Khách hàng & Thẻ RFID | Trên `/admin/customers`: thêm khách mới kèm UID, sửa SĐT, khóa/mở khóa thẻ. | Đã thực hiện trọn vẹn trên UI: tạo mới `uitest_092244` (thẻ `UI 09 22 44`), sửa SĐT sang `0988888888`, khóa thẻ và mở khóa lại thành công. | **Đạt** | [fr8-customers.png](evidence/fr8-customers.png), [ui-checks.json](evidence/ui-checks.json) |
| **FR9** | Giám sát thiết bị & cảnh báo mất kết nối | Mở `/admin/hardware` khi ESP32 `ONLINE` và sau khi rút nguồn `> 23s` (`OFFLINE` + 3 ô chuyển `UNKNOWN`). | Mở trang thiết bị thành công; chưa thử rút nguồn ESP32 và đo thời gian offline. | Chưa đủ phạm vi | [fr9-hardware.png](evidence/fr9-hardware.png) |
| **FR10** | Đăng nhập, phân quyền RBAC & cô lập WebSocket | Token `customer` gọi `/api/admin/*` trả `403`; kết nối `/ws?token=...` trả `101` và chỉ nhận tin đúng phạm vi role. | Customer gọi API admin trả `403`; token WS sai bị từ chối; WS admin nhận `access:event`, WS customer không nhận; cả hai nhận `slot:state`. | **Đạt phạm vi API/WS** | [system-checks.json](evidence/system-checks.json) |
| **FR11** | Điều khiển Barie từ xa có ACK & chống kẹt `obstacle` | (1) Bấm Mở cổng trên `/admin/parking` → servo mở (`ack: accepted`); (2) Che IR cổng rồi bấm Đóng → bị từ chối `409` (`ack: rejected / obstacle`). | Trang điều khiển mở được; collection ghi `503` khi thiết bị offline. Chưa kiểm tra servo/ACK/IR bằng phần cứng. | Chưa đủ phạm vi | [fr11-remote-barrier.png](evidence/fr11-remote-barrier.png), [01-postman-runner.md](evidence/01-postman-runner.md) |
| **FR12** | Tính phí gửi xe & Thanh toán QR realtime | Sửa bảng giá (`PUT /api/admin/pricing`), xe ra tạo hóa đơn, khách bấm báo đã chuyển khoản (`pending_confirm`) → Admin thấy tức thì qua WS và xác nhận (`paid`). | Giá đồng lượt 10.000đ; MQTT xe ra tạo hóa đơn; API customer báo chuyển khoản → WS admin nhận `billing:pending`; API admin xác nhận → WS customer nhận `billing:paid`; UI admin hiển thị hóa đơn đã thu. Chưa kiểm tra chuyển khoản ngân hàng thật và thao tác nhấn nút UI. | **Đạt phạm vi API/WS** | [system-checks.json](evidence/system-checks.json), [fr12-billing-realtime.png](evidence/fr12-billing-realtime.png) |

FR1–FR4 cần thao tác IR, RFID, servo và LCD trên thiết bị hoặc Wokwi; không có kết quả đo ở đợt chạy Docker này.

---

## 3. Kiểm thử Đo kiểm Yêu cầu Phi chức năng (NFR1 – NFR7)

| Mã | Chỉ tiêu cam kết | Cách đo kiểm thực tế | Số liệu đo thực tế | Trạng thái | Bằng chứng |
|---|---|---|---|---|---|
| **NFR1** *(Độ trễ)* | ESP32 → Server → Web (WebSocket `/ws`) `≤ 2,0s`; ACK lệnh barie `≤ 5,0s` | Đo chênh lệch timestamp giữa Serial Monitor ESP32, `mosquitto_sub -F "%I %t %p"` và Chrome DevTools WS Messages (5 lần lấy TB). | Chưa đo với ESP32. | Chưa kiểm thử | — |
| **NFR2** *(Chống nhiễu)* | Ô đỗ debounce `2,0s`; cổng `80ms`; không có xe tự đóng sau `10,0s` | (A) Quơ tay qua Ô 1 trong `~1,2s` (5 lần); (B) Đặt xe Ô 1 bấm giờ; (C) Mở cổng không cho xe qua bấm giờ đóng. | Chưa đo với IR/servo. | Chưa kiểm thử | — |
| **NFR3** *(Độc lập biên & NVS)* | Mất Wi-Fi cổng & LCD vẫn chạy; mất điện không mất trạng thái thẻ; tự nối lại `≤ 10s` | Cho xe vào (`inside=1`), rút điện 10s cắm lại gõ `l` trên Serial; tắt Wi-Fi quẹt thẻ ra; bật lại Wi-Fi bấm giờ đồng bộ. | Chưa đo với ESP32. | Chưa kiểm thử | — |
| **NFR4** *(Giám sát lỗi)* | Phát hiện sập nguồn `≤ 30s` (LWT `~22,5s`) hoặc treo mạng `≤ 45s`; đổi ô sang `UNKNOWN` | Rút nguồn ESP32, bấm đồng hồ tới khi Broker phát `offline` và `GET /api/parking` trả 3 ô `unknown`, `free: null`. | Chưa đo với ESP32. | Chưa kiểm thử | — |
| **NFR5** *(Đa thiết bị)* | Chạy mượt trên trình duyệt Desktop & Mobile (`≥ 375px`), không vỡ khung | Mở trên Laptop (1920×1080) và điện thoại / DevTools Mobile (375×812). | Chrome headless mở 9 trang ở desktop 1920×1080; trang khách ở mobile 375×812 có `documentWidth=375`, không tràn ngang; 0 lỗi JavaScript. Chưa đo hiệu năng/độ mượt. | **Đạt phạm vi bố cục** | [nfr5-responsive.png](evidence/nfr5-responsive.png), [ui-checks.json](evidence/ui-checks.json) |
| **NFR6** *(Bảo mật)* | Mật khẩu băm `scrypt` + salt; token băm `SHA-256`; không lộ bí mật trong Git; WS kiểm tra token | Truy vấn SQL kiểm tra `password_hash`, `token_hash`; kiểm tra `git ls-files .env firmware/parking_node/config.h` rỗng; thử WS token sai. | DB có 2 mật khẩu dạng `scrypt:salt:hash`, 16 token hash 64 ký tự hex; `git ls-files` cho hai đường dẫn không có kết quả; WS token sai bị từ chối, customer gọi admin API trả `403`. | **Đạt** | [system-checks.json](evidence/system-checks.json) |
| **NFR7** *(Ổn định)* | Chạy liên tục `≥ 24 giờ` không reset thủ công; tỷ lệ bản tin đến đích `> 99%` | Lấy từ kết quả đợt Vận hành thử (`docs/testing/trial-operation-log.md`). | Chưa có đợt vận hành 24 giờ; không có tỷ lệ tin thực đo. | Chưa kiểm thử | — |

---

## 4. Kiểm thử 4 Kịch bản Điều kiện Bất lợi Bắt buộc (Mức 3)

### KB1 — Mất mạng / Rút nguồn ESP32 giữa chừng
- **Thao tác:** Đang `ONLINE` (Ô 1 `OCCUPIED`), rút nguồn ESP32; đồng thời gọi `POST /api/admin/barriers`.
- **Kết quả kỳ vọng:** Sau `~22,5s` Broker tự phát `offline` (LWT), Web báo `OFFLINE` + 3 ô chuyển `UNKNOWN`, API barie trả `503 Device offline`. Khi chỉ tắt Wi-Fi (còn nguồn), cổng RFID và LCD vẫn hoạt động bình thường nhờ Core 0/1 tách biệt và NVS.
- **Kết quả thực tế:** Chưa kiểm thử vì không có ESP32 để rút nguồn và đo LWT/IR. · **Bằng chứng:** —

### KB2 — Máy chủ Backend / Mosquitto dừng rồi chạy lại
- **Thao tác:** Nhấn `Ctrl+C` dừng Backend và Mosquitto trong 30 giây (cho 1 xe qua cổng ESP32 trong lúc tắt), sau đó bật lại.
- **Kết quả kỳ vọng:** ESP32 tự kết nối lại sau `3s`, đẩy lại bản tin `retained` (`slot`, `lot/summary`, `barrier/state`); bảng `slot_events` không bị nhân đôi bản ghi nếu trạng thái ô không đổi.
- **Kết quả thực tế:** Đã khởi động lại riêng backend khi broker chứa `access/passed` retained: số `gate_passages` cùng khóa giữ nguyên 1 và log ghi `ignored retained event`. Chưa dừng Mosquitto hoặc cho xe thật qua cổng khi backend tắt. · **Bằng chứng:** [system-checks.json](evidence/system-checks.json), [adverse-3-malformed.txt](evidence/adverse-3-malformed.txt)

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

Các mục Wokwi và thiết bị thật vẫn cần chạy theo thao tác ở bảng trên. Nhật ký vận hành 24 giờ nằm trong [trial-operation-log.md](trial-operation-log.md) và chưa có số đo.
