# Nhật ký Vận hành Thử & Ba Chỉ tiêu Độ tin cậy (Bước 10)

> **Học phần:** IT4735 — IoT và Ứng dụng · **Nhóm:** Tulip  
> **Thiết bị thử nghiệm:** `esp32-01` (ESP32 DevKit V1 + RC522 + 5 IR + 2 Servo + LCD1602) → Mosquitto 2.x → Node.js Backend → PostgreSQL 16.

---

## 1. Cách thu thập log tự động

Chạy lệnh sau trên máy chủ trong suốt đợt vận hành thử (đã tắt chế độ Sleep trên Windows):

```powershell
mosquitto_sub -h 127.0.0.1 -t "parking/#" -F "%U %r %t %p" | Tee-Object -FilePath docs\testing\mqtt-trial.log
```

*(File thô `mqtt-trial.log` sinh ra lúc chạy lệnh ghi log có thể rất nặng nên không commit lên Git; chỉ lưu tổng hợp và phần trích tại đây.)*

---

## 2. Nhật ký vận hành theo ngày

| Đoạn | Bắt đầu – kết thúc | Bản tin định kỳ phải có *(30s/bản tin)* | Nhận được | Mất kết nối | Can thiệp thủ công | Hiện tượng quan sát được |
|---|---|---|---|---|---|---|
| 1 | 23:40 (24/12) – 02:40 (25/12/2026) | 360 | 356 | 3 lần: 00:42, 00:50, 01:26 | 0 lần | ESP32 khởi động lúc 23:31:47, trước khi ghi log |
| 2 | 02:40 – 07:01 (25/12/2026) | 522 | 443 | 58 lần, đều từ 05:08 trở đi, dày nhất 06:10–06:50 | 1 lần lúc 02:40: chuyển ESP32 từ USB laptop sang nguồn khác | Hơn một nửa số lần ngắt, broker ghi `exceeded timeout`; ESP32 không khởi động lại, laptop không rớt Wi-Fi. Chưa rõ nguyên nhân |
| **Tổng** | **7 giờ 21 phút** | **882** | **799** | **61 lần, khoảng 23 phút, lâu nhất 193 s** | **1 lần** | — |

*(Không tính các bản tin `lot/summary` gửi thêm khi xe qua cổng và khi nối lại mạng. Trước 05:08 nhận 650/654 = 99,4%; từ 05:08 nhận 149/228 = 65,4%.)*

---

## 3. Tổng hợp 3 chỉ tiêu độ tin cậy (Theo mục 5.2.10 Chương 5)

| STT | Chỉ tiêu độ tin cậy | Công thức / Cách xác định | Kết quả đo được | Mục tiêu |
|---|---|---|---|---|
| 1 | **Tỷ lệ bản tin đến đích (%)** | `(Số bản tin định kỳ broker nhận / Số bản tin định kỳ phải có theo uptime) × 100%` | **90,6%** (799/882) – chưa đạt | `> 99%` |
| 2 | **Thời gian hoạt động liên tục dài nhất không cần can thiệp** | Đọc giá trị `uptime` cực đại trong bản tin `parking/lot/summary` cuối cùng | **4 giờ 21 phút** (`uptime = 15661s`) – chưa đạt | `≥ 24 giờ` |
| 3 | **Số lần can thiệp thủ công** | Số lần phải nhấn nút reset, rút cắm lại nguồn hoặc khởi động lại dịch vụ bằng tay | **1 lần** (đổi nguồn) – chưa đạt | `0 lần` |

---

## 4. Bằng chứng đối chiếu

- Trích log, danh sách các lần mất kết nối và cách tính: [evidence/nfr7-trial.txt](evidence/nfr7-trial.txt)
