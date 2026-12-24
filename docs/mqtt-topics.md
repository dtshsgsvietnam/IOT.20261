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
| Tiền tố topic | Bằng `MQTT_TOPIC_PREFIX`, mặc định `parking`. Khi chạy Wokwi trên broker công cộng thì đổi thành tiền tố riêng (ví dụ `nhomX/parking`). Mọi topic bên dưới viết với tiền tố mặc định. |
| Keep-alive | 15 giây |
| QoS khi publish | 0 (thư viện PubSubClient chỉ hỗ trợ publish QoS 0) |
| Định dạng payload | JSON (UTF-8), riêng topic `status` là chuỗi thuần |
| Mã hoá số ô | Số nguyên bắt đầu từ 1: `1`, `2`, `3` |
| Định dạng UID thẻ | Chữ hex in hoa, các byte cách nhau bằng dấu cách, ví dụ `"3A AB 26 35"` |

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
| `parking/access/event` | Thiết bị → Server | Không | Mỗi lần quẹt thẻ được xử lý: cho phép hoặc từ chối |
| `parking/access/passed` | Thiết bị → Server | Không | Xe đã thực sự đi qua cổng sau khi barie mở |
| `parking/lot/summary` | Thiết bị → Server | **Có** | Có xe đi qua cổng; lệnh Serial `x`; sau mỗi lần kết nối; định kỳ 30 giây (heartbeat) |
| `parking/device/<id>/status` | Thiết bị / Broker → Server | **Có** | `online` khi kết nối; `offline` do broker gửi thay khi thiết bị mất kết nối (Last Will) |
| `parking/device/<id>/barrier/command` | Backend → Thiết bị | Không | Admin gửi lệnh mở/đóng một cổng |
| `parking/device/<id>/cards` | Backend → Thiết bị | **Có** | Danh sách thẻ hợp lệ; gửi khi backend kết nối broker và mỗi lần web thêm/đổi/khóa thẻ |
| `parking/device/<id>/barrier/ack` | Thiết bị → Backend | Không | Chấp nhận hoặc từ chối lệnh, theo `id` |
| `parking/device/<id>/barrier/<in|out>/state` | Thiết bị → Backend | **Có** | Trạng thái thực của hai barrier, gửi lại khi kết nối |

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
- **Debounce 2 giây:** cảm biến phải giữ nguyên kết quả liên tục 2 giây thì mới gửi.
  Người đi ngang qua hay xe đang lùi sẽ không làm ô nhảy trạng thái.
- IR ô **chỉ để hiển thị** (LCD và dashboard). Nó **không** ảnh hưởng tới cổng và không dùng để tính `free` trong summary.

### 3.2. Kết quả quẹt thẻ: `parking/access/event`

```json
{"uid":"3A AB 26 35","gate":"in","result":"granted","reason":"ok","device":"esp32-01","uptime":120}
```

| Trường | Kiểu | Giá trị |
|---|---|---|
| `uid` | string | UID của thẻ vừa quẹt |
| `gate` | string | `"in"` (cổng vào), `"out"` (cổng ra) hoặc `"unknown"` (không đoán được cổng, chỉ gặp với thẻ lạ) |
| `result` | string | `"granted"` (mở barie) hoặc `"denied"` (từ chối) |
| `reason` | string | Lý do, xem bảng dưới |

| `reason` | `result` | `gate` | Ý nghĩa |
|---|---|---|---|
| `ok` | `granted` | `in` / `out` | Hợp lệ, barie mở |
| `state_mismatch` | `granted` | `out` | Thẻ đang ghi "ngoài bãi" nhưng xe ở cổng ra. Vẫn mở để không nhốt xe; trạng thái thẻ sẽ đúng lại khi xe qua. Backend nên ghi cảnh báo. |
| `already_inside` | `denied` | `in` | Thẻ đang ghi "trong bãi" mà lại vào lần nữa |
| `full` | `denied` | `in` | Bãi đầy |
| `unknown_card` | `denied` | `in` / `out` / `unknown` | Thẻ không có trong danh sách. Cổng đoán theo IR: chỉ một cổng có xe thì là cổng đó, còn lại là `unknown` |

- **Không retained:** đây là **sự kiện**, không phải trạng thái.
- Tin `granted` chỉ nghĩa là **barie đã mở**, chưa chắc xe đã đi qua. Xe qua thật thì có thêm tin `access/passed` (mục 3.3).
- Thẻ hợp lệ được quẹt khi chưa có xe ở cổng nào thì **chưa** gửi tin. Thiết bị giữ thẻ trong 10 giây chờ xe tới cổng,
  rồi mới quyết định và gửi tin. Hết 10 giây không có xe thì bỏ, không gửi gì.
- Mở barie bằng tay (lệnh Serial `v` / `r`) **không** tạo tin `access/event`.

### 3.3. Xe đã qua cổng: `parking/access/passed`

```json
{"uid":"3A AB 26 35","gate":"in","device":"esp32-01","uptime":125}
```

