# Phase 0 Research — i2v Reference Core

> Tổng hợp quyết định kỹ thuật + các ẩn số CHỈ giải được bằng spike live (không phải research desk).
> Nền: engine Phase 0–6 + [../../plans/research/magic-motion-camera-path-seedance.md](../../plans/research/magic-motion-camera-path-seedance.md),
> [../../plans/research/magic-motion-06-reference-image-api.md](../../plans/research/magic-motion-06-reference-image-api.md).

## Decision 1 — 3 mode i2v qua interface `Provider`, không đụng executor

- **Decision**: thêm `i2vMode: 'subject' | 'first_frame' | 'camera_path'` + tái dùng `RefImage.role`.
  `subject` đã có (Phase 6); `first_frame` build path đã chừa; `camera_path` = ảnh đã annotate làm
  first_frame + prompt.
- **Rationale**: đúng luật ranh giới — mỗi mode chỉ là cách adapter map ảnh + prompt; node/executor
  không cần biết.
- **Alternatives**: (a) thêm node riêng mỗi mode → phá backward-compat, thừa; (b) đổi executor để
  route theo mode → vi phạm ranh giới. Loại.

## Decision 2 — Camera path = ANNOTATE đường lên ảnh + i2v (KHÔNG chờ API param)

- **Decision**: node `cameraPath` nhận polyline (điểm + hướng + orbit) → provider `annotate` vẽ
  đường/mũi tên lên ảnh ref → dùng ảnh annotated làm first_frame i2v + prompt "camera follows the
  drawn path, [speed], [style], remove the guide line".
- **Rationale**: verify 3 nguồn + frame thật (research camera-path) → đây là kỹ thuật app dùng, bản
  chất chỉ là ảnh-annotate + i2v; official API i2v nhận ảnh + text nên tái tạo được.
- **Alternatives**: (a) chờ API camera-trajectory param — KHÔNG tồn tại (apiyi xác nhận); (b)
  self-host Wan Fun Camera — để dành khi official trượt (Nguyên tắc VII). Loại cho v1.

## Decision 3 — Công cụ annotate = tái dùng thứ đã có (Remotion still / ffmpeg)

- **Decision**: `annotate.ts` render đường lên ảnh bằng **Remotion still** (đã có Remotion; vẽ SVG
  path/arrow/ellipse dễ) — fallback ffmpeg `drawbox`/`geq` nếu cần nhẹ. Output PNG trong `outDir`,
  skip-if-exists.
- **Rationale**: Build-vs-Buy — không thêm dep mới; Remotion vẽ vector chính xác + kiểm soát style.
- **Alternatives**: thư viện canvas riêng (node-canvas) — thêm dep native, loại.

## Decision 4 — Product fidelity = FIRST-FRAME LOCK (không subject-ref đơn thuần)

- **Decision**: sản phẩm dùng mode `first_frame` — khung đầu = ảnh sản phẩm thật nguyên vẹn, camera/
  nền động quanh nó.
- **Rationale**: subject-ref để model *tự dựng lại* sản phẩm → nguy cơ bịa chi tiết (vi phạm
  guardrail). First-frame giữ pixel thật ở khung đầu.
- **Alternatives**: (a) subject-ref — rủi ro bịa, chỉ dùng cho nhân vật/bối cảnh (bài 1-2); (b)
  composite footage thật (quay sản phẩm → ghép) — phương án dự phòng nếu first_frame vẫn drift.

## Ẩn số PHẢI SPIKE (verify-first — task 0, không build đầy đủ trước khi PASS)

| ID | Ẩn số | Cách spike (1 cảnh) | PASS = |
|---|---|---|---|
| U1 | first_frame official giữ sản phẩm đúng tới đâu (drift?) | ảnh máy lọc thật → i2v first_frame 1 cảnh, mỗi provider | sản phẩm khung sau vẫn khớp, 0 chi tiết bịa |
| U2 | Seedance i2v đọc đường annotate + xoá đường tốt như app? | ảnh + đường vẽ → i2v + prompt remove line | camera đi đúng đường, 0 vệt đường |
| U3 | Model nào tốt nhất mỗi mode (Veo vs Kling vs Seedance) | so 1 cảnh/provider cùng input | chọn default/route theo kết quả |
| U4 | first_frame + camera_path chồng nhau (sản phẩm + đường) có xung đột? | 1 cảnh combined | giữ sản phẩm + theo đường |

**Blocker spike**: `GEMINI_API_KEY` + `SEEDANCE_API_KEY` (+ Kling optional) + **ảnh sản phẩm thật**.
Chưa có key → design + test mock đi trước; spike ngay khi có.
