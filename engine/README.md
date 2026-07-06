# magic-motion-engine

Engine headless chạy **node-graph** để gen video AI. Đọc [../README.md](../README.md) trước để có
bức tranh toàn dự án; file này chỉ nói cách **dev / test / render**.

## Cài & chạy

```bash
pnpm install
pnpm test           # vitest — 72 test (mock, không tốn API)
pnpm test:watch     # chạy test ở chế độ watch
```

## Render

```bash
# MOCK (mặc định — không gọi API, không tốn tiền):
pnpm render recipes/loi-song-cham.json

# THẬT (tốn tiền — gọi Veo qua Gemini API):
GEMINI_API_KEY=... pnpm render recipes/loi-song-cham.json --real

# tuỳ chọn:  --model=<id>   --out=<thư-mục>
```

Video xuất ra thư mục `out/` (đã gitignore). Liệt kê model khả dụng: `pnpm models`.

## Cấu trúc `src/`

| Thư mục | Vai trò |
|---|---|
| `engine/` | Core node-graph: `executor` (chạy DAG), `graph` (validate/topo-sort), `jobs` (cache chống đốt tiền), `registry`, `types` |
| `nodes/` | Node nghiệp vụ, tách theo **stage** của pipeline (mỗi file 1 khâu): |
| | `input.ts` — trigger + reference (character/asset/background); nơi feature 001 thêm Reference / Camera Path |
| | `script.ts` — llm → storyboard · `scene.ts` — storyboard → video (gen) |
| | `assembly.ts` — concat/export/sequence/textOverlay/render (dựng & render) · `audio.ts` — voice/audioMix |
| | `index.ts` — **barrel**: `buildRegistry()` + re-export `loadLocalImage` (public surface) |
| `providers/` | Tích hợp ngoài: `veo`/`kling`/`seedance` (gen video), `googleImage` (gen ảnh), `elevenlabs` (TTS), `ffmpeg`+`remotion` (renderer), `router` (định tuyến model), `mock` |
| `remotion/` | Composition Remotion (render transition + text overlay) |
| `index.ts` | CLI entry (`render`) · `models.ts` — liệt kê model |

## Thêm một node mới

1. Viết `NodeDef` vào file **stage** hợp lý trong `src/nodes/` (vd node input → `input.ts`).
2. `import` + thêm vào mảng đăng ký trong `src/nodes/index.ts` → `buildRegistry()`.
3. Thêm test ở `tests/` rồi `pnpm test`.

## Ghi chú

- Engine + tests dùng **ESM + `.js` extension trong import** (dù nguồn là `.ts`) — theo `moduleResolution: bundler`.
- `src/remotion/` bị loại khỏi typecheck gốc (`tsconfig.json` exclude) vì có tsconfig riêng.
- Test integration Remotion (`phase4-remotion`, `phase5-remotion`) render **thật** nên chậm (~4s/file).
