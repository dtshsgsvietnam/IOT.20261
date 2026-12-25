# Bằng chứng kiểm thử

Đối chiếu trạng thái với [test-plan-and-results.md](../test-plan-and-results.md). Chỉ các tệp có thật mới được dùng làm bằng chứng. Ảnh `.png` là ảnh giao diện chụp bằng Chrome headless; kết quả lệnh và truy vấn DB được lưu dưới dạng `.txt`, `.md`, `.json`.

- `docker-one-command.md`: 4 dịch vụ Docker, API và frontend sau `docker compose up -d --build`.
- `unit-backend.txt`: đầu ra `npm test` ngày 24/12 (9/9); `unit-backend-2026-12-25.txt`: chạy lại sau khi thêm đồng bộ thẻ và sửa hóa đơn (12/12).
- `bug-pending-invoice.txt`: lỗi hóa đơn kẹt ở trạng thái chờ xác nhận, trước và sau khi sửa.
- `state-mismatch.txt`: thẻ lệch trạng thái ở cổng ra trên mạch thật.
- `fr8-new-card-web.png`, `fr8-locked-inside-web.png`: đã che cột số điện thoại.
- `01-postman-runner.md`: thống kê Newman (29 request, 49 assertion); báo cáo thô chứa token chỉ lưu tạm và đã xóa.
- `system-checks.json`: MQTT, WS, phân quyền, hash, thanh toán và 100+10 tin đột biến.
- `adverse-3-malformed.txt`: log backend bỏ qua bản tin lỗi và retained phát lại.
- `ui-checks.json`: 5 trang admin, 4 trang customer, kiểm thử tương tác thật trên UI (lọc lịch sử FR7, thêm/sửa/khóa khách hàng FR8, đổi mật khẩu hủy token FR6) và viewport mobile 375×812.
- `fr6-customer-ui.png`, `fr7-sessions.png`, `fr8-customers.png`, `fr9-hardware.png`, `fr11-remote-barrier.png`, `fr12-billing-realtime.png`, `nfr5-responsive.png`: ảnh trang thực tế; sự hiện diện của trang không chứng minh thao tác phần cứng tương ứng.

Ảnh Wokwi, ESP32, LCD, RFID và nhật ký vận hành 24 giờ sẽ được bổ sung sau khi chạy thử thiết bị.
