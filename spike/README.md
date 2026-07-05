# Magic Motion — GĐ0 Spike (Veo)

Chứng minh kiến trúc chạy thật: `prompt → adapter Veo → pollOp → output.mp4`.
Đây là hạt nhân của engine Magic Motion (adapter + pollOp) — GĐ1 sẽ tái dùng nguyên trong monorepo.

## 1. Lấy API key
1. Vào https://aistudio.google.com/ → đăng nhập Google.
2. **Get API key** → tạo → copy.
3. Veo là *paid preview* → cần **bật billing** cho project (Veo tính phí theo giây video — xem bảng giá Google).

## 2. Cài + chạy
```bash
cd spike
pnpm install
GEMINI_API_KEY=your_key pnpm spike "một ly nước rót chậm vào ly thủy tinh, ánh sáng điện ảnh, slow motion"
```

## 3. Kết quả mong đợi
- Log poll từng ~10s: `⏳ poll #1 — 10s`, `#2 — 20s`... (Veo gen ~1-2 phút).
- Kết thúc: `🎉 THÀNH CÔNG → spike/output.mp4`.
- Mở `output.mp4` xem được video 9:16 ~8s.

→ Chứng minh: **submit → poll_op → download** chạy thật với 1 provider trực tiếp. Sẵn sàng lên GĐ1 (monorepo + graph engine + React Flow canvas).

## Cấu trúc
```
src/
├── pollOp.ts   # engine poll dùng chung mọi adapter (retry/backoff/timeout/cancel)
├── veo.ts      # adapter Veo (Gemini API): generateVideos → poll → download
└── spike.ts    # chạy thử end-to-end
```

## Lưu ý kỹ thuật (cần xác nhận khi chạy thật)
- Tên model `veo-3.1-generate-preview` — nếu Google báo model không tồn tại, thử `veo-3.0-generate-001` hoặc xem list model trong AI Studio.
- Cách tải video: hiện dùng `fetch(uri + key)`. Nếu SDK version của anh có `ai.files.download(...)`, có thể chuyển sang cách đó (bền hơn).
- `@google/genai` cài bản mới nhất (`pnpm install` tự lấy `^1.x`).
