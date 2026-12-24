# 06. Hồ sơ An toàn Thông tin & Đánh giá Tuân thủ (Chương 4 — Mục 4.5.5)

> **Hồ sơ bàn giao — Phần 6/6 (Mẫu 5.7.5 & Bài tập 4.4, IT4735)**  
> **Phạm vi đánh giá:** Hệ thống Smart Parking (`ESP32 + Mosquitto + Node.js/Express + WebSocket + PostgreSQL + React`) trong môi trường triển khai mạng nội bộ (LAN demo) và định hướng triển khai thực tế.

---

## 1. Rà soát theo OWASP IoT Top 10 – 2018

| Mã | Nhóm điểm yếu OWASP | Phát hiện trên Smart Parking | Mức độ | Biện pháp đã triển khai / Hướng khắc phục |
|---|---|---|---|---|
| **I1** | Mật khẩu yếu, dễ đoán hoặc viết cứng | Không có mật khẩu mặc định viết cứng trong mã nguồn; `.env` và `config.h` đều nằm trong `.gitignore`. | Thấp | **Đã xử lý:** Bắt buộc mật khẩu `≥ 8` ký tự, băm `scrypt` + salt 16 byte ngẫu nhiên + so sánh `timingSafeEqual` (`backend/src/security.js`). |
| **I2** | Dịch vụ mạng thiếu an toàn | PostgreSQL chỉ bind `127.0.0.1:5432`; ESP32 không mở Telnet/HTTP server. Tuy nhiên Mosquitto đang mở `0.0.0.0:1883` trong LAN. | Trung bình | **Đang giới hạn LAN:** Chỉ dùng trong mạng Hotspot nội bộ; triển khai thật tắt `1883` ra ngoài, chỉ mở `8883` (TLS). |
| **I3** | Giao diện hệ sinh thái thiếu an toàn | Toàn bộ REST API quản trị/khách hàng và WebSocket `/ws` đều yêu cầu Bearer token hợp lệ. | Thấp | **Đã xử lý:** Phân quyền RBAC (`admin` / `customer`), cô lập dữ liệu theo `req.user.customer_id`, WS check `Origin === CORS_ORIGIN` và tự đóng `1008` khi token hết hạn, tính phí gửi xe tại server chống sửa giá client. |
| **I4** | Thiếu cơ chế cập nhật an toàn | ESP32 hiện nạp firmware trực tiếp qua USB, chưa triển khai OTA có ký số. | Trung bình | **Rủi ro còn lại:** Triển khai thực tế sẽ dùng HTTPS OTA có xác minh chữ ký số & chống hạ cấp phiên bản (anti-rollback). |
| **I5** | Dùng thành phần lỗi thời | Dùng `postgres:16-alpine`, Node 22/24, `express@^5.1.0`, `mqtt@^5.18.0`, `ws@^8.18.0` có lockfile `package-lock.json`. | Thấp | **Đã kiểm soát:** Khóa phiên bản qua lockfile và rà soát định kỳ bằng `npm audit`. |
| **I6** | Bảo vệ quyền riêng tư không đầy đủ | Lưu họ tên, SĐT và lịch sử giờ ra/vào bãi của khách hàng (dữ liệu cá nhân theo Luật BVDLCN 2025). | Trung bình | **Đã tách quyền truy cập:** Chỉ chính khách hàng và Admin thấy dữ liệu; triển khai thật cần bổ sung điều khoản đồng ý thu thập và chính sách xóa dữ liệu định kỳ. |
| **I7** | Truyền và lưu trữ dữ liệu thiếu an toàn | Kênh MQTT giữa ESP32 ↔ Broker đang chạy cổng `1883` không mã hóa (cleartext) và HTTP cục bộ. | **Cao** *(nếu ra ngoài LAN)* | **Rủi ro còn lại trong LAN demo:** Khắc phục khi triển khai thật bằng CA nội bộ (OpenSSL X.509), bật **MQTTS cổng `8883` + mTLS** trên Mosquitto & `WiFiClientSecure` trên ESP32 (đồng bộ NTP trước khi bắt tay TLS, **không** dùng `setInsecure()`), và HTTPS/WSS sau reverse proxy Nginx. |
| **I8** | Thiếu quản lý thiết bị | Đã lập danh sách tài sản (`03-asset-inventory.md`), giám sát `online/offline` qua Last Will và bảng `mqtt_devices`. | Thấp | **Đã xử lý ở mức cơ bản:** Có quản lý định danh `esp32-01` và thời điểm `last_seen_at`. |
| **I9** | Cấu hình mặc định thiếu an toàn | `.env.example` buộc người dùng tự đặt mật khẩu (`POSTGRES_PASSWORD:?`), không chạy được nếu bỏ trống; Express tắt header `x-powered-by` và giới hạn JSON `32kb`. | Thấp | **Đã xử lý** trong `infra/postgres/compose.yml` và `backend/src/app.js`. |
| **I10** | Thiếu gia cố vật lý | Mô hình học tập dùng breadboard đặt hở; chưa mã hóa flash/secure boot (eFuse không thể đảo ngược). | Trung bình | **Chấp nhận trong phạm vi đồ án:** Triển khai thực tế đặt bo trong tủ điện có khóa niêm phong, vô hiệu hóa cổng gỡ lỗi và bật Flash Encryption / Secure Boot trên bo sản xuất. |

---

## 2. Danh mục Kiểm tra An toàn 12 Mục trước khi Bàn giao (Slide 67–68 Chương 4)

