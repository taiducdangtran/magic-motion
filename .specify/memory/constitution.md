<!--
Sync Impact Report — 2026-07-06
- Version: (template chưa phê chuẩn) → 1.0.0 → 1.1.0
- 1.0.0 [MAJOR]: phê chuẩn bản đầu — thiết lập 7 nguyên tắc nền.
- 1.1.0 [MINOR]: thêm mục "Bài Toán Cốt Lõi — 6 North-Star Problems (v1)" (6 bài toán anh chốt 2026-07-06).
- 1.1.1 [PATCH]: `references/` chuyển plans/ → root repo (gitignore); thêm `.specify/BACKLOG.md` vào nguồn kế hoạch.
- Principles (mới, I–VII):
    I.   Internal-First, Best-in-Wedge (định vị 2 nấc)
    II.  Build-vs-Buy (chỉ tự build phần khác biệt)
    III. Luật Ranh Giới Kiến Trúc (NON-NEGOTIABLE)
    IV.  Typed-Port — Validate Trước Khi Tốn Tiền
    V.   Cost Guard — Chống Đốt Tiền
    VI.  Test-First + Verify Live (NON-NEGOTIABLE)
    VII. Official Cloud API, Không GPU Local (v1)
- Sections: Core Principles · Ràng Buộc Kỹ Thuật & Stack · Quy Trình Phát Triển & Quality Gates · Governance
- Templates:
    ✅ plan-template.md — slot "## Constitution Check" generic, tự đọc file này khi /speckit-plan chạy (không cần sửa)
    ✅ spec-template.md — không phụ thuộc constitution
    ✅ tasks-template.md — không phụ thuộc constitution
- Deferred TODO: (không) — ratification date = ngày phê chuẩn bản đầu.
-->

# Magic Motion Constitution

Magic Motion là **engine headless** chạy node-graph (DAG typed) để sản xuất video AI end-to-end.
Bản hiến pháp này là luật nền — mọi spec / plan / task / code PHẢI tuân. Xung đột → hiến pháp thắng.

## Bài Toán Cốt Lõi — 6 North-Star Problems (v1)

6 bài toán **PHẢI giải cho bằng được** — thước đo thành công thật của Magic Motion. Mọi
feature / spec PHẢI truy vết được về ít nhất một bài toán dưới đây.

1. **Đồng nhất BỐI CẢNH (background consistency)** — cùng một không gian giữ nhất quán qua
   nhiều cảnh. *Trạng thái: đường ống có (P6 `background` ref); official model hỗ trợ YẾU →
   chờ verify live / gate self-host.*
2. **Đồng nhất NHÂN VẬT / MC (character consistency)** — cùng một người/diễn viên qua nhiều
   cảnh. *Trạng thái: đường ống có (P6 subject-ref); chưa verify live (chờ `GEMINI_API_KEY`).*
3. **Đồng nhất SẢN PHẨM (product fidelity) — CỐT LÕI, GUARDRAIL CỨNG** — sản phẩm phải ĐÚNG
   thật: KHÔNG bịa chi tiết/material sản phẩm không có, KHÔNG "sáng tạo" sửa sai sản phẩm.
   *Trạng thái: KHÓ NHẤT — subject-ref official KHÔNG đảm bảo pixel-accurate; nhiều khả năng
   cần hướng KHÁC gen thuần (i2v khoá frame ảnh sản phẩm thật / composite footage thật /
   self-host + control).*
4. **Góc máy ĐIỆN ẢNH (cinematic camera)** — node góc máy, hoặc storyboard mang "đường chỉ" góc
   quay/chuyển động máy. *Trạng thái: CHƯA có; official qua prompt yếu → ứng viên self-host
   (Wan Fun Camera / Uni3C).*
5. **GHÉP source đa nhánh → 1 video hoàn chỉnh** — gom clip/voice/nhạc/text từ các nhánh thành
   1 output. *Trạng thái: ✅ ĐÃ GIẢI + verified live (P3 concat + P4 Remotion + P5 audio mix).*
6. **HIỆU ỨNG & MOTION GRAPHICS** — transition, text animation, logo/CTA, motion graphic thương
   hiệu. *Trạng thái: nền có (P4 transition/text); chưa phong phú (P4b brand chờ asset).*

