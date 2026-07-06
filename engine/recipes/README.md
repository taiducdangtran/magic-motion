# recipes/

Recipe = **graph JSON** (nodes + edges + data) cho engine chạy. Nạp bằng:
`pnpm render recipes/<tên>.json` (xem [../README.md](../README.md)).

Chủ đề mẫu xuyên suốt: **"lối sống chậm"** (`loi-song-cham`). Hậu tố cho biết recipe nhắm khâu nào:

| File | Nhắm tới | Ghi chú |
|---|---|---|
| `loi-song-cham.json` | Recipe gốc / đầy đủ | Bản chính để render mock end-to-end |
| `loi-song-cham-1canh.json` | **1 cảnh duy nhất** | Dùng khi test API **THẬT** cho rẻ (chỉ gen 1 scene) |
| `loi-song-cham-p4.json` | Snapshot Phase 4a | sequence → textOverlay → render (Remotion transition + phụ đề) |
| `loi-song-cham-p5.json` | Snapshot Phase 5 | thêm voice (TTS) + audioMix (nhạc nền) |
| `loi-song-cham-p6.json` | Snapshot Phase 6 | thêm reference image (nhất quán nhân vật/đạo cụ) |

**Quy ước:** giữ các snapshot phase để tái chạy/đối chiếu từng khâu. Recipe mới cho feature khác →
đặt tên theo chủ đề riêng, KHÔNG chèn thêm hậu tố `-pN` (tránh nhầm với snapshot phase lịch sử).
