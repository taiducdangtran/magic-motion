# 002 — Magic Canvas (Design)

> Trình soạn workflow video **dạng node trực quan** (React Flow) cho Magic Motion — thay việc sửa
> `recipe.json` bằng tay. Brainstorm + chốt với anh 2026-07-07. Trạng thái: **Lát 1 XONG & verify**.
> Nguồn kế hoạch sống = `.specify/`; file này là design feature (spec/plan/tasks formal hoá sau qua
> `/speckit-specify` khi qua giai đoạn thử nghiệm).

## 1. Vì sao tự build (Build-vs-Buy — Nguyên tắc II)

Roadmap gốc tính **nhúng vào canvas 2PM** (BACKLOG P10). NHƯNG canvas 2PM **chỉ làm tạo ảnh** —
workflow **video** ngoài scope của nó (xác nhận qua spec Magic Studio 2PM). ⇒ phần "mua/tái dùng"
không phủ được use-case video ⇒ **tự build canvas video là chính đáng**, không vi phạm Build-vs-Buy.
Lõi khác biệt = engine (đã xong); canvas là tầng UI đọc/ghi đúng recipe engine đã hiểu.

## 2. Quyết định đã chốt

| Trục | Chốt |
|---|---|
| **Scope v1** | Editor + **Chạy** (gọi engine) + xem kết quả trong app (không chỉ sinh JSON) |
| **Deploy** | **Local trước** (chạy như ComfyUI trên máy anh), kiến trúc tách API/web để **host sau** không đập lại |
| **Kiến trúc** | **A — Monorepo**: `engine/`(lib, giữ nguyên) + `apps/api/`(Fastify) + `apps/web/`(Vite+React Flow) |
| **Frontend** | React + **React Flow** (recipe *đã là* React Flow JSON; engine sẵn React 19) |

## 3. Kiến trúc & hợp đồng dữ liệu

```text
engine/            GIỮ NGUYÊN internals. Thêm: params vào NodeDef + serializeRegistry()  ← Lát 1 XONG
apps/api/  Fastify (import engine in-process = "P9 HTTP API"):
   GET  /nodes/schema      → NodeSchema[] (palette + params + ports)
   POST /graphs/validate   → validateGraph() → lỗi typed-port
   POST /runs              → GraphJSON + {mode: mock|real} → runGraph()
   GET  /runs/:id/events   → SSE: node đang chạy + log + kết quả (onNode callback)
   GET  /out/:file         → serve video output
apps/web/  Vite+React Flow: Palette(trái) · Canvas(giữa) · Inspector(phải) · RunBar(dưới)
```

**Hợp đồng canvas↔engine (mấu chốt — ít rủi ro):**
- **Recipe = `GraphJSON`** (đã có, chuẩn React Flow). Canvas đọc/ghi thẳng `recipes/*.json` → **2 chiều
  tương thích**: file canvas xuất vẫn chạy `pnpm render`; recipe cũ mở lại trên canvas được.
- **Node schema** = `serializeRegistry(registry)` → `NodeSchema[]` (bỏ `compute`). Web dựng palette theo
  `category` + Inspector theo `params` + validate theo `accepts/output`. **Thêm node engine → tự hiện canvas.**
- **Validate** = `validateGraph()` (đã có) chạy 2 lớp: client tô đỏ dây sai realtime + server chặn lần cuối.

## 4. Luồng chạy + Cost Guard (Nguyên tắc V)

1. Dựng graph → nối dây (validate typed-port live, nối sai = đỏ + chặn).
2. Bấm **Chạy** → **Mock** (mặc định, không tốn tiền) hoặc **Real** (confirm "sẽ gọi API tốn tiền").
3. API `runGraph(..., {onNode})` → SSE bắn tiến trình → canvas làm node sáng lên + đổ log (LIVE/LOGS).
4. Xong → preview video cuối trong app (`/out/...`).
- Thiếu API key (Real) → API báo rõ key nào thiếu **trước khi chạy** (bê logic có sẵn ở `engine/src/index.ts`).
- Test/verify mặc định **recipe 1 cảnh** (tiết kiệm).

## 5. Xử lý lỗi

