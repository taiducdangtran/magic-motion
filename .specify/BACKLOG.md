# Magic Motion — Feature Backlog

> Danh sách feature tương lai (trích từ roadmap `plans/KE-HOACH` mục 6 + 6 North-Star + research).
> **Mỗi mục → 1 `/speckit-specify` khi ưu tiên tới** (giữ "1 luồng" spec-kit). Cập nhật tay.
> Nguồn kế hoạch SỐNG = `.specify/`. `plans/` = archive + kho tư liệu.

| # | Feature | Bài toán / Roadmap | Trạng thái |
|---|---|---|---|
| 001 | **i2v Reference Core** | North-Star 1-2-3-4 (consistency + product + camera) | 🔄 spec+plan xong; chờ tasks/spike |
| 002 | **Magic Canvas (node-editor UI)** | roadmap P9 (HTTP API) + tự build canvas video (2PM chỉ làm ảnh) | 🔄 Lát 1-3 XONG & verify (engine schema + apps/api Fastify + apps/web React Flow, `pnpm dev`); còn Lát 4 (SSE live) + Lát 5 (real mode). `specs/002-magic-canvas/design.md` |
| — | **Motion Graphics & Brand** | North-Star 6 + roadmap P4b | ⬜ backlog — transition phong phú, logo/CTA, brand-kit 3 thương hiệu, hook text (nền Phase 4 Remotion) |
| — | **Cost-aware Routing** | roadmap P7 + điểm nóng research (§10.3 KE-HOACH) | ⬜ backlog — ước tính `$/graph` trước render; cheap-draft/premium-hero; metadata `costPerSec` mỗi provider |
| — | **Multi-aspect Export** | roadmap P8 (mốc acceptance v1) | ⬜ backlog — xuất 16:9 / 9:16 / 1:1 |
| — | **HTTP API** | roadmap P9 | ⬜ backlog — REST `/render` `/jobs/:id` `/nodes/schema` để nhúng + tự động hoá |
| — | **2PM Embed** | roadmap P10 (v2) | ⬜ backlog — adapter node-type `magic_motion` chạy trong 2PM (v2 định vị) |

## Ứng viên có điều kiện (mở theo GATE, không mặc định)

- **Self-host provider (Wan/VACE)** — CHỈ khi spike feature 001 (consistency/product/camera) FAIL official API. Gate: verify-first ở `specs/001-.../quickstart.md`. Chi tiết `plans/research/magic-motion-provider-selfhost.md`.
- **Aggregator adapter (fal.ai / Higgsfield)** — hứng churn model (vd Sora chết), truy cập model mới nhanh. Quyết khi tới phase cắm. Chi tiết KE-HOACH §10.2.

## Ghi chú luồng (2 khu — chốt 2026-07-06)

- `.specify/` = **nguồn kế hoạch sống**: constitution + `specs/<feature>/` (spec/plan/tasks) + backlog này.
- `plans/` = **archive + kho**: KE-HOACH (lịch sử thiết kế + roadmap gốc), nhật ký phase (P4a/P6), `research/` (tư liệu — spec/plan TRỎ tới).
- `references/` (root repo, gitignore) = 14 repo tham khảo.
