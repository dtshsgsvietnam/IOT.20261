# 04. Hướng dẫn Sử dụng cho Người Vận hành (Operator Manual)

> **Hồ sơ bàn giao — Phần 4/6 (Mẫu 5.7.5, IT4735)**  
> Tài liệu viết dành cho **Nhân viên trực bãi xe (Admin)** và **Khách gửi xe (Customer)**, không yêu cầu kiến thức lập trình.

---

## 1. Hướng dẫn dành cho Khách gửi xe

### 1.1. Quy trình gửi xe và lấy xe tại bãi
1. **Trước khi vào bãi:** Quan sát màn hình LCD ngoài cổng (hoặc đăng nhập trang Web bãi đỗ trên điện thoại) để xem số chỗ còn nhận (`Free`). Nếu bãi báo **Hết chỗ (`Full`)**, vui lòng chờ xe khác ra.
2. **Đưa xe vào cổng vào:** Đỗ xe sát vị trí cảm biến cổng vào, chạm thẻ RFID lên đầu đọc thẻ.
   - Thẻ hợp lệ & còn chỗ → Thanh chắn barie tự động mở → Cho xe đi qua hẳn cổng → Thanh chắn tự động đóng lại sau 1,5 giây.
   - Đỗ xe vào bất kỳ ô trống nào (màu xanh lá trên bản đồ).
3. **Lấy xe ra khỏi bãi:** Đưa xe ra sát cổng ra, chạm lại thẻ RFID lên đầu đọc → Thanh chắn cổng ra mở → Cho xe đi qua → Hệ thống tự động kết thúc phiên gửi xe và tính phí.

### 1.2. Sử dụng trang Web Khách hàng
Truy cập địa chỉ Web của bãi xe và đăng nhập bằng tài khoản được cấp:
- **Trạng thái bãi đỗ:** Xem số chỗ còn trống, sơ đồ bãi 12 ô (chỉ A1, A2, A3 có cảm biến thật, 9 ô còn lại là minh họa) và trạng thái nổi bật **Xe của bạn đang trong bãi / ngoài bãi** kèm thời gian đã gửi.
- **Lịch sử ra/vào:** Tra cứu thời điểm vào, thời điểm ra và thời lượng của mọi lượt gửi trước đây.
- **Thanh toán:** Xem danh sách hóa đơn các lượt đã ra, tổng số tiền cần đóng, quét **mã QR chuyển khoản** và bấm nút **Báo đã chuyển khoản** để nhân viên xác nhận.
- **Thẻ & Tài khoản:** Kiểm tra mã thẻ RFID của mình, tình trạng khóa/mở và **đổi mật khẩu** đăng nhập định kỳ.

![Giao diện Khách hàng trên máy tính](../testing/evidence/fr6-customer-ui.png)

![Giao diện Khách hàng trên màn hình điện thoại](../testing/evidence/nfr5-responsive.png)

---

## 2. Hướng dẫn dành cho Nhân viên Quản lý (Admin)

Đăng nhập bằng tài khoản quản trị (`admin`) để sử dụng 5 màn hình điều hành:

### 2.1. Theo dõi bãi đỗ & Điều khiển barie từ xa (*Trạng thái bãi đỗ*)
- **Đọc màu sơ đồ ô đỗ:**
  - **Màu Xanh lá (`Trống`):** Ô không có xe.
  - **Màu Xanh dương (`Có xe`):** Ô đang có xe đỗ.
  - **Màu Xám (`Không xác định`):** Thiết bị cảm biến đang mất kết nối — **nhân viên phải ra kiểm tra thực địa**, không dựa vào số liệu hiển thị cho tới khi thiết bị kết nối lại (`ONLINE`).
- **Mở / Đóng barie từ xa:** Dùng cụm nút **Mở cổng vào / Đóng cổng vào / Mở cổng ra / Đóng cổng ra** trong trường hợp khẩn cấp hoặc hỗ trợ khách quên thẻ.
  - *Lưu ý an toàn:* Hệ thống sẽ **tự động từ chối lệnh Đóng** nếu cảm biến phát hiện đang có xe bên dưới thanh chắn để tránh làm hư hại phương tiện.
- **Theo dõi cảnh báo tức thì:** Khi có thẻ lạ quẹt vào cổng, bãi đầy hoặc thiết bị mất nguồn, bảng cảnh báo nổi góc màn hình và bảng *10 lượt quét thẻ gần nhất* sẽ cập nhật ngay lập tức.

![Giao diện Admin — Trạng thái bãi đỗ và Điều khiển Barie](../testing/evidence/fr11-remote-barrier.png)

### 2.2. Quản lý Phiên gửi xe & Khách hàng
- **Lịch sử ra/vào:** Tìm kiếm lượt gửi theo mã thẻ UID hoặc lọc theo khoảng ngày (`Từ ngày` – `Đến ngày`).
- **Khách hàng:** Bấm **Thêm khách hàng** để tạo tài khoản mới kèm mã thẻ RFID; bấm **Sửa** để cập nhật họ tên/SĐT; bấm **Khóa thẻ** khi khách báo mất thẻ *(danh sách thẻ mới được gửi ngay xuống ESP32 qua MQTT, cổng vào từ chối thẻ bị khóa; xe đang trong bãi vẫn quẹt ra được)*. Khi thêm khách phải đặt mật khẩu riêng và đánh dấu xác nhận khách đồng ý cho lưu thông tin. Khi khách ngừng dùng và yêu cầu xóa dữ liệu, bấm **Xóa** (không hoàn tác được, chỉ làm được khi xe đã ra khỏi bãi).

![Giao diện Admin — Lịch sử ra/vào và bộ lọc](../testing/evidence/fr7-sessions.png)

![Giao diện Admin — Quản lý khách hàng và thẻ RFID](../testing/evidence/fr8-customers.png)

### 2.3. Cài đặt bảng giá & Xác nhận Thanh toán (*Thanh toán*)
- Điều chỉnh chế độ tính phí (**Theo giờ** hoặc **Đồng giá theo lượt**), thời gian miễn phí đầu (`phút`) và thông tin tài khoản ngân hàng tạo mã QR.
- Khi khách bấm báo đã chuyển khoản QR, hóa đơn chuyển sang trạng thái **Chờ xác nhận** ngay trên màn hình Admin → nhân viên đối chiếu tiền vào tài khoản rồi bấm **Xác nhận đã thu tiền**.

![Giao diện Admin — Cài đặt bảng giá và xác nhận hóa đơn](../testing/evidence/fr12-billing-realtime.png)

### 2.4. Giám sát phần cứng (*Trạng thái phần cứng*)
- Kiểm tra trạng thái `ONLINE` / `OFFLINE` của bộ điều khiển cổng `esp32-01`, thời điểm nhận tín hiệu gần nhất và trạng thái đóng/mở thực tế của hai barie.

![Giao diện Admin — Giám sát trạng thái phần cứng](../testing/evidence/fr9-hardware.png)