| Trường | Kiểu | Giá trị |
|---|---|---|
| `uid` | string | UID của thẻ đã mở barie. **Chuỗi rỗng `""`** nếu barie được mở tay, không qua thẻ |
| `gate` | string | `"in"` hoặc `"out"` |

- Gửi **đúng một lần** cho mỗi lần barie mở, khi IR cổng thấy xe rồi hết thấy xe.
  Đây là lúc thiết bị đổi trạng thái thẻ (trong bãi ↔ ngoài bãi).
- Barie mở mà 10 giây không có xe qua thì tự đóng, **không** gửi tin này.
- **Không retained**, cùng lý do với mục 3.2.
- Ngay sau tin này, thiết bị gửi lại `lot/summary`.

### 3.4. Tổng quan bãi: `parking/lot/summary`

```json
{"capacity":3,"inside":1,"free":2,"full":false,"device":"esp32-01","uptime":120}
```

| Trường | Kiểu | Giá trị |
|---|---|---|
| `capacity` | number | Tổng số chỗ của bãi (hiện tại `3`) |
| `inside` | number | Số xe đang trong bãi = số thẻ "trong bãi" + số xe vào không thẻ (mở tay) |
| `free` | number | Số xe còn nhận thêm = `capacity − inside`, không nhỏ hơn `0` |
| `full` | boolean | `true` khi `inside ≥ capacity`. Lúc này cổng vào từ chối thẻ với lý do `full` |

- Số liệu tính theo **xe đi qua cổng**, không theo IR ô. Vì vậy `free` có thể khác số ô IR đang báo trống
  (ví dụ xe đã vào nhưng chưa đỗ vào ô).
- Thiết bị tự tính, để LCD tại bãi vẫn hiển thị đúng khi mất kết nối server.
  Trạng thái thẻ lưu trong bộ nhớ flash (NVS), mất điện không mất.
- Gửi lại mỗi **30 giây** dù không có gì thay đổi. Đây là **heartbeat**: chứng tỏ thiết bị còn sống.

### 3.5. Trạng thái thiết bị: `parking/device/<id>/status`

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
parking/access/event
parking/access/passed
parking/lot/summary
parking/device/+/status
parking/device/+/barrier/ack
parking/device/+/barrier/+/state
```

Hoặc gọn hơn là `parking/#` rồi phân loại theo topic. Ký tự `+` khớp đúng một cấp
(ví dụ `1`, `2`, `3`), `#` khớp mọi cấp phía sau.

### Lưu ý khi xử lý

1. **Kết hợp `status` với `slot`:** khi thiết bị `offline`, các tin slot retained trên broker
   vẫn còn nhưng đã cũ. Backend nên hiển thị các ô đó là **không xác định (UNKNOWN)**,
   không phải giữ nguyên `free`/`occupied`.
2. **Phiên gửi xe dựa vào `access/passed`, không dựa vào `access/event`:** `passed` với `gate:"in"` thì mở phiên,
   `gate:"out"` thì đóng phiên của thẻ đó. `event` chỉ dùng để ghi lịch sử quẹt thẻ và cảnh báo
   (thẻ lạ, bãi đầy, `state_mismatch`).
3. **`uid` rỗng:** xe qua cổng do mở tay, không gắn với thẻ nào. Backend ghi lại lượt xe nhưng không gắn vào phiên của thẻ nào.
4. **Mất tin khi mất mạng:** thiết bị **bỏ** các sự kiện (`access/event`, `access/passed`) xảy ra lúc mất kết nối,
   chỉ gửi lại trạng thái retained (`slot`, `summary`) khi kết nối lại. Nếu số phiên đang mở lệch với
   `inside` trong summary thì tin vào `summary`, vì thiết bị mới là nơi giữ trạng thái thẻ.
5. **Nhận trùng là bình thường:** sau mỗi lần kết nối lại, thiết bị gửi lại toàn bộ trạng thái.
   Backend nên so với trạng thái đang lưu và chỉ ghi lịch sử khi trạng thái **thật sự đổi**.
6. **Thời gian:** dùng thời điểm server nhận tin để lưu vào database, không dùng `uptime`.
7. **Bỏ qua tin sai định dạng:** JSON lỗi hoặc thiếu trường thì log cảnh báo và bỏ qua,
   không được làm backend dừng.

---

## 5. Thử bằng dòng lệnh

Nghe toàn bộ tin (thay `<IP>` bằng IP LAN của laptop chạy broker):

```powershell
D:\mosquitto\mosquitto_sub.exe -h <IP> -t "parking/#" -v
```

Giả lập thiết bị khi không có ESP32 (để test backend):

