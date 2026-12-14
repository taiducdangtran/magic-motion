/**
 * Type system của Magic Motion engine (theo thiết kế KHỐI 1 trong kế hoạch gốc).
 * Port có "nhãn kiểu" — nối dây phải khớp kiểu (giống ComfyUI) để bắt lỗi TRƯỚC khi tốn tiền API.
 */

export type PortType =
  | 'trigger'
  | 'reference'
  | 'storyboard'
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'composition'
  | 'final'
  | 'any'

export type NodeKind = 'input' | 'llm' | 'generative' | 'utility'

/** Dữ liệu chạy qua dây giữa các node. */
export interface PortValue {
  type: PortType
  value: unknown
}

export interface ParamSpec {
  name: string
  label?: string // nhãn hiển thị (UI); thiếu → dùng name
  type: 'string' | 'text' | 'number' | 'boolean' | 'enum' | 'image' | 'shots'
  options?: string[] // cho type 'enum'
  default?: unknown
  placeholder?: string // gợi ý nhập (UI)
  optional?: boolean // field không bắt buộc
}

/** Định nghĩa 1 loại node (đăng ký vào registry). */
export interface NodeDef {
  type: string
  kind: NodeKind
  category: string
  accepts: PortType[] // [] = node nguồn (không nhận input)
  output: PortType | null // null = node đích (sink)
  params?: ParamSpec[]
  compute(ctx: ComputeCtx): Promise<PortValue | null>
}

/** Ngữ cảnh truyền vào compute() của node. */
export interface ComputeCtx {
  nodeId: string
  data: Record<string, unknown> // node.data từ graph JSON
  inputs: PortValue[] // output các node cha (theo edge), giữ thứ tự edge
  jobs: JobRunner
  provider: Provider
  renderer: Renderer
}

// ── Graph JSON (định dạng React Flow — tương thích Google AI Studio + canvas 2PM) ──
export interface GraphNode {
  id: string
  type: string
  position?: { x: number; y: number }
  data?: Record<string, unknown>
}
export interface GraphEdge {
  id?: string
  source: string
  target: string
}
export interface GraphJSON {
  nodes: GraphNode[]
  edges: GraphEdge[]
  viewport?: unknown
}

/**
 * Node schema đã serialize (bỏ hàm compute) — hợp đồng canvas↔engine.
 * API `/nodes/schema` trả mảng này để web dựng palette (theo category) + Inspector (theo params)
 * + validate typed-port (accepts/output). Thêm node ở engine → tự hiện trên canvas, khỏi sửa UI.
 */
export interface NodeSchema {
  type: string
  kind: NodeKind
  category: string
  accepts: PortType[]
  output: PortType | null
  params: ParamSpec[]
}

// ── Reference image (Phase 6) — nhất quán nhân vật/đạo cụ/bối cảnh ──
export interface RefImage {
  bytes?: string // base64 (engine sinh, hoặc đọc từ file anh cấp)
  uri?: string // path gốc / file out/ (provenance + cache identity)
  mimeType?: string // image/png | image/jpeg
  role?: 'subject' | 'first_frame' | 'last_frame' | 'style' // mặc định 'subject'
}
export interface Reference {
  kind: string
  name: string
  description: string
  image?: RefImage
}

// ── i2v mode (feature 001) — chế độ image-to-video, adapter map ảnh theo mode ──
export type I2vMode = 'subject' | 'first_frame' | 'camera_path'

/** 1 điểm trên đường bay camera — toạ độ CHUẨN HOÁ [0,1] theo ảnh ref (x ngang, y dọc). */
export interface CameraPathPoint {
  x: number
  y: number
}
/** Đường đi camera vẽ lên ảnh ref (feature 001 — bài toán 4, góc máy điện ảnh). */
export interface CameraPathSpec {
  points: CameraPathPoint[] // polyline ≥ 2 điểm (validate ở node cameraPath)
  motion: 'linear' | 'orbit' // orbit = vòng quanh chủ thể (thường ở đoạn cuối)
  speed: 'slow' | 'medium' | 'fast' // → map vào prompt
  direction?: 'forward' | 'reverse' // chiều đi camera (mặc định forward)
  style?: string // vd "cinematic drone", "handheld"
  guideColor?: string // màu đường annotate vẽ lên ảnh (mặc định đỏ)
}

/**
 * AnnotateProvider (feature 001) — vẽ đường bay/mũi tên/orbit lên ảnh ref → ảnh annotated
 * (role 'first_frame') để i2v camera_path. Bản thật = Remotion still; mock = placeholder.
 * Wire vào router.annotateProvider (khuôn imageProvider/ttsProvider).
 */
