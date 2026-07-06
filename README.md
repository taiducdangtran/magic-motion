# Magic Motion

> Engine **headless** tạo video AI bằng **node-graph** (tư duy ComfyUI) kết hợp **scene-based** (tư
> duy Google Flow/Veo): AI sinh cảnh → tự động dựng/ghép → xuất bản. Dùng nội bộ cho 3 thương hiệu
> Thế Giới Lọc Tổng / Fuji Smart / Thế Giới Điện Giải.

**Trạng thái:** 🟢 Engine chạy được — **Phase 0–6 hoàn tất & verify live** (72/72 test pass, gồm
render Remotion thật). Feature kế tiếp: **`001-i2v-reference-core`** (đang ở spec/plan).

---

## Cái gì ở đâu — bản đồ cấu trúc

Mở repo là hiểu ngay. Root chia **3 loại**: code · kế hoạch · tham khảo.

```text
Magic Motion/
├── engine/            ★ CODE sản phẩm (TypeScript, pnpm). Xem engine/README.md.
│   ├── src/
│   │   ├── engine/    core node-graph: executor, graph, jobs (cache), registry, types
│   │   ├── nodes/     node nghiệp vụ theo STAGE: input · script · scene · assembly · audio (+ index barrel)
│   │   ├── providers/ tích hợp ngoài: veo/kling/seedance (video), googleImage, elevenlabs (TTS),
│   │   │              ffmpeg + remotion (renderer), router, mock
│   │   ├── remotion/  composition Remotion (dựng transition + text)
│   │   ├── index.ts   CLI: pnpm render <recipe.json>
│   │   └── models.ts  liệt kê model
│   ├── recipes/       recipe JSON mẫu (xem recipes/README.md)
│   ├── scripts/       script verify thủ công theo phase
│   └── tests/         vitest — 10 file, phủ Phase 2/4/5/6 + integration render
│
├── .specify/          ★ KẾ HOẠCH SỐNG (spec-kit, committed): constitution + BACKLOG + config
├── specs/             ★ Spec/plan/tasks từng feature (spec-kit output, committed)
│   └── 001-i2v-reference-core/
│
├── plans/             🔒 Archive + research nội bộ (gitignore — KHÔNG lên git)
├── references/        🔒 14 repo tham khảo clone về (gitignore)
└── README.md          ← file này (điểm vào)
```

## 3 khu kế hoạch (đọc theo thứ tự khi cần)

| Khu | Chứa gì | Khi nào đọc |
|---|---|---|
| [`.specify/memory/constitution.md`](.specify/memory/constitution.md) | Hiến pháp — 6 bài toán North-Star + nguyên tắc | Định hướng, quyết định lớn |
| [`.specify/BACKLOG.md`](.specify/BACKLOG.md) | Danh sách feature tương lai | Chọn việc tiếp theo |
| [`specs/<feature>/`](specs/) | spec → plan → tasks từng feature | Bắt tay code 1 feature |
| [`plans/`](plans/) 🔒 | KE-HOACH gốc (lịch sử thiết kế + roadmap), nhật ký phase, research đối thủ | Tra cứu bối cảnh, tư liệu |

**Nguồn kế hoạch SỐNG = `.specify/`.** `plans/` = archive + kho tư liệu (nhạy cảm, cố ý không lên
git). Không gộp hai khu này.

## Chạy thử (60 giây)

```bash
cd engine
pnpm install
pnpm test                                   # 72 test — mock, không tốn API
pnpm render recipes/loi-song-cham.json      # render MOCK (không gọi API)
```

Render THẬT (tốn tiền — gọi Veo): `GEMINI_API_KEY=... pnpm render recipes/loi-song-cham.json --real`.
Chi tiết: [engine/README.md](engine/README.md).

## Pipeline (node-graph)

```text
trigger → [character/asset/background] → script → scene(gen video) ─┐
                                                                    ├→ sequence → textOverlay → voice → audioMix → render → (video cuối)
                                                    (hoặc nhánh gọn: scene → concat → export)
```
