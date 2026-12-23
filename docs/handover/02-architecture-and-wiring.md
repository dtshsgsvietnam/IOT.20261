# 02. Kiến trúc Hệ thống và Sơ đồ Đấu nối Thực tế

> **Hồ sơ bàn giao — Phần 2/6 (Mẫu 5.7.5, IT4735)**

---

## 1. Kiến trúc tổng thể 4 lớp

```text
┌────────────────────────────────────────────────────────────────────────┐
│ LỚP 1 — THIẾT BỊ HIỆN TRƯỜNG (Cảm biến & Cơ cấu chấp hành)            │
│  • 5× IR LM393 (3 ô đỗ + cổng vào + cổng ra)                           │
│  • 1× Đầu đọc RFID RC522 (13.56 MHz, dùng chung cho 2 cổng)            │
│  • 2× Servo SG90 (barie cổng vào & cổng ra)                            │
│  • 1× Màn hình LCD 1602 + Module I2C (địa chỉ 0x27)                    │
└────────────────────────────────────────────────────────────────────────┘
          │ GPIO digital (IR) · SPI (RC522) · PWM (Servo) · I2C (LCD)
          ▼
┌────────────────────────────────────────────────────────────────────────┐
│ LỚP 2 — GATEWAY & XỬ LÝ BIÊN (Tích hợp trên ESP32 DevKit V1)           │
│  • Core 1: Đọc IR/RFID, debounce, điều khiển barie an toàn, lưu NVS    │
│  • Core 0: FreeRTOS network task, Wi-Fi 2.4GHz, MQTT 2 chiều + LWT     │
└────────────────────────────────────────────────────────────────────────┘
          │ Wi-Fi 802.11n · TCP/IP · MQTT 3.1.1 (cổng 1883, 8 nhóm topic)
          ▼
┌────────────────────────────────────────────────────────────────────────┐
│ LỚP 3 — MÁY CHỦ & LƯU TRỮ                                              │
│  • Eclipse Mosquitto 2.x (MQTT Broker)                                 │
│  • Backend Node.js + Express (25 REST API, MQTT client, Billing, WS)   │
│  • PostgreSQL 16 (14 bảng: accounts, customers, rfid_cards, slots,     │
│    sessions, gate_passages, pricing_config, payments, barriers...)     │
└────────────────────────────────────────────────────────────────────────┘
          │ HTTP REST JSON (cổng 3000) · WebSocket /ws?token=...
          ▼
┌────────────────────────────────────────────────────────────────────────┐
│ LỚP 4 — ỨNG DỤNG NGƯỜI DÙNG (React 18 + Vite)                          │
│  • Cổng Admin (5 trang): Bãi đỗ + Điều khiển barie, Phiên, Khách hàng, │
│    Thanh toán QR, Trạng thái phần cứng                                 │
│  • Cổng Khách hàng (4 trang): Bãi đỗ, Lịch sử, Thanh toán QR, Thẻ/TK  │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Bảng chân kết nối (Pinout Table — ESP32 DevKit V1, 30 chân)

| Thiết bị ngoại vi | Chân thiết bị | Chân ESP32 | Loại tín hiệu | Ghi chú đấu nối & Kỹ thuật quan trọng |
|---|---|---|---|---|
| **IR1** — Cổng vào | OUT | `GPIO32` | Digital Input | Mức tích cực `LOW` khi có xe (`IR_DETECTED_LEVEL = LOW`), debounce `80 ms` |
| **IR2** — Cổng ra | OUT | `GPIO33` | Digital Input | Mức tích cực `LOW`, debounce `80 ms`, chống kẹt khi hạ cần barie |
| **IR3** — Ô đỗ 1 | OUT | `GPIO34` | Digital Input (Input-only) | **Chỉ nhận input, KHÔNG có điện trở pull-up nội**; debounce `2000 ms` |
| **IR4** — Ô đỗ 2 | OUT | `GPIO35` | Digital Input (Input-only) | **Chỉ nhận input, KHÔNG có điện trở pull-up nội**; debounce `2000 ms` |
| **IR5** — Ô đỗ 3 | OUT | `GPIO27` | Digital Input | Debounce `2000 ms`, chỉ phục vụ hiển thị (không quyết định sức chứa bãi) |
| **Servo 1** — Barie vào | Signal (Cam) | `GPIO25` | PWM (`ESP32Servo`) | Đóng = `180°`, Mở = `90°`; khóa liên động không quay cùng lúc với Servo 2 |
| **Servo 2** — Barie ra | Signal (Cam) | `GPIO26` | PWM (`ESP32Servo`) | Đóng = `180°`, Mở = `90°`; cấp nguồn 5V ổn định, chung GND với ESP32 |
| **LCD 1602 I2C** | SDA / SCL | `GPIO21` / `GPIO22` | I2C (`0x27`) | Cấp nguồn `VIN` (5V) để màn hình đủ sáng và rõ độ tương phản |
| **RFID RC522** | SDA (SS) | `GPIO5` | SPI Chip Select | — |
| **RFID RC522** | SCK | `GPIO18` | SPI Clock | — |
| **RFID RC522** | MOSI | `GPIO23` | SPI MOSI | — |
| **RFID RC522** | MISO | `GPIO19` | SPI MISO | — |
| **RFID RC522** | RST | `GPIO4` | Digital Output | Chân reset module |
| **RFID RC522** | 3.3V / GND | `3V3` / `GND` | Nguồn 3.3V | **CẢNH BÁO: Bắt buộc cấp đúng 3.3V, tuyệt đối KHÔNG cắm 5V (cháy chip)** |

---

## 3. Sơ đồ mô phỏng & Ảnh chụp thực tế mô hình

- **Sơ đồ đấu nối chuẩn hóa (Wokwi):** Xem `firmware/wokwi/diagram.json`.
- **Ảnh chụp thực tế sa bàn đã lắp đặt:** *(Chèn ảnh thật vào `docs/testing/evidence/` sau khi cố định dây)*
  - `docs/testing/evidence/hardware-overview.jpg` — Toàn cảnh mô hình sa bàn bãi đỗ xe 3 ô + 2 cổng barie.
  - `docs/testing/evidence/hardware-wiring-closeup.jpg` — Cận cảnh bo ESP32, đầu đọc RC522 và đấu nối nguồn/tín hiệu.
