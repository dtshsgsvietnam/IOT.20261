# Nhật ký Vận hành Thử & Ba Chỉ tiêu Độ tin cậy (Bước 10)

> **Học phần:** IT4735 — IoT và Ứng dụng · **Nhóm:** Tulip  
> **Thiết bị thử nghiệm:** `esp32-01` (ESP32 DevKit V1 + RC522 + 5 IR + 2 Servo + LCD1602) → Mosquitto 2.x → Node.js Backend → PostgreSQL 16.

---

## 1. Cách thu thập log tự động

Chạy lệnh sau trên máy chủ trong suốt đợt vận hành thử (đã tắt chế độ Sleep trên Windows):

```powershell
mosquitto_sub -h 127.0.0.1 -t "parking/#" -F "%I %t %p" | Tee-Object -FilePath docs\testing\mqtt-trial.log
```

*(File thô `mqtt-trial.log` sinh ra lúc chạy lệnh ghi log có thể rất nặng nên không commit lên Git; chỉ lưu tổng hợp và ảnh chụp dòng log cuối cùng tại đây.)*

---

## 2. Nhật ký vận hành theo ngày

| Ngày | Thời điểm bắt đầu – kết thúc | Số bản tin kỳ vọng *(heartbeat 30s + sự kiện)* | Số bản tin nhận được tại Server | Mất kết nối *(thời điểm & thời lượng)* | Thao tác can thiệp thủ công | Hiện tượng bất thường quan sát được |
|---|---|---|---|---|---|---|
| Ngày 1 *(DD/MM/2026)* | `HH:MM` – `HH:MM` | `...` | `...` | `0 lần` | `0 lần` | Không có |
| Ngày 2 *(DD/MM/2026)* | `HH:MM` – `HH:MM` | `...` | `...` | `...` | `...` | `...` |
| ... | ... | ... | ... | ... | ... | ... |
| **Tổng cộng** | **`... giờ`** | **`...`** | **`...`** | **`... lần`** | **`... lần`** | — |

---

## 3. Tổng hợp 3 chỉ tiêu độ tin cậy (Theo mục 5.2.10 Chương 5)

| STT | Chỉ tiêu độ tin cậy | Công thức / Cách xác định | Kết quả đo được | Mục tiêu |
|---|---|---|---|---|
| 1 | **Tỷ lệ bản tin đến đích (%)** | `(Tổng số bản tin Server ghi nhận / Tổng số bản tin thiết bị đã phát theo uptime) × 100%` | **`... %`** | `> 99%` |
| 2 | **Thời gian hoạt động liên tục dài nhất không cần can thiệp** | Đọc giá trị `uptime` cực đại trong bản tin `parking/lot/summary` cuối cùng | **`... giờ ... phút`** (`uptime = ...s`) | `≥ 24 giờ` |
| 3 | **Số lần can thiệp thủ công** | Số lần phải nhấn nút reset, rút cắm lại nguồn hoặc khởi động lại dịch vụ bằng tay | **`... lần`** | `0 lần` |

---

## 4. Bằng chứng đối chiếu

- Ảnh chụp dòng log cuối cùng chứa `uptime` cực đại: `docs/testing/evidence/nfr7-uptime.png`
- Trích 5 dòng đầu & 5 dòng cuối của `mqtt-trial.log`:

```text
# (Dán 5 dòng đầu và 5 dòng cuối log tại đây sau khi kết thúc đợt chạy thử)
```