**Ưu tiên chiến lược:** Bài 1–4 là **lõi khác biệt thật** (Build-vs-Buy — SaaS không cho kiểm
soát) và là **gate quyết định official-vs-self-host** (Nguyên tắc VII). Bài **3 (product
fidelity)** là **rủi ro cao nhất + guardrail nghiêm nhất** → cần spec + spike verify SỚM để biết
official có đủ hay phải đổi approach. Bài 5 xong; bài 6 mở rộng dần.

## Core Principles

### I. Internal-First, Best-in-Wedge (Định vị 2 nấc)

Magic Motion đi theo **LỘ TRÌNH 2 NẤC**: v1 phục vụ **nội bộ** 3 brand (TGLT / Fuji Smart /
Thế Giới Điện Giải); v2 mở thành **sản phẩm thị trường**. "2 nấc" CHỈ áp cho **thương mại hoá
(go-to-market)** — KHÔNG áp cho chất lượng.

- Mọi năng lực trong **wedge** — ComfyUI × Higgsfield: node-graph + official cloud API +
  assembly end-to-end ra video marketing hoàn chỉnh + tự động hoá bằng AI — PHẢI **đạt hoặc
  vượt đối thủ tốt nhất** cho bài toán 3 brand, đo được bằng output thật.
- HeyGen (avatar / lip-sync / digital human) và Genful là **vision xa**, NGOÀI scope v1.

**Rationale:** nếu năng lực không hơn tool có sẵn thì xài luôn tool đó — tự build là lãng phí.
"Nội bộ" KHÔNG có nghĩa "đủ xài"; chất lượng phải hạng nhất ở wedge ngay từ v1.

### II. Build-vs-Buy (Chỉ tự build phần khác biệt)

Trước khi tự build BẤT KỲ năng lực nào, PHẢI qua "Build-vs-Buy test":

- **Tự build** khi năng lực là **lõi khác biệt** cho use-case: graph engine, assembly, brand-kit
  3 thương hiệu, multi-model routing tối ưu chi phí, tự động hoá AI.
- **Tích hợp / xài ngoài** khi tool có sẵn làm tốt hơn VÀ không phải lõi khác biệt:
  train model → xài Veo / Kling / Seedance (KHÔNG tự train); avatar / lip-sync → tích hợp khi cần.

**Rationale:** không làm lại bánh xe; dồn toàn bộ công sức vào đúng điểm tạo khác biệt.

### III. Luật Ranh Giới Kiến Trúc (NON-NEGOTIABLE)

Kiến trúc 5 tầng: API → Orchestrator → Graph Engine → Nodes → Providers. Ranh giới CỨNG:

- Node MUST NOT đụng engine internals; engine MUST NOT biết model / provider cụ thể;
  provider MUST giấu chi tiết API sau interface `Provider` / `Renderer`.
- Thêm model mới HOẶC node mới = thêm **ĐÚNG 1 file** (+ tối đa 1 dòng route). KHÔNG sửa lan.

**Rationale:** giữ hệ mở rộng được, đổi model không vỡ pipeline — đã kiểm chứng qua Phase 1–6.

### IV. Typed-Port — Validate Trước Khi Tốn Tiền

- Mọi port có type (`trigger | reference | storyboard | text | image | video | audio |
  composition | final | any`). Edge hợp lệ ⇔ `source.output` khớp `target.accepts` (hoặc 1 bên `any`).
- Executor MUST validate typed-port + phát hiện chu trình (topological sort) **TRƯỚC** khi gọi
  bất kỳ API tốn tiền nào. Nối sai → ném lỗi, KHÔNG chạy.

**Rationale:** bắt lỗi cấu hình graph trước khi đốt tiền API gen video.

### V. Cost Guard — Chống Đốt Tiền

- Mọi node generative MUST chạy qua JobRunner: cache theo `hash(nodeId + params + upstream)` +
  lock + retry backoff. Input không đổi → KHÔNG gọi lại API.
- Test gen video thật: MẶC ĐỊNH recipe **1 cảnh** (tiết kiệm); chỉ chạy full khi thật cần bản đầy đủ.
- Thiếu API key → báo lỗi RÕ trước khi chạy, KHÔNG lỡ tốn tiền.

**Rationale:** cost-per-run là nút thắt thật (research cộng đồng xác nhận); mỗi lần gen tốn tiền thật.

### VI. Test-First + Verify Live (NON-NEGOTIABLE)

