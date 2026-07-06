# Tasks: i2v Reference Core

**Feature**: `001-i2v-reference-core` | **Branch**: `001-i2v-reference-core` (làm trên `main`)
**Input**: [plan.md](./plan.md) · [spec.md](./spec.md) · [data-model.md](./data-model.md) · [contracts/interfaces.md](./contracts/interfaces.md) · [quickstart.md](./quickstart.md)

> Test-first (Vitest mock offline TRƯỚC → live sau khi có key). Luật ranh giới: KHÔNG task nào đụng
> executor/graph — chỉ interface `Provider` + adapter + node `cameraPath` + provider `annotate` + router.
> ⚠️ **Phase 3 (SPIKE) là GATE:** không chạy Phase 4+ trước khi spike PASS.

## Trạng thái brownfield (đã có Phase 6 — ĐỪNG làm lại)

> Đối chiếu code thật `engine/src/` (verify 2026-07-06). Giảm việc: nhiều phần chỉ WIRE, không viết mới.

**✅ ĐÃ CÓ — chỉ wire/xác nhận, KHÔNG viết lại:**
- `RefImage.role='first_frame'` **đã khai báo** (`engine/src/engine/types.ts:77`) → **T003 chỉ thêm** `i2vMode` + `CameraPathSpec` (role có sẵn).
- **US2 subject-ref gần như XONG** (T017-T019 chỉ wire `i2vMode` + test): veo `config.referenceImages`≤3 / kling `multi-image2video` v1-6 / seedance `content[].role` + `refNode` + canonical `googleImage`/Nano Banana đều đã chạy Phase 6.
- `router` (imageProvider/ttsProvider), `JobRunner` cache, executor Kahn+typed-port → có sẵn, **KHÔNG đụng**.

**🔶/❌ VIẾT MỚI thật sự (trọng tâm build):**
- `i2vMode` param trên `Provider.generateVideo` (T004) — hiện chỉ có `referenceImages?`, chưa có mode.
- `AnnotateProvider` (T005) — chưa có.
- **US1 first_frame LOCK** (T012-T016): role khai rồi nhưng **adapter CHƯA xử first_frame riêng** (hiện chỉ subject) → build map ảnh khung đầu 3 adapter.
- **US3 camera** (T020-T024): `cameraPath` node + `annotate.ts` + `camera_path` map — **chưa có gì**.
- `spike-i2v.ts` + test `i2v-nodes`/`i2v-providers` — chưa có.

## Phase 1: Setup ✅ (2026-07-07)

- [x] T001 Baseline xanh: `pnpm test` 72/72 + `tsc --noEmit` sạch (verify trước khi thêm)
- [x] T002 [P] Skeleton: `providers/annotate.ts`, `scripts/spike-i2v.ts`, `tests/i2v-nodes.test.ts` (it.todo), `tests/i2v-providers.test.ts`

## Phase 2: Foundational (blocking — types + interface, backward-compat) ✅ (2026-07-07)

- [x] T003 types.ts: `CameraPathSpec {points,motion,speed,direction?,style?,guideColor?}` + `CameraPathPoint{x,y}` + `I2vMode='subject'|'first_frame'|'camera_path'` (RefImage.role first_frame đã có)
- [x] T004 `Provider.generateVideo` + `i2vMode?` (optional) — recipe p4/p5/p6 typecheck + chạy y nguyên (test "không i2vMode → subject" pass)
- [x] T005 `interface AnnotateProvider { annotate({image,path}): Promise<RefImage> }` (object-arg theo contract §2) + `Provider.annotate?` optional + slot `router.annotateProvider`
- [x] T006 [P] `mock`: `annotate()` trả placeholder role first_frame (ghi số điểm path); `generateVideo` phản chiếu `i2vMode`+`referenceImages`. Test `i2v-providers` 3/3 xanh (TDD red→green)

## Phase 3: ⚠️ VERIFY-FIRST GATE (Spike) — PASS mới được qua Phase 4

