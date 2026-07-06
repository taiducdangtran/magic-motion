# Phase 1 Contracts — Interface (internal engine)

> Engine headless: "contract" = interface TS mà node/provider phải tuân. Mọi thay đổi là **thêm field
> optional** → backward-compat (recipe p4/p5/p6 typecheck + chạy y nguyên).

## 1. `Provider.generateVideo` — thêm i2v mode

```ts
generateVideo(args: {
  model: string
  prompt: string
  aspectRatio?: string
  durationSeconds?: number
  referenceImages?: RefImage[]        // Phase 6 — giữ
  i2vMode?: 'subject' | 'first_frame' | 'camera_path'   // MỚI, optional (mặc định 'subject')
}): Promise<PortValue>                // type 'video'
```

- **Hợp đồng adapter theo mode**:
  - `subject`: như Phase 6 (veo `config.referenceImages` asset ≤3 / kling multi-image2video v1-6 / seedance `content[].role`).
  - `first_frame`: ảnh role `first_frame` → veo `image` top-level / kling `image` (image2video start) / seedance `content[]` image làm khung đầu.
  - `camera_path`: giống `first_frame` nhưng ảnh = ảnh-đã-annotate; prompt kèm mô tả path + "remove guide line".
- Provider KHÔNG hỗ trợ i2v mode yêu cầu → **coerce về gần nhất + log** (không im lặng, không throw giữa chừng đốt tiền).

## 2. `AnnotateProvider` — MỚI (vẽ đường lên ảnh)

```ts
interface AnnotateProvider {
  annotate(args: {
    image: RefImage                   // ảnh nền
    path: CameraPathSpec              // đường + orbit + màu
  }): Promise<RefImage>               // ảnh annotated, role 'first_frame', lưu out/annot-<hash>.png (skip-if-exists)
}
```

- Wire vào `router.annotateProvider` (khuôn `imageProvider`/`ttsProvider`). Bản thật = Remotion still;
  `mock` trả placeholder (test offline).

## 3. Node `cameraPath` — MỚI (utility)

| Thuộc tính | Giá trị |
|---|---|
| `kind` | `utility` |
| `accepts` | `reference` (ảnh ref để vẽ đường lên) |
| `output` | `reference` (ảnh annotated role first_frame + gắn i2vMode camera_path) |
| `params` | `points`, `motion`, `direction`, `speed`, `style`, `guideColor` |
| compute | gọi `annotateProvider.annotate` (qua `jobs` cache) → reference mới |

- Typed-port: nối `cameraPath.output(reference)` → `script`/`scene` như reference thường. `points` < 2
  hoặc toạ độ ngoài [0,1] → `ValidationError` TRƯỚC khi tốn tiền (Nguyên tắc IV).

## 4. Node `refNode` — thêm mode `first_frame`

```text
d.image (path) + d.mode:'first_frame'  → RefImage{role:'first_frame'}  (sản phẩm thật — product fidelity)
d.image (path) [mặc định]              → RefImage{role:'subject'}       (Phase 6 — nhân vật/bối cảnh)
d.generateImage:true                   → sinh canonical (Phase 6)       (khi chưa có ảnh thật)
không gì                               → text-only (backward-compat)
```

## 5. `mock` provider (test offline)

- `annotate` trả placeholder ảnh (ghi số điểm path để assert).
- `generateVideo` phản chiếu `i2vMode` + số `referenceImages` (cho test assert), 0 mạng.
