import { AbsoluteFill, OffthreadVideo, Audio, Sequence, staticFile } from 'remotion'
import { TransitionSeries, linearTiming } from '@remotion/transitions'
import { fade } from '@remotion/transitions/fade'
import { slide } from '@remotion/transitions/slide'
import { wipe } from '@remotion/transitions/wipe'
import { flip } from '@remotion/transitions/flip'

// Kiểu props (không import type xuyên biên để Remotion bundle độc lập).
// file = basename clip/audio trong publicDir (staticFile — nhánh C spike). durationInFrames đã đo ffprobe ở renderer.
type Clip = { file: string; durationInFrames: number; sceneIndex: number; title?: string; dialogue?: string }
type Transition = { type: 'fade' | 'slide' | 'wipe' | 'flip' | 'none'; durationInFrames: number; direction?: string }
type Text = { kind: 'subtitle' | 'title'; clipIndex: number; content: string }
// Audio (Phase 5) — voice per-cảnh + nhạc nền, trộn khi renderMedia.
type VoiceLayer = { clipIndex: number; file: string; durationInFrames?: number; volume?: number }
type MusicLayer = { file: string; volume?: number }
type AudioProps = { voices: VoiceLayer[]; music?: MusicLayer; keepSceneAudio: boolean; sceneAudioVolume?: number }
export type MagicVideoProps = { clips: Clip[]; transitions: Transition[]; texts: Text[]; audio?: AudioProps }

function presentation(t: Transition) {
  const dir = (t.direction ?? 'from-right') as 'from-left' | 'from-right' | 'from-top' | 'from-bottom'
  switch (t.type) {
    case 'slide':
      return slide({ direction: dir })
    case 'wipe':
      return wipe({ direction: dir })
    case 'flip':
      return flip()
    case 'fade':
    default:
      return fade()
  }
}

/** Frame bắt đầu mỗi cảnh trên timeline — có trừ overlap transition (chuẩn TransitionSeries). */
function sceneStarts(clips: Clip[], transitions: Transition[]): number[] {
  const starts = [0]
  for (let i = 1; i < clips.length; i++) {
    const t = transitions[i - 1]
    const overlap = t && t.type !== 'none' ? t.durationInFrames : 0
    starts[i] = starts[i - 1] + clips[i - 1].durationInFrames - overlap
  }
  return starts
}

const TextLayer: React.FC<{ texts: Text[]; clipIndex: number }> = ({ texts, clipIndex }) => {
  const subs = texts.filter((t) => t.clipIndex === clipIndex && t.kind === 'subtitle')
  const titles = texts.filter((t) => t.clipIndex === clipIndex && t.kind === 'title')
  return (
    <AbsoluteFill>
      {titles.map((t, i) => (
        <div
          key={`ti-${i}`}
          style={{
            position: 'absolute', top: 96, left: 64, right: 64, color: 'white',
            fontFamily: 'sans-serif', fontSize: 56, fontWeight: 700, textShadow: '0 2px 12px rgba(0,0,0,.8)',
          }}
        >
          {t.content}
        </div>
      ))}
      {subs.map((t, i) => (
        <div
          key={`su-${i}`}
          style={{
            position: 'absolute', bottom: 140, left: 48, right: 48, textAlign: 'center', color: 'white',
            fontFamily: 'sans-serif', fontSize: 44, lineHeight: 1.3, textShadow: '0 2px 10px rgba(0,0,0,.9)',
          }}
        >
          {t.content}
        </div>
      ))}
    </AbsoluteFill>
  )
}

export const MagicVideo: React.FC<MagicVideoProps> = ({ clips, transitions, texts, audio }) => {
  // Tiếng gốc clip: mute khi có audioMix và keepSceneAudio=false (voiceover-driven). Thiếu audio → giữ như p4.
  const muteScene = audio ? !audio.keepSceneAudio : false
  const sceneVol = audio?.keepSceneAudio ? audio.sceneAudioVolume ?? 1 : undefined
  const starts = sceneStarts(clips, transitions)
  return (
    <AbsoluteFill style={{ backgroundColor: 'black' }}>
      <TransitionSeries>
        {clips.flatMap((clip, i) => {
          const seq = (
            <TransitionSeries.Sequence key={`c-${i}`} durationInFrames={clip.durationInFrames}>
              <AbsoluteFill>
                <OffthreadVideo src={staticFile(clip.file)} muted={muteScene} volume={sceneVol} />
                <TextLayer texts={texts} clipIndex={i} />
              </AbsoluteFill>
            </TransitionSeries.Sequence>
          )
          const t = transitions[i] // transition SAU clip i (nối clip i → i+1)
          if (i < clips.length - 1 && t && t.type !== 'none') {
            return [
              seq,
              <TransitionSeries.Transition
                key={`t-${i}`}
                presentation={presentation(t)}
                timing={linearTiming({ durationInFrames: t.durationInFrames })}
              />,
            ]
          }
          return [seq]
        })}
      </TransitionSeries>

      {/* ── Audio (Phase 5): trộn cùng lúc renderMedia — nằm NGOÀI TransitionSeries để không bị transition "ăn" ── */}
      {audio?.music && <Audio src={staticFile(audio.music.file)} volume={audio.music.volume ?? 0.2} loop />}
      {audio?.voices.map((v, i) => (
        <Sequence key={`voice-${i}`} from={starts[v.clipIndex] ?? 0} durationInFrames={v.durationInFrames}>
          <Audio src={staticFile(v.file)} volume={v.volume ?? 1} />
        </Sequence>
      ))}
    </AbsoluteFill>
  )
}
