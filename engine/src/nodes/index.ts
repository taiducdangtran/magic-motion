import { Registry } from '../engine/registry.js'
import { triggerStart, refNode, loadLocalImage } from './input.js'
import { script } from './script.js'
import { scene } from './scene.js'
import { concat, exportNode, sequence, textOverlay, render } from './assembly.js'
import { voice, audioMix } from './audio.js'

/**
 * Registry các node nghiệp vụ của pipeline (theo bản phác Google Flow / app-logic của anh).
 * Mỗi node = 1 NodeDef (kind, accepts/output typed port, compute()), khai báo trong file
 * theo STAGE của pipeline:
 *   - input.ts     : trigger + reference/ingredient (nơi feature 001 thêm Reference / Camera Path)
 *   - script.ts    : llm → storyboard
 *   - scene.ts     : storyboard → video (gen)
 *   - assembly.ts  : concat / export / sequence / textOverlay / render (dựng & render)
 *   - audio.ts     : voice / audioMix
 * Thêm node mới = thêm 1 NodeDef vào file stage tương ứng + đăng ký ở buildRegistry() dưới đây.
 */
export function buildRegistry(): Registry {
  const r = new Registry()
  for (const def of [
    triggerStart,
    refNode('character'),
    refNode('asset'),
    refNode('background'),
    script,
    scene,
    concat,
    exportNode,
    sequence,
    textOverlay,
    voice,
    audioMix,
    render,
  ]) {
    r.register(def)
  }
  return r
}

// Public surface giữ nguyên: loadLocalImage được re-export (được import từ './nodes/index.js').
export { loadLocalImage }