| STT | Yêu cầu kiểm tra (Mục 4.5.5) | Trạng thái | Bằng chứng / Lý do & Kế hoạch khắc phục |
|---|---|---|---|
| 1 | Đã đổi toàn bộ mật khẩu mặc định của mọi thành phần (thiết bị, broker, CSDL, bảng điều khiển) | **Đã làm** *(DB & Web)* / **Chưa làm** *(Broker)* | DB & tài khoản `admin`/`demo` bắt buộc đặt mật khẩu riêng `≥ 8` ký tự qua `.env` (kiểm chứng ngày 24/12/2026 trong [`system-checks.json`](../testing/evidence/system-checks.json): 2 tài khoản lưu `scrypt`, 16 token lưu `SHA-256`). Broker đang để `allow_anonymous true` trong LAN demo; triển khai thật bật `password_file` + chứng thư. |
| 2 | Mỗi thiết bị có danh tính riêng, không dùng chung mã thông báo hoặc khóa | **Đã làm** *(Định danh logic)* | Thiết bị định danh riêng bằng `DEVICE_ID = "esp32-01"` (hỗ trợ mở rộng `esp32-02...`); khi bật mTLS sẽ cấp cặp khóa X.509 riêng từng thiết bị. |
| 3 | Toàn bộ kênh truyền dữ liệu đã bật mã hóa; không còn cổng không mã hóa mở ra ngoài mạng nội bộ | **Chưa làm** *(Rủi ro còn lại)* | Hệ thống chạy trong mạng Hotspot LAN cô lập; chưa bật TLS (`8883` / `443`). Giải pháp kỹ thuật đã thiết kế theo mục 4.4.3 (CA nội bộ + Mosquitto `listener 8883` + Nginx HTTPS/WSS). |
| 4 | Thiết bị xác minh chứng thư máy chủ; không còn lệnh tắt xác minh (`setInsecure()`) trong mã nguồn | **Không áp dụng** *(hiện tại)* | Chưa dùng `WiFiClientSecure`; kiểm tra toàn bộ `firmware/parking_node/parking_node.ino` xác nhận **không** chứa `setInsecure()`. Khi nâng lên MQTTS sẽ nạp `CA_CERT` + đồng bộ NTP. |
| 5 | Không còn thông tin bí mật nào nằm trong mã nguồn hoặc kho mã Git | **Đã làm** | File `.env` và `firmware/parking_node/config.h` được loại trừ trong `.gitignore`; kiểm chứng ngày 24/12/2026 với `git ls-files .env firmware/parking_node/config.h` trả về rỗng (xem [`test-plan-and-results.md`](../testing/test-plan-and-results.md)). |
| 6 | API có xác thực và phân quyền; đã kiểm chứng người dùng không truy vấn được dữ liệu đơn vị/vai trò khác | **Đã làm** | Xác thực Bearer token (hash `SHA-256` trong `auth_tokens`), phân quyền `role('admin')`/`role('customer')`, lọc truy vấn theo `req.user.customer_id`. Đã kiểm chứng tự động ngày 24/12/2026 qua Newman ([`01-postman-runner.md`](../testing/evidence/01-postman-runner.md): `401`/`403`) và [`system-checks.json`](../testing/evidence/system-checks.json) (WS token sai bị từ chối, customer không nhận `access:event` của Admin). |
| 7 | Đã đóng mọi cổng và dịch vụ mạng không cần thiết trên thiết bị và máy chủ | **Đã làm** | ESP32 không mở cổng lắng nghe nào (chỉ kết nối outbound tới Broker); PostgreSQL chỉ bind `127.0.0.1:5432` không mở ra LAN. |
| 8 | Có cơ chế cập nhật firmware từ xa, có xác minh chữ ký và phương án quay lui | **Chưa làm** *(Rủi ro còn lại)* | Mô hình đồ án nạp qua USB để tiện kiểm thử; không mở OTA không mã hóa. Giai đoạn triển khai thực tế áp dụng OTA kéo qua HTTPS kèm chữ ký số. |
| 9 | Có danh sách tài sản ghi nhận vị trí, phiên bản firmware, thông tin định danh | **Đã làm** | Lưu đầy đủ tại `docs/handover/03-asset-inventory.md` và bảng `mqtt_devices` trên DB. |
| 10 | Có ghi nhật ký truy cập và thao tác quản trị tại nơi người dùng thường không xóa được | **Đã làm một phần** | Mọi lượt quẹt thẻ (`card_scans`), lượt qua cổng (`gate_passages`), lệnh điều khiển barie (`barrier_commands` có cột `requested_by`) và xác nhận thanh toán (`payments` có cột `confirmed_by`) đều lưu PostgreSQL dạng chỉ ghi thêm, không có API xóa. |
| 11 | Đã xác định thời hạn lưu trữ dữ liệu và cơ chế xóa dữ liệu khi hết hạn | **Đã làm** *(Chính sách)* | Token đăng nhập tự hết hạn sau `TOKEN_HOURS` (mặc định 12h) và bị hủy toàn bộ khi đổi mật khẩu. Chính sách đề xuất cho vận hành thật: lưu dữ liệu phiên & thanh toán tối thiểu 12 tháng, log quét thẻ thô 90 ngày rồi lưu trữ nén/xóa định kỳ. |
| 12 | Đã xác định căn cứ pháp lý thu thập dữ liệu; cơ chế đồng ý và xóa dữ liệu cá nhân | **Đã xác định** | Đối chiếu **Luật Bảo vệ dữ liệu cá nhân năm 2025** (hiệu lực 01/01/2026) và **Luật An ninh mạng số 116/2025/QH15** (hiệu lực 01/07/2026): họ tên, SĐT và lịch sử thời gian gửi xe là dữ liệu cá nhân; chỉ thu thập khi khách đăng ký làm thẻ (có sự đồng ý) và cho phép xóa/hủy tài khoản (`ON DELETE CASCADE`) khi khách ngừng sử dụng dịch vụ. |