**Goal**: xác nhận 4 ẩn số (U1-U4) bằng **1 cảnh/mode với key thật** TRƯỚC khi build đầy đủ (constitution VI+V).
**Independent test**: chạy `spike-i2v.ts` ra clip → đối chiếu tiêu chí PASS ở [quickstart.md](./quickstart.md).

- [ ] T007 Viết `engine/scripts/spike-i2v.ts` (tối thiểu): args `--mode --image --path --scenes 1`; annotate ảnh tối thiểu (ffmpeg drawline hoặc Remotion still) + gọi `provider.generateVideo` i2v 1 cảnh → tải clip về `engine/out/`
- [ ] T008 Map TỐI THIỂU `first_frame` trong `engine/src/providers/seedance.ts` (ảnh vào `content[]` khung đầu) đủ để spike gọi
- [ ] T009 [P] Map TỐI THIỂU `camera_path` trong `engine/src/providers/seedance.ts`: ảnh-annotate + prompt "camera follows path, remove guide line"
- [ ] T010 CHẠY SPIKE LIVE (cần `GEMINI_API_KEY` + `SEEDANCE_API_KEY` + ảnh sản phẩm THẬT): U1 first_frame giữ sản phẩm? · U2 camera đi đúng đường + xoá đường? · U3 model nào tốt nhất? · U4 combined? → ghi PASS/FAIL vào `specs/001-i2v-reference-core/research.md` (U1-U4)
- [ ] T011 **GATE quyết định**: PASS → tiếp Phase 4. FAIL → DỪNG, mở phương án dự phòng (composite footage thật / self-host Wan) + cập nhật spec/plan, báo anh

## Phase 4: User Story 1 — Product Fidelity (P1) [US1]

**Goal**: sản phẩm đúng thật qua `first_frame` lock (bài toán 3, guardrail cứng).
**Independent test**: recipe 1 cảnh ảnh sản phẩm thật → sản phẩm khớp ảnh gốc, 0 chi tiết bịa.

- [ ] T012 [P] [US1] Test mock (Vitest) map `first_frame` trong `engine/tests/i2v-providers.test.ts`: veo→`image` top-level / kling→image2video start / seedance→`content[]` khung đầu; provider không hỗ trợ → coerce+log
- [ ] T013 [US1] `refNode` thêm mode `first_frame` trong `engine/src/nodes/input.ts` (reorg: refNode dời từ index.ts→input.ts) (`d.mode:'first_frame'` → `RefImage{role:'first_frame'}`); test trong `engine/tests/i2v-nodes.test.ts`
- [ ] T014 [US1] Hoàn thiện map `first_frame` đầy đủ 3 adapter `engine/src/providers/{veo,kling,seedance}.ts`
- [ ] T015 [US1] `engine/src/providers/router.ts`: truyền `i2vMode` + `referenceImages` xuyên `generateVideo`; cache key scene += i2vMode + danh tính ảnh
- [ ] T016 [US1] Live verify 1 cảnh product (khi có key) → sản phẩm khớp ảnh; ghi kết quả

## Phase 5: User Story 2 — Consistency (P2) [US2]

**Goal**: nhân vật/bối cảnh nhất quán (subject-ref Phase 6) + canonical khi chưa có ảnh thật (bài 1-2).
**Independent test**: video ≥3 cảnh cùng nhân vật/bối cảnh nhận diện "cùng một".

- [ ] T017 [P] [US2] Test mock trong `engine/tests/i2v-nodes.test.ts`: `subject` mode + `generateImage` canonical sinh 1 lần (cache hit lần 2), tương thích `i2vMode`
- [ ] T018 [US2] Xác nhận/hoàn thiện `subject` mode (Phase 6) chạy đúng với `i2vMode` mới trong `engine/src/nodes/index.ts` + adapter; canonical giữ nguyên
- [ ] T019 [US2] Live verify ≥3 cảnh cùng nhân vật nhất quán (khi có key)

## Phase 6: User Story 3 — Camera Path (P3) [US3]

