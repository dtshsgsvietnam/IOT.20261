# Hợp đồng MQTT

Tài liệu này là **nguồn sự thật duy nhất** về giao tiếp giữa thiết bị (firmware ESP32) và server (backend).
Firmware publish đúng như mô tả dưới đây; backend phải subscribe và đọc payload khớp đúng như vậy.

> **Quy tắc thay đổi:** muốn đổi topic hoặc payload thì sửa tài liệu này **trước**,
> sau đó sửa **cả** firmware lẫn backend trong cùng một đợt. Không tự đổi một đầu.

---

## 1. Thông số chung

| Mục | Giá trị |
|---|---|
| Broker | Mosquitto 2.x, chạy trên laptop, cổng `1883` (TCP, không TLS) |
| Xác thực | Anonymous (chỉ dùng trong mạng LAN của buổi demo) |
| Client ID thiết bị | Bằng `DEVICE_ID`, hiện tại là `esp32-01` |
| Keep-alive | 15 giây |
| QoS khi publish | 0 (thư viện PubSubClient chỉ hỗ trợ publish QoS 0) |
| Định dạng payload | JSON (UTF-8), riêng topic `status` là chuỗi thuần |
| Mã hoá số ô | Số nguyên bắt đầu từ 1: `1`, `2`, `3` |

### Các trường dùng chung trong payload JSON

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `device` | string | ID của thiết bị gửi tin, ví dụ `"esp32-01"` |
| `uptime` | number | Số giây kể từ khi ESP32 khởi động. **Không phải thời gian thực**: ESP32 không có đồng hồ. Backend tự gắn thời điểm nhận tin. |

---

## 2. Danh sách topic

| Topic | Hướng | Retained | Khi nào được gửi |
|---|---|---|---|
| `parking/slot/<1-3>/state` | Thiết bị → Server | **Có** | Trạng thái một ô đổi (đã qua debounce); gửi lại toàn bộ sau mỗi lần kết nối |
| `parking/gate/<in\|out>/event` | Thiết bị → Server | Không | Cảm biến cổng phát hiện xe / hết phát hiện xe |
| `parking/lot/summary` | Thiết bị → Server | **Có** | Có cảm biến bất kỳ đổi trạng thái; sau mỗi lần kết nối; định kỳ 30 giây (heartbeat) |
| `parking/device/<id>/status` | Thiết bị / Broker → Server | **Có** | `online` khi kết nối; `offline` do broker gửi thay khi thiết bị mất kết nối (Last Will) |

---

## 3. Chi tiết từng topic

### 3.1. Trạng thái ô đỗ: `parking/slot/<n>/state`

```json
{"slot":1,"state":"occupied","device":"esp32-01","uptime":120}
```

| Trường | Kiểu | Giá trị |
|---|---|---|
| `slot` | number | `1`–`3`, trùng với `<n>` trong topic |
| `state` | string | `"occupied"` (có xe) hoặc `"free"` (trống), luôn viết thường |

- **Retained:** client nào subscribe sau (ví dụ dashboard vừa mở) sẽ nhận ngay trạng thái hiện tại
  của cả 3 ô, không phải chờ xe tiếp theo ra/vào.
- **Debounce 900 ms:** cảm biến phải cho cùng kết quả 6 lần đọc liên tiếp (chu kỳ 150 ms)
  thì mới gửi. Người đi ngang qua hay xe đang lùi sẽ không làm ô nhảy trạng thái.

### 3.2. Sự kiện cổng: `parking/gate/<gate>/event`

```json
{"gate":"in","detected":true,"device":"esp32-01","uptime":120}
```

| Trường | Kiểu | Giá trị |
|---|---|---|
| `gate` | string | `"in"` (cổng vào) hoặc `"out"` (cổng ra), trùng với `<gate>` trong topic |
| `detected` | boolean | `true` khi xe bắt đầu che cảm biến, `false` khi xe đã đi khỏi |

- **Không retained:** đây là **sự kiện** (một chiếc xe vừa đi qua), không phải trạng thái.
  Nếu retained, client mới kết nối sẽ nhận lại một "xe đi qua" đã cũ và đếm sai.
- **Debounce 300 ms** (2 lần đọc): ngắn hơn ô đỗ để bắt kịp xe đi qua nhanh.
- Một lượt xe qua cổng tạo ra **hai** tin: `detected:true` rồi `detected:false`.
  Backend nên coi cặp `true → false` là một lượt xe.

### 3.3. Tổng quan bãi: `parking/lot/summary`

```json
{"total":3,"free":2,"device":"esp32-01","uptime":120}
```

