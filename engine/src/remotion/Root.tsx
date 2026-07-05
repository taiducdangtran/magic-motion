import { Composition } from 'remotion'
import { MagicVideo, type MagicVideoProps } from './MagicVideo'

type Props = MagicVideoProps & { width: number; height: number; fps: number }

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="MagicVideo"
      component={MagicVideo as React.FC<Props>}
      durationInFrames={240}
      fps={24}
      width={1080}
      height={1920}
      defaultProps={{ clips: [], transitions: [], texts: [], audio: undefined, width: 1080, height: 1920, fps: 24 } as Props}
      calculateMetadata={({ props }) => {
        // Tổng thời lượng = tổng frame clip − overlap transition (chuẩn TransitionSeries).
        const totalClip = props.clips.reduce((s, c) => s + c.durationInFrames, 0)
        const overlap = props.transitions.reduce((s, t) => s + (t.type !== 'none' ? t.durationInFrames : 0), 0)
        return {
          durationInFrames: Math.max(1, totalClip - overlap),
          width: props.width,
          height: props.height,
          fps: props.fps,
        }
      }}
    />
  )
}
