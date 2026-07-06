# Quickstart — Validate i2v Reference Core

> Hướng dẫn CHẠY để chứng minh feature hoạt động end-to-end. Thứ tự: test mock (offline) → **spike
> live 1 cảnh/mode** (verify-first) → build đầy đủ. Chi tiết type/hợp đồng: [data-model.md](./data-model.md),
> [contracts/interfaces.md](./contracts/interfaces.md).

## Prerequisites

- `cd engine && pnpm install`
- Spike live cần: `GEMINI_API_KEY` (Veo) + `SEEDANCE_API_KEY` (BytePlus/Ark); Kling optional.
- **1–2 ảnh sản phẩm THẬT** (máy lọc nước) đặt trong `engine/out/` hoặc path cấu hình.

## Bước 1 — Test mock (offline, KHÔNG tốn tiền) — chạy TRƯỚC

```bash
cd engine && pnpm test
```

Kỳ vọng: test mới `i2v-nodes` + `i2v-providers` XANH cùng bộ cũ (72/72 + mới), `tsc` sạch. Chứng
minh: node `cameraPath` sinh reference annotated; refNode `first_frame` gắn role đúng; adapter map
`i2vMode`; recipe p4/p5/p6 cũ KHÔNG hồi quy.

## Bước 2 — SPIKE live 1 cảnh mỗi mode (verify-first — GATE build đầy đủ)

```bash
cd engine
# U1 product fidelity — first_frame lock giữ sản phẩm thật
GEMINI_API_KEY=... SEEDANCE_API_KEY=... pnpm tsx scripts/spike-i2v.ts --mode first_frame --image out/<san-pham-that>.png --scenes 1
# U2 camera path — vẽ đường + i2v + xoá đường
... pnpm tsx scripts/spike-i2v.ts --mode camera_path --image out/<anh>.png --path '[[0.1,0.9],[0.5,0.5],[0.7,0.3]]' --motion orbit --scenes 1
```

**Kỳ vọng / tiêu chí PASS** (đối chiếu spec SC-001/003):

| Spike | PASS khi | FAIL → |
|---|---|---|
| first_frame (U1) | sản phẩm trong clip khớp ảnh gốc, **0 chi tiết bịa** | thử provider khác; nếu cả 3 fail → composite footage thật |
| camera_path (U2) | camera đi đúng đường + **0 vệt đường** trong clip | thử prompt/màu khác; nếu fail → self-host Wan Fun Camera |

> ⚠️ Chỉ **1 cảnh/spike** (cost guard). Ghi kết quả PASS/FAIL vào `research.md` (U1–U4) trước khi build đầy đủ.

## Bước 3 — Build đầy đủ (chỉ khi spike PASS)

Recipe demo `recipes/loi-song-cham-i2v.json`: 1 sản phẩm (first_frame) + 1 nhân vật (subject) + 1
cảnh cameraPath → chạy full luồng `scene → sequence → ... → render → export`:

```bash
GEMINI_API_KEY=... SEEDANCE_API_KEY=... pnpm render recipes/loi-song-cham-i2v.json --real
```

Kỳ vọng: 1 video hoàn chỉnh, sản phẩm đúng, chủ thể nhất quán, camera theo đường — trong `engine/out/`.