- Mỗi phase / feature MUST có test tương ứng; `pnpm test` xanh + `tsc` sạch mới được qua phase kế.
- KHÔNG báo "xong" khi chưa **VERIFY LIVE** — chạy thật đúng luồng bị ảnh hưởng, quan sát output
  thật (video / audio ra đúng), KHÔNG chỉ typecheck hay đọc code.
- Chưa verify được (thiếu key / env) → nói thẳng **"chưa verify"** + chỉ cách tự kiểm.

**Rationale:** pipeline gen video nhiều tầng (provider / render / mix) dễ sai ngầm; chỉ chạy thật mới lộ.

### VII. Official Cloud API, Không GPU Local (v1)

- v1 gọi model qua **official cloud API** (Veo/Gemini, Kling, Seedance, ElevenLabs…), KHÔNG chạy
  model trên GPU local.
- KHÔNG dùng aggregator / đại lý cho cổng gốc trừ khi có quyết định riêng (adapter aggregator cắm
  SAU interface `Provider`, quyết theo phase).
- Self-host (ComfyUI + Wan/VACE) đặt **SAU gate** — chỉ mở khi official API không giải được bài
  toán (đồng nhất nhân vật / góc máy); quyết riêng, không mặc định.

**Rationale:** tự chủ vận hành nhẹ, không ôm hạ tầng GPU ở v1; official = ổn định + có native audio.

## Ràng Buộc Kỹ Thuật & Stack

- **Stack BẮT BUỘC:** Node/TS + Remotion (assembly transition/text/audio) + Vitest + pnpm.
  ffmpeg cho concat lossless (stream-copy).
- **Recipe = React Flow JSON** (`nodes` / `edges` / `viewport`) — tương thích Google AI Studio +
  canvas 2PM.
- **Ràng buộc render Remotion (nhánh C — đã chốt qua spike):** file media (clip / voice / nhạc)
  PHẢI nằm trong `outDir`; dùng `staticFile(basename)` + `bundle({ publicDir: outDir })`.
  KHÔNG absolute path, KHÔNG `file://`.
- **KHÔNG phụ thuộc runtime vào ổ ngoài `/Volumes`** (tránh gãy khi chưa mount) — code sống trong
  `engine/`.
- Providers hiện có: Veo (live) · Kling / Seedance (chờ key) · ElevenLabs (chờ key) ·
  googleImage / Nano Banana. Thêm provider = 1 adapter sau interface.

## Quy Trình Phát Triển & Quality Gates

- Làm **TỪNG PHASE / lát một**, trình duyệt rồi mới qua phase kế — KHÔNG làm hàng loạt một lượt.
- **Quality gate mỗi phase:** (1) `pnpm test` xanh · (2) `tsc` sạch · (3) verify live (hoặc ghi rõ
  "chưa verify" + lý do).
- **Nguồn kế hoạch:** `.specify/` là nguồn planning chính (constitution / spec / plan / tasks / BACKLOG).
  `research/` giữ ở `plans/`; `references/` ở **root repo** (đều gitignore, đều là tư liệu — KHÔNG
  phải kế hoạch). Ghi tiến độ vào đúng artifact đang làm.
- Nghiên cứu trước khi làm; chủ động phản biện hướng đang làm; đề xuất phương án tốt hơn +
  ghi vướng mắc vào plan để không miss.

## Governance

- Hiến pháp này **TỐI CAO** — mọi spec / plan / task / code PHẢI tuân. Xung đột → hiến pháp thắng.
- **Sửa đổi:** ghi rõ version bump + lý do + ngày; cập nhật Sync Impact Report ở đầu file.
- **Semver:** MAJOR = xoá / định nghĩa lại nguyên tắc không tương thích · MINOR = thêm nguyên tắc
  hoặc mục mới · PATCH = làm rõ câu chữ, không đổi ngữ nghĩa.
- Mỗi feature (qua `/speckit-plan`) MUST có mục **Constitution Check** đối chiếu 7 nguyên tắc I–VII.
- **Guidance runtime:** `plans/KE-HOACH-magic-motion.md` (lịch sử thiết kế + trạng thái phase) ·
  `README.md` (Golden Record cấp cao).

**Version**: 1.1.1 | **Ratified**: 2026-07-06 | **Last Amended**: 2026-07-06