**Goal**: vẽ đường bay → camera đi theo, xoá đường (bài toán 4).
**Independent test**: 1 ảnh + đường vẽ (có orbit) → camera theo đường, 0 vệt đường.

- [ ] T020 [P] [US3] Test mock trong `engine/tests/i2v-nodes.test.ts`: node `cameraPath` (points<2 → ValidationError; gọi `annotate` đúng; skip-if-exists)
- [ ] T021 [US3] Provider `engine/src/providers/annotate.ts` đầy đủ: render đường/mũi tên/orbit lên ảnh (Remotion still) → `out/annot-<hash>.png` skip-if-exists
- [ ] T022 [US3] Node `cameraPath` trong `engine/src/nodes/input.ts` (reorg: node reference/ingredient ở input.ts + đăng ký ở nodes/index.ts barrel) (accepts `reference` → output `reference` role first_frame + gắn `i2vMode='camera_path'`); typed-port validate toạ độ ∈ [0,1]
- [ ] T023 [US3] Map `camera_path` adapter (seedance ưu tiên) + prompt "remove guide line"; wire `router.annotateProvider` trong `engine/src/index.ts`
- [ ] T024 [US3] Live verify 1 cảnh camera path (khi có key) → camera theo đường + 0 vệt

## Phase 7: Polish & Cross-Cutting

- [ ] T025 [P] Test backward-compat trong `engine/tests/`: recipe p4/p5/p6 cũ chạy y nguyên (0 hồi quy chất lượng/chi phí/output)
- [ ] T026 [P] Recipe demo `engine/recipes/loi-song-cham-i2v.json` (product first_frame + nhân vật subject + 1 cảnh cameraPath)
- [ ] T027 `cd engine && pnpm test` toàn bộ xanh + `tsc` sạch; cập nhật [quickstart.md](./quickstart.md) với kết quả
- [ ] T028 Live verify full recipe (khi có key) → 1 video hoàn chỉnh trong `engine/out/`
- [ ] T029 Ghi tổng kết + nợ kỹ thuật vào `specs/001-i2v-reference-core/` + note KE-HOACH (archive)

## Dependencies

```text
Phase 1 (Setup) → Phase 2 (Foundational: types/interface)
     → Phase 3 (SPIKE GATE: T007-T011) ⚠️ CHẶN mọi build đầy đủ
        → Phase 4 (US1 P1) → Phase 5 (US2 P2) → Phase 6 (US3 P3)
           → Phase 7 (Polish)
```

- **GATE T010-T011** chặn tất cả Phase 4+. Spike FAIL → dừng + rethink (không build hỏng).
- US1 / US2 / US3 **độc lập nhau** sau GATE (mỗi US 1 slice testable riêng) — nhưng ưu tiên **US1 trước** (MVP).
- Trong 1 US: test mock ([P] nếu khác file) → node/adapter → live verify.

## Parallel opportunities

- Phase 1: T002 [P].
- Phase 2: T006 [P] (sau khi types T003-T005 xong).
- Phase 3: T009 [P] với T008 (cùng file seedance.ts nhưng khác hàm — cẩn thận merge; nếu 1 người thì tuần tự).
- Test mock đầu mỗi US: T012 / T017 / T020 [P] (khác nhánh test) khi nhiều người.

## MVP scope

**MVP nhỏ nhất = Phase 1-2-3 (GATE) + Phase 4 (US1 Product Fidelity).** Chứng minh giá trị lõi + rủi ro
cao nhất: sản phẩm đúng thật qua first_frame lock. US2/US3 là increment tiếp theo.

## Independent test criteria (mỗi US)

- **US1**: recipe 1 cảnh ảnh sản phẩm thật → sản phẩm khớp ảnh gốc, 0 chi tiết bịa (SC-001).
- **US2**: video ≥3 cảnh cùng nhân vật → nhận diện "cùng một" (SC-002).
- **US3**: 1 ảnh + đường vẽ orbit → camera theo đường, 0 vệt đường (SC-003).