export interface AnnotateProvider {
  annotate(args: { image: RefImage; path: CameraPathSpec }): Promise<RefImage> // ảnh annotated, role 'first_frame', lưu out/annot-<hash>.png
}

// ── Provider (giấu chi tiết API model; Phase 0 = mock) ──
export interface Provider {
  generateVideo(args: {
    model: string
    prompt: string
    aspectRatio?: string
    durationSeconds?: number
    referenceImages?: RefImage[] // Phase 6 — ảnh chủ thể (subject) / first-frame
    i2vMode?: I2vMode // feature 001 — chế độ i2v (mặc định 'subject' → backward-compat p4/p5/p6)
  }): Promise<PortValue>
  /** Text-to-speech (Phase 5 — ElevenLabs). Trả PortValue type 'audio' với value.uri (mp3 đã tải về outDir). */
  tts(args: { text: string; voiceId?: string; modelId?: string }): Promise<PortValue>
  /** Phase 6 — text-to-image (Nano Banana). OPTIONAL: chỉ mock + googleImage implement; video provider bỏ qua. */
  generateImage?(args: { prompt: string; model?: string; aspectRatio?: string }): Promise<PortValue>
  /** feature 001 — vẽ đường camera lên ảnh ref. OPTIONAL (khuôn generateImage): router uỷ cho annotateProvider. */
  annotate?(args: { image: RefImage; path: CameraPathSpec }): Promise<RefImage>
}

// ── Bản dựng video CHƯA render (Phase 4a) — Remotion render lazy 1 pass ở node cuối ──
export interface ClipSpec {
  uri: string // đường dẫn clip (phải nằm trong outDir — ràng buộc nhánh C Remotion staticFile)
  durationInFrames: number
  sceneIndex: number
  title?: string
  dialogue?: string
}
export interface TransitionSpec {
  type: 'fade' | 'slide' | 'wipe' | 'flip' | 'none'
  durationInFrames: number
  direction?: 'from-left' | 'from-right' | 'from-top' | 'from-bottom'
}
export interface TextSpec {
  kind: 'subtitle' | 'title'
  clipIndex: number // index trong clips[]
  content: string
}
// ── Audio (Phase 5) — voice ElevenLabs + nhạc nền, trộn 1 pass trong Remotion ──
export interface VoiceTrack {
  clipIndex: number // gắn voice vào cảnh nào (đồng bộ theo frame bắt đầu cảnh, có trừ overlap transition)
  uri: string // file mp3 (phải nằm trong outDir — ràng buộc nhánh C staticFile)
  durationInFrames?: number // renderer đo bằng ffprobe nếu thiếu
  volume?: number // 0..1, mặc định 1
}
export interface MusicTrack {
  uri: string // file nhạc (phải nằm trong outDir; renderer copy vào nếu ở ngoài)
  volume?: number // 0..1, mặc định 0.2
}
export interface AudioSpec {
  voices: VoiceTrack[]
  music?: MusicTrack
  keepSceneAudio: boolean // false (mặc định) = mute tiếng gốc Veo — voiceover-driven
  sceneAudioVolume?: number // khi keepSceneAudio=true: volume tiếng gốc (mặc định 1)
}
export interface ComposeSpec {
  clips: ClipSpec[]
  transitions: TransitionSpec[] // n-1 phần tử (giữa mỗi cặp clip liền kề)
  texts: TextSpec[]
  audio?: AudioSpec // Phase 5 — thiếu = giữ tiếng gốc clip (backward-compatible p4)
  width: number
  height: number
  fps: number
}

// ── Renderer (giấu chi tiết công cụ ghép/dựng: ffmpeg concat + Remotion compose) ──
export interface Renderer {
  /** Ghép danh sách file video (theo thứ tự) → 1 video (Phase 3, ffmpeg). Trả uri/path kết quả. */
  concat(inputs: string[], outName: string): Promise<string>
  /** Dựng video có transition + text từ bản dựng → 1 video (Phase 4, Remotion). Trả path kết quả. */
  compose(spec: ComposeSpec, outName: string): Promise<string>
}

// ── Job runner (lock/cache/retry — chống đốt tiền) ──
export interface JobRunner {
  run(key: string, fn: () => Promise<PortValue>, opts?: { retries?: number }): Promise<PortValue>
  readonly calls: number // số lần fn() THỰC SỰ chạy (cache miss) — cho test
}
