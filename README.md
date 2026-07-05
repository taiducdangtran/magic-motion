# Magic Motion — Golden Record

> Bản chính (single source of truth) của dự án. Cập nhật vào đây khi có quyết định mới.
> Dữ liệu khảo sát chi tiết nền tảng: xem [`2pm-platform-findings.md`](./2pm-platform-findings.md).

**Trạng thái:** 🟡 Khởi động — đang khảo sát & định hướng, CHƯA code.
**Ngày mở dự án:** 2026-07-03
**Chủ dự án:** anh (chủ 2PM + 3 brand TGLT/Fuji/TGĐG).

---

## 1. Mục tiêu

Xây trên nền tảng **2PM Agent Builder** (`api.2pm.space` — hệ thống nội bộ của công ty) một hệ **tạo video AI**, kết hợp:

- **Tư duy node-graph của ComfyUI** — nối các bước xử lý thành luồng kéo-thả.
- **Tư duy scene-based của Google Flow (Veo)** — dựng video theo từng cảnh/storyboard.

**Pipeline mục tiêu (đầy đủ):** AI sinh cảnh → tự động ghép/dựng → xuất bản.

## 2. Quyết định đã chốt

| Ngày | Quyết định | Ghi chú |
|---|---|---|
| 2026-07-03 | **Tên: Magic Motion** | Nằm trong hệ "Magic" của 2PM. Logic: *Canvas làm ảnh → Motion làm video*. Tránh trùng ComfyUI/Google Flow. Node-type slug dự kiến `magic_motion`. |
| 2026-07-03 | Hướng: **xây TRÊN 2PM** (không dùng tool rời) | Anh chọn. |
| 2026-07-03 | Phạm vi: **pipeline đầy đủ** gen → dựng → xuất | Anh chọn. |

## 3. Phát hiện then chốt (định hình cả dự án)

1. **2PM đã đi được nửa đường:** đã có sẵn tool **Script Storyboard** (= "Flow" scene-based) + node-type media `magic_canvas`, `script_storyboard` + workflow canvas node-graph + một **spec "Magic Studio" đã duyệt** (28/06) đặt nền UI cho media.

2. **Chính spec Magic Studio đã định vị Magic Motion là "future work":** các mục *video-gen (Veo/Kling/Runway/Luma), timeline dựng-ghép, pipeline Storyboard→video* được spec **cố ý để ngoài phạm vi v1** — đó chính xác là thứ Magic Motion sẽ làm. → Mình xây tiếp trên nền đã có, không vẽ lại.

3. **2PM KHÔNG phải engine render (khác ComfyUI):** cả ~90 model trong hệ đều là **LLM text** (Claude/GPT/Gemini/Grok/Qwen/DeepSeek/GLM...), có vision nhưng **không có model sinh ảnh/video**, không có GPU/diffusion. → 2PM không thể (và không nên) "trở thành" ComfyUI.

## 4. Định hướng kiến trúc (đề xuất, chưa chốt)

**Nguyên tắc:** 2PM đóng vai **"đạo diễn"**, không phải **"thợ render"**.

```
[Ý tưởng/Brief]
      │
      ▼
[Script Storyboard]  ← ĐÃ CÓ (Flow-like: scene/voice/shots/aspect/prompt)
      │
      ▼
[Node-graph điều phối]  ← ĐÃ CÓ (workflow canvas + code node)
      │
      ▼
[Tool gọi video-gen ngoài]  ← THIẾU: Veo / Kling / Seedance / ComfyUI Cloud (qua API)
      │
      ▼
[Ghép/dựng tự động]  ← THIẾU: khuyến nghị render HEADLESS (ffmpeg / Remotion), KHÔNG tự xây timeline editor ở v1
      │
      ▼
[Xuất video: 16:9 / 9:16 / 1:1]
```

**Cảnh báo phần khó nhất:** tự xây "timeline editor dựng-ghép" ≈ làm một CapCut trên web → rất nặng. v1 nên **render headless từ storyboard** (đã có scene + duration + thứ tự) thay vì editor tay.

## 5. Câu hỏi đang chặn (cần anh trả lời để lên plan)

1. **[QUAN TRỌNG NHẤT] Có truy cập source code repo 2PM không?** (spec tham chiếu `apps/web`, `apps/api`, migrations)
   - **Có repo** → xây thành tính năng sản phẩm thật (node-type video, tool Veo/Kling, pipeline, Studio UI). *Cần: đường dẫn repo trên máy.*
   - **Không repo** → chỉ dựng được ở **tầng cấu hình qua MCP** (agent + workflow + storyboard); phần "tool gọi video-gen" phải nhờ team dev 2PM thêm → bị chặn một phần.
2. **"Magic Canvas" hiện làm gì?** (có phải tạo/sửa ảnh AI không → quyết định nguồn ảnh cho pipeline)
3. **Video đầu ra ưu tiên loại nào cho v1?** TVC sản phẩm (16:9) hay content social ngắn (9:16)?

## 6. Bước tiếp theo

- [ ] Anh trả lời 3 câu ở §5 (ưu tiên câu 1).
- [ ] Chốt engine video-gen cho v1 (Veo? Kling? ComfyUI Cloud? — cân nhắc chi phí/chất lượng/tỉ lệ).
- [ ] Vẽ kiến trúc pipeline chi tiết + plan build từng bước (làm tới đâu duyệt tới đó).

## 7. Kết nối kỹ thuật (đã thiết lập)

- MCP server `2pm-agent-builder` đã cắm vào Claude Code (SSE, scope user, `~/.claude.json`, header `X-API-Key`). Cho phép Claude điều khiển thẳng 2PM: tạo/sửa agent, workflow canvas, tool/skill/knowledge/memory, storyboard, xem trace.
- Doc nền tảng: gọi `list_doc_topics()` + `read_docs(topic)` (45+ topic) trong MCP.
