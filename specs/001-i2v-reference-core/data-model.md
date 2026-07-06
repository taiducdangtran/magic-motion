# Phase 1 Data Model — i2v Reference Core

> Entity + type mở rộng trên nền Phase 6. Chỉ SỬA interface + thêm field; executor/graph không đổi.

## Entities

### RefImage *(mở rộng Phase 6 — build path `first_frame`)*

| Field | Kiểu | Ghi chú |
|---|---|---|
| `bytes?` | base64 | ảnh (engine sinh hoặc đọc file thật) |
| `uri?` | string | path gốc / `out/` — provenance + **cache identity** |
| `mimeType?` | `image/png\|jpeg` | |
| `role` | `subject\|first_frame\|last_frame\|style` | Phase 6 mặc định `subject`; feature này **build path `first_frame`** |

### CameraPathSpec *(MỚI)*

| Field | Kiểu | Ghi chú |
|---|---|---|
| `points` | `{x,y}[]` | polyline chuẩn hoá 0..1 theo ảnh ref |
| `direction?` | `'forward'\|'reverse'` | chiều đi camera |
| `motion` | `'linear'\|'orbit'` | orbit = vòng quanh chủ thể (đoạn cuối) |
| `speed` | `'slow'\|'medium'\|'fast'` | → map vào prompt |
| `style?` | string | vd "cinematic drone", "handheld" |
| `guideColor?` | string | màu đường annotate (mặc định đỏ) |

### i2vMode *(MỚI — enum điều khiển adapter map ảnh)*

`'subject' | 'first_frame' | 'camera_path'` — `camera_path` ⇒ ảnh = ảnh-đã-annotate ở role
`first_frame` + prompt kèm mô tả path.

### Scene *(mở rộng)*

Nhận `references[]` (nay có `role`) + optional `cameraPath` → adapter chọn `i2vMode` → `generateVideo`.
Cache key scene **+= i2vMode + danh tính ảnh (annotated) + hash CameraPathSpec**.

## Validation rules (từ Requirements)

- FR-002/FR-008: mode `first_frame`/`camera_path` mà provider không hỗ trợ i2v → **coerce + log**,
  hoặc lỗi rõ (không im lặng). Đo drift sản phẩm là việc của spike (U1), không validate tự động được.
- FR-004: `CameraPathSpec.points` ≥ 2 điểm; toạ độ ∈ [0,1]; sai → ValidationError (typed-port tầng node).
- FR-005: prompt i2v camera_path BẮT BUỘC chứa chỉ dẫn "remove guide line".
- FR-009: annotate ảnh + gen video qua `jobs` cache (skip-if-exists ảnh annotated; cache key gồm hash path).
- FR-010: reference không `role`/không ảnh → luồng cũ (p4/p5/p6) y nguyên.

## State / luồng

```text
refNode(image thật | generateImage) ──┐
cameraPath(points,motion,...) ─────────┤→ annotate.ts vẽ đường lên ảnh → RefImage{role:first_frame}
                                       │
                     scene → i2vMode + referenceImages[] → provider.generateVideo(...)
                                       │  (veo/kling/seedance map theo mode)
                                       ▼  → sequence → ... → render → export  (Phase 3–5 nguyên)
```