| Tình huống | Xử lý |
|---|---|
| Nối sai kiểu port | Client tô đỏ + chặn; `/graphs/validate` chặn lớp 2 |
| Thiếu API key (real) | 400 báo rõ key thiếu, chưa chạy gì |
| Node lỗi khi chạy | SSE `event: error` gắn `nodeId` → tô đỏ đúng node + message |
| Graph rỗng / chu trình | `validateGraph` + topo-sort executor bắt sẵn |

## 6. Test & Verify (Nguyên tắc VI)

- **engine:** giữ test cũ; +`schema.test.ts` (serializeRegistry + params từng node). — **XONG (7 test)**
- **api:** test `/nodes/schema`, `/graphs/validate` (nối sai→lỗi), `/runs` mode mock (không tốn API).
- **web:** palette/inspector render từ schema; e2e nhẹ dựng graph 1 cảnh → run mock → thấy kết quả.
- **Acceptance v1:** dựng lại `loi-song-cham-1canh.json` bằng canvas → export → khớp recipe tay → run mock
  ra kết quả. Real để anh bấm khi có key (1 cảnh).

## 7. Chia lát triển khai

| Lát | Nội dung | Trạng thái |
|---|---|---|
| **1** | engine: `params` 13 node + `serializeRegistry` + `NodeSchema` + test | ✅ **XONG** (tsc sạch, 82 test pass) |
| **2** | `apps/api` (Fastify): `/nodes/schema`, `/graphs/validate`, `/runs`(mock) | ✅ **XONG & verify** (curl 13 node; recipe 1 cảnh chạy ra final; validate bắt lỗi kiểu) |
| **3** | `apps/web` (Vite+React Flow): palette + canvas + inspector + validate live + nút Chạy | ✅ **XONG & verify** (vite build sạch 195 module; dev serve + proxy /api OK) |
| **4** | Monitor LIVE per-node: `/runs` stream **NDJSON** (mỗi node 1 dòng) → web làm node **sáng vàng khi chạy, xanh khi xong** | ✅ **XONG & verify** (curl stream ra 8 node-event + done; web build sạch). Preview video để Lát 5 (cần mp4 thật) |
| **5** | Real mode: provider thật từ `engine/.env` + `/providers` + toggle Mock/Real + **confirm Cost Guard** + `/out` serve video + preview mp4 + progress stream + nút **Nạp recipe** (import) | ✅ **wiring XONG & verify an toàn** (API boot với import provider nặng OK; `/providers` = veo/omniflash/kling/seedance/fal + voice + image; mock nguyên; web build sạch). ⏳ **gen thật = anh bấm** (tốn tiền) |

**Verify live (2026-07-07):** `pnpm install` (workspace apps/*), API `http://127.0.0.1:8787` trả schema
13 node; `POST /runs` recipe `loi-song-cham-1canh` (mock) → `trigger→char→asset→bg→script→scene→concat→export`
ra `final` (1 provider call, khớp CLI); `/graphs/validate` bắt `character[reference] ✗ export[video]`;
web `http://localhost:5173` serve + proxy `/api` OK. **Chạy:** `pnpm install` (root) → `pnpm dev` → mở `localhost:5173`.

### Cách chạy (local)
```bash
# 1 lần: cài deps UI (engine đã cài riêng)
pnpm install
# chạy cả API + web (2 process song song)
pnpm dev              # web: http://localhost:5173  ·  api: http://127.0.0.1:8787
```
⚠️ Web bind IPv6 → mở bằng **localhost** (không phải 127.0.0.1). Engine vẫn chạy độc lập: `cd engine && pnpm render …`.

## 8. Mục còn mở (theo dõi, xử trong lúc làm)

- `script.shots[]` (mảng object title/description/dialogue) → cần **editor mini** trong Inspector (param
  `type: 'shots'` đã đặt chỗ ở Lát 1).
- `scene.model` hiện là `string` → cân nhắc nâng thành `enum` lấy từ `engine/src/models.ts` (dropdown model)
  — additive, để Lát 3.
- `apps/*` cần bổ sung `pnpm-workspace.yaml` (hiện chỉ có `engine`) khi bắt đầu Lát 2.
