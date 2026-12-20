# Frontend Smart Parking (phần Tuấn)

Giao diện Web quản lý bãi đỗ xe thông minh xây dựng bằng **React 18 + Vite + React Router**, tích hợp đầy đủ REST API, WebSocket Realtime và tuân thủ ràng buộc phần cứng/giao thức trong [`docs/mqtt-topics.md`](../docs/mqtt-topics.md).

## Toàn bộ tính năng đã hoàn thiện

### 1. Chung
- **Đăng nhập (`/login`)**: 1 form chung cho cả Admin và Khách hàng (`POST /api/auth/login`), lưu Bearer Token vào `localStorage`, tự kiểm tra phiên qua `GET /api/auth/me` và phân quyền route theo `role` (`admin` / `customer`).
- **Đăng xuất**: Nút đăng xuất đặt ở góc trên bên phải thanh header (`POST /api/auth/logout`).

### 2. Màn hình Admin (5 thanh điều hướng dọc)
1. **Trạng thái bãi đỗ (`/admin/parking`)**: Hiển thị số chỗ trống còn nhận / tổng số chỗ, sơ đồ 3 ô đỗ đổi màu theo cảm biến (`free` / `occupied` / `unknown`), chế độ đổi trạng thái ô mẫu, bảng 10 log quét thẻ mới nhất và cụm **Điều khiển Barie thủ công** (Mở/Đóng barie cổng vào & cổng ra, tự động hạ thanh chắn sau 10 giây khớp `NO_CAR_CLOSE_MS` trên ESP32).
2. **Lịch sử ra/vào (`/admin/sessions`)**: Bảng toàn bộ lượt check-in / check-out có phân trang, tìm kiếm & lọc theo mã UID và khoảng ngày (`from`, `to`), kèm thao tác check-in / check-out thủ công.
3. **Khách hàng (`/admin/customers`)**: Danh sách khách hàng có tìm kiếm nhanh, form thêm khách hàng mới kèm mã thẻ RFID, modal sửa thông tin, modal đổi mã thẻ UID và nút khóa / mở khóa thẻ.
4. **Thanh toán (`/admin/billing`)**: Cài đặt bảng giá gửi xe (theo giờ hoặc đồng giá theo lượt, thời gian miễn phí đầu, tài khoản ngân hàng nhận QR), danh sách hóa đơn tự động tính phí và nút **Xác nhận đã thu tiền**.
5. **Trạng thái phần cứng (`/admin/hardware`)**: Giám sát tình trạng `ONLINE` / `OFFLINE` (Last Will) của Gateway `esp32-01`, đầu đọc RFID `RC522`, 2 động cơ Servo barie, 5 cảm biến hồng ngoại IR và màn hình LCD 1602 theo đúng sơ đồ chân GPIO và topic MQTT.

### 3. Màn hình Khách hàng (4 thanh điều hướng dọc)
1. **Trạng thái bãi đỗ (`/customer/parking`)**: Hiển thị nổi bật trạng thái xe của mình (**Trong bãi** kèm thời gian gửi / **Ngoài bãi**), số chỗ trống và sơ đồ 3 ô đỗ.
2. **Lịch sử ra/vào (`/customer/sessions`)**: Bảng lịch sử check-in / check-out của riêng tài khoản đang đăng nhập, có lọc nhanh theo trạng thái.
3. **Thanh toán (`/customer/billing`)**: Hiển thị tổng phí cần đóng, bảng diễn giải cách tính tiền chi tiết, **Mã QR thanh toán** (hỗ trợ cả bộ tạo QR chuẩn ISO/IEC 18004 thuần JS chạy Offline trong mạng LAN lẫn VietQR ngân hàng), nút báo đã chuyển khoản và bảng lịch sử hóa đơn đã thanh toán.
4. **Thẻ & Tài khoản (`/customer/account`)**: Hiển thị thẻ RFID trực quan (UID, trạng thái khóa/hoạt động), hồ sơ cá nhân và form đổi mật khẩu (`POST /api/customer/change-password`).

### 4. Ghép API Backend & WebSocket Realtime
- Tích hợp đầy đủ REST API với nhánh `feature/backend-mvp` (tự động fallback thông minh từ dữ liệu phiên gửi xe thật đối với các route mở rộng giai đoạn 2 khi Backend chưa bật).
- Kết nối **WebSocket Realtime** (`/ws` hoặc `VITE_WS_URL`) tự động kết nối lại, đồng bộ tức thì trạng thái bãi và hiển thị popup **cảnh báo lỗi** nổi góc màn hình cho các sự kiện: **thẻ lạ (`unknown_card`)**, **thẻ bị khóa (`locked_card`)**, **bãi hết chỗ (`full`)** và **thiết bị mất kết nối (`offline` Last Will)**.

## Cách chạy tại máy phát triển

```powershell
cd frontend
npm install
npm run dev
```

Ứng dụng chạy tại `http://localhost:5173` (khớp với `CORS_ORIGIN=http://localhost:5173` của Backend) và proxy sẵn `/api` cùng `/ws` sang `http://localhost:3000`.