| Trường | Kiểu | Giá trị |
|---|---|---|
| `total` | number | Tổng số ô thiết bị quản lý (hiện tại `3`) |
| `free` | number | Số ô đang trống, từ `0` đến `total` |

- Thiết bị tự tính `free`, để LCD tại bãi vẫn hiển thị đúng khi mất kết nối server.
- Gửi lại mỗi **30 giây** dù không có gì thay đổi. Đây là **heartbeat**: chứng tỏ thiết bị còn sống.

### 3.4. Trạng thái thiết bị: `parking/device/<id>/status`

Payload là **chuỗi thuần**, không phải JSON:

```
online
```
```
offline
```

- Khi kết nối thành công, thiết bị tự publish `online` (retained).
- Khi kết nối, thiết bị đăng ký với broker một **Last Will** là `offline` (QoS 1, retained).
  Nếu thiết bị mất điện hoặc mất mạng, broker không nhận được tin nào trong khoảng
  1,5 × keep-alive ≈ **22 giây** thì sẽ **tự publish `offline` thay cho thiết bị**.
- Nhờ đó server phân biệt được hai tình huống mà nhìn từ ngoài giống hệt nhau:
  **"ô đang trống"** và **"cảm biến đã chết"**.

---

## 4. Hướng dẫn cho backend

### Subscribe

```text
parking/slot/+/state
parking/gate/+/event
parking/lot/summary
parking/device/+/status
```

Hoặc gọn hơn là `parking/#` rồi phân loại theo topic. Ký tự `+` khớp đúng một cấp
(ví dụ `1`, `2`, `3`), `#` khớp mọi cấp phía sau.

### Lưu ý khi xử lý

1. **Kết hợp `status` với `slot`:** khi thiết bị `offline`, các tin slot retained trên broker
   vẫn còn nhưng đã cũ. Backend nên hiển thị các ô đó là **không xác định (UNKNOWN)**,
   không phải giữ nguyên `free`/`occupied`.
2. **Nhận trùng là bình thường:** sau mỗi lần kết nối lại, thiết bị gửi lại toàn bộ trạng thái.
   Backend nên so với trạng thái đang lưu và chỉ ghi lịch sử khi trạng thái **thật sự đổi**.
3. **Thời gian:** dùng thời điểm server nhận tin để lưu vào database, không dùng `uptime`.
4. **Bỏ qua tin sai định dạng:** JSON lỗi hoặc thiếu trường thì log cảnh báo và bỏ qua,
   không được làm backend dừng.

---

## 5. Thử bằng dòng lệnh

Nghe toàn bộ tin (thay `<IP>` bằng IP LAN của laptop chạy broker):

```powershell
D:\mosquitto\mosquitto_sub.exe -h <IP> -t "parking/#" -v
```

Giả lập thiết bị khi không có ESP32 (để test backend):

```powershell
D:\mosquitto\mosquitto_pub.exe -h <IP> -r -t "parking/slot/1/state" -m '{\"slot\":1,\"state\":\"occupied\",\"device\":\"esp32-01\",\"uptime\":10}'
D:\mosquitto\mosquitto_pub.exe -h <IP> -t "parking/gate/in/event" -m '{\"gate\":\"in\",\"detected\":true,\"device\":\"esp32-01\",\"uptime\":11}'
D:\mosquitto\mosquitto_pub.exe -h <IP> -r -t "parking/device/esp32-01/status" -m "online"
```

(`-r` = retained, dùng cho các topic có retained trong bảng mục 2.)

---

## 6. Mở rộng khi thêm cảm biến / thiết bị

Hợp đồng được thiết kế để mở rộng mà **không phá vỡ** phần đã có:

| Thêm gì | Cách làm |
|---|---|
| Thêm ô đỗ (ví dụ ô 4) | Dùng lại topic `parking/slot/4/state`, cùng payload. `total` trong summary tăng theo. Backend dùng `+` nên không cần sửa. |
| Thêm loại cảm biến mới | Tạo nhóm topic mới theo mẫu `parking/<loại>/<id>/<state\|event>` |
| Thêm ESP32 thứ hai | `DEVICE_ID` mới (ví dụ `esp32-02`); trường `device` trong payload cho biết tin đến từ thiết bị nào |
| Gửi lệnh xuống thiết bị (barrier) | Chưa triển khai; sẽ bổ sung một mục riêng trong tài liệu này trước khi code |

Quy tắc chọn **retained**: nếu tin mô tả **trạng thái hiện tại** (cái gì đang là) thì retained;
nếu tin mô tả **một việc vừa xảy ra** (sự kiện) thì không retained.
