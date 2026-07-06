# Implementation Plan: i2v Reference Core

**Branch**: `001-i2v-reference-core` | **Date**: 2026-07-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-i2v-reference-core/spec.md`

## Summary

Giải 4 bài North-Star (1 bối cảnh · 2 nhân vật · 3 SẢN PHẨM · 4 góc máy) bằng **một cơ chế thống
nhất: image-to-video từ ảnh (thật/canonical)**. Thêm **3 mode i2v** vào engine hiện có — `subject`
(đã có, Phase 6), `first_frame` (MỚI — khoá khung đầu = ảnh sản phẩm thật, cho product fidelity),
`camera_path` (MỚI — node `cameraPath` annotate đường bay lên ảnh rồi i2v). Tuân **luật ranh giới**:
chỉ sửa interface `Provider` + adapter + thêm 1 node, **KHÔNG đụng executor/graph**. **Verify-first
là task số 0**: spike 1 cảnh/mode với key thật trước khi build đầy đủ.

## Technical Context

**Language/Version**: Node.js + TypeScript 5.6 (ESM), chạy qua `tsx`

**Primary Dependencies**: `@google/genai` (Veo + Nano Banana), Remotion 4.0.469 (render still annotate +
compose), ffmpeg (concat + vẽ đường lên ảnh), REST adapter Kling / Seedance (BytePlus/Volcengine Ark)

**Storage**: files trong `engine/out/` (clip, ảnh ref, ảnh annotated); KHÔNG DB

**Testing**: Vitest (mock offline, test-first) + **live spike 1 cảnh** khi có key

**Target Platform**: engine headless CLI (macOS/Linux); không realtime

**Project Type**: single project — mở rộng `engine/` (Node/TS) hiện có

**Performance Goals**: không đo fps/latency; **cost-bound** — mỗi lần gen tốn tiền → tối ưu số call
(cache + test 1 cảnh), KHÔNG tối ưu tốc độ

**Constraints**: official cloud API v1 (no GPU local); media PHẢI trong `outDir` (nhánh-C
`staticFile`); backward-compat tuyệt đối với recipe p4/p5/p6; thêm năng lực = 1 file adapter + field
interface (không đụng executor)

**Scale/Scope**: nội bộ 3 brand; graph vài–vài chục node; feature = +2 mode i2v + 1 node `cameraPath`
+ provider `annotate` + map 3 adapter video

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Nguyên tắc | Đánh giá | Kết |
|---|---|---|---|
| I | Internal-First / Best-in-Wedge | Giải đúng 4 bài lõi khác biệt (consistency/product/camera) | ✅ |
| II | Build-vs-Buy | Dùng official i2v (KHÔNG tự train model); tự build annotate + orchestration | ✅ |
| III | Luật ranh giới | Chỉ sửa `Provider` interface + adapter + thêm node `cameraPath` + provider `annotate`; executor/graph KHÔNG đổi | ✅ |
| IV | Typed-port | `cameraPath` node có port typed; validate + cycle-check trước khi gọi API | ✅ |
| V | Cost guard | i2v qua `jobs` cache; ảnh annotate skip-if-exists; spike + test = **1 cảnh** | ✅ |
| VI | Test-first + Verify-live | Mỗi mode: test mock trước → spike live verify TRƯỚC khi build đầy đủ | ✅ |
| VII | Official API, no GPU (v1) | i2v qua Seedance/Veo/Kling official; self-host chỉ khi spike FAIL | ✅ |

**Kết luận GATE: PASS** — không vi phạm, Complexity Tracking để trống.

## Project Structure

### Documentation (this feature)

```text
specs/001-i2v-reference-core/
├── plan.md              # File này
├── research.md          # Phase 0 — quyết định kỹ thuật + unknown cần spike
├── data-model.md        # Phase 1 — entity/type (RefImage role, CameraPathSpec, mode)
├── quickstart.md        # Phase 1 — cách chạy spike + validate từng mode
├── contracts/           # Phase 1 — interface Provider i2v + node cameraPath contract
└── tasks.md             # Phase 2 — /speckit-tasks (chưa tạo)
```

### Source Code (repository root)

```text
engine/
├── src/
│   ├── engine/
│   │   └── types.ts            # + RefImage.role 'first_frame' path; + CameraPathSpec; + i2vMode
│   ├── nodes/
│   │   └── index.ts            # + node `cameraPath` (utility); refNode + first_frame mode
│   ├── providers/
│   │   ├── annotate.ts         # MỚI — render đường/mũi tên/orbit lên ảnh ref (Remotion still hoặc ffmpeg)
│   │   ├── veo.ts              # map i2v first_frame → image top-level (đã chừa role)
│   │   ├── kling.ts            # map i2v first_frame → image2video (start frame)
│   │   ├── seedance.ts         # map i2v: ảnh (annotated) → content[] role image; camera path qua prompt
│   │   └── router.ts           # + annotateProvider (khuôn imageProvider)
│   └── index.ts                # wire annotateProvider; recipe demo
├── recipes/
│   └── loi-song-cham-i2v.json  # recipe demo 3 mode (spike)
├── scripts/
│   └── spike-i2v.ts            # MỚI — spike 1 cảnh/mode (verify-first)
└── tests/
    ├── i2v-nodes.test.ts       # cameraPath + refNode first_frame (mock)
    └── i2v-providers.test.ts   # map first_frame + annotate + adapter i2v
```

**Structure Decision**: single project — mở rộng `engine/` sẵn có. KHÔNG thêm project/frontend
(v1 nhận đường vẽ dạng dữ liệu polyline, chưa có UI canvas). Mọi năng lực mới cắm sau interface
`Provider`/`Renderer` + node registry, đúng luật ranh giới → executor/graph nguyên vẹn.

## Complexity Tracking

*Không có vi phạm Constitution → để trống.*