```powershell
D:\mosquitto\mosquitto_pub.exe -h <IP> -r -t "parking/device/esp32-01/status" -m "online"
D:\mosquitto\mosquitto_pub.exe -h <IP> -r -t "parking/slot/1/state" -m '{\"slot\":1,\"state\":\"occupied\",\"device\":\"esp32-01\",\"uptime\":10}'
D:\mosquitto\mosquitto_pub.exe -h <IP> -t "parking/access/event" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"result\":\"granted\",\"reason\":\"ok\",\"device\":\"esp32-01\",\"uptime\":11}'
D:\mosquitto\mosquitto_pub.exe -h <IP> -t "parking/access/passed" -m '{\"uid\":\"3A AB 26 35\",\"gate\":\"in\",\"device\":\"esp32-01\",\"uptime\":14}'
D:\mosquitto\mosquitto_pub.exe -h <IP> -r -t "parking/lot/summary" -m '{\"capacity\":3,\"inside\":1,\"free\":2,\"full\":false,\"device\":\"esp32-01\",\"uptime\":14}'
```

(`-r` = retained, dùng cho các topic có retained trong bảng mục 2.)

---

## 6. Mở rộng khi thêm cảm biến / thiết bị

Hợp đồng được thiết kế để mở rộng mà **không phá vỡ** phần đã có:

| Thêm gì | Cách làm |
|---|---|
| Thêm ô đỗ (ví dụ ô 4) | Dùng lại topic `parking/slot/4/state`, cùng payload. `capacity` trong summary tăng theo. Backend dùng `+` nên không cần sửa. |
| Thêm loại cảm biến mới | Tạo nhóm topic mới theo mẫu `parking/<loại>/<id>/<state\|event>` |
| Thêm ESP32 thứ hai | `DEVICE_ID` mới (ví dụ `esp32-02`); trường `device` trong payload cho biết tin đến từ thiết bị nào |
| Gửi lệnh xuống barrier | Đã triển khai qua MQTT, xem mục 6.1 |
| Đồng bộ danh sách thẻ | Đã triển khai qua MQTT, xem mục 6.2 |

Quy tắc chọn **retained**: nếu tin mô tả **trạng thái hiện tại** (cái gì đang là) thì retained;
nếu tin mô tả **một việc vừa xảy ra** (sự kiện) thì không retained.

### 6.1. Điều khiển barrier từ web

Admin gọi `POST /api/admin/barriers` với `{ "gate": "in", "action": "open" }` (hoặc `out` / `close`). Backend kiểm tra quyền, broker và thiết bị online, rồi publish QoS 1, **không retained**:

```text
Topic: parking/device/esp32-01/barrier/command
Payload: {"id":"550e8400-e29b-41d4-a716-446655440000","gate":"in","action":"open"}
```

ESP32 nhận ở network task, chuyển lệnh sang hàng đợi main loop. Nó trả lời:

```text
Topic: parking/device/esp32-01/barrier/ack
Payload: {"id":"550e8400-e29b-41d4-a716-446655440000","gate":"in","action":"open","status":"accepted","reason":"queued","device":"esp32-01","uptime":120}
```

`status` là `accepted` hoặc `rejected`; lý do từ chối gồm `busy`, `full`, `obstacle`. ACK chỉ xác nhận lệnh được nhận/chấp thuận. Trạng thái chuyển động thực tế được publish **retained** tại `parking/device/<id>/barrier/<in|out>/state`:

```json
{"gate":"in","state":"opening","device":"esp32-01","uptime":120}
```

`state` là `closed`, `opening`, `open`, `wait_close`, `closing`. Lệnh đóng bị từ chối khi IR cổng còn phát hiện xe. Firmware vẫn tự đóng sau khi xe qua hoặc 10 giây không thấy xe; backend/web không tự giả lập việc đóng. Mở cổng vào bằng web vẫn kiểm tra bãi đầy theo số xe của firmware. Mở thủ công thành công và có xe qua sẽ gửi `access/passed` với UID rỗng, được tính là xe không thẻ.

Broker hiện cho phép kết nối anonymous trên LAN lớp học, nên ai trong mạng cũng gửi được lệnh barrier và danh sách thẻ. Chỉ chạy trên mạng tin cậy; khi triển khai ngoài LAN cần xác thực broker và TLS.

### 6.2. Đồng bộ danh sách thẻ từ web

Web là nơi quản lý thẻ. Backend publish **toàn bộ** danh sách thẻ hợp lệ (không bị khóa), QoS 1, **retained**:

```text
Topic: parking/device/esp32-01/cards
Payload: {"cards":["3A AB 26 35","FA 12 ED 9E"]}
```

- Gửi cả danh sách chứ không gửi từng thay đổi: thiết bị mất mạng rồi nối lại chỉ cần nhận tin retained mới nhất là đúng.
- Tối đa 20 thẻ. Backend bỏ qua UID không đúng định dạng ở mục 1.
- Thiết bị lưu danh sách vào NVS, nên mất mạng hoặc mất điện cổng vẫn chạy. `ALLOWED_UIDS` trong firmware chỉ dùng khi thiết bị **chưa từng** nhận danh sách.
- Thẻ bị khóa hoặc bị đổi khi xe **đang trong bãi**: vẫn cho **ra**, sau đó mới bị từ chối. Thẻ bị từ chối báo `reason` là `unknown_card`, vì thiết bị chỉ biết thẻ không có trong danh sách.
- Payload sai định dạng thì thiết bị bỏ qua và giữ danh sách cũ.
