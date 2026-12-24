import type { ReactNode } from 'react'
import type { Clip } from '../engine/types'
import { thumbPath, useClipUrl } from '../store/clips'

const Icon = ({ size = 22, fill = 'none', children }: { size?: number; fill?: string; children: ReactNode }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)
export const VideoIcon = () => (
  <Icon size={24}>
    <rect x="2.5" y="6.5" width="13" height="11" rx="2.5" />
    <path d="M15.500 10.800l6-3.300v9l-6-3.300" />
  </Icon>
)
export const CameraIcon = () => (
  <Icon size={26}>
    <path d="M4 7.500h3.500L9 5h6l1.500 2.500H20v11.500H4z" />
    <circle cx="12" cy="13" r="3.400" />
  </Icon>
)
export const PhotosIcon = () => (
  <Icon size={26}>
    <rect x="3" y="4.500" width="18" height="15" rx="2.500" />
    <circle cx="8.500" cy="9.500" r="1.600" />
    <path d="M4 17l5-4.500 3.500 3 3.500-4 4.500 4.500" />
  </Icon>
)
export const HeartIcon = () => (
  <Icon size={20}>
    <path d="M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.400 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z" />
  </Icon>
)
export const LaughIcon = () => (
  <Icon size={20}>
    <circle cx="12" cy="12" r="8.500" />
    <path d="M7.500 13h9a4.500 4.500 0 0 1-9 0zM8 9.500l1.500-1 1.500 1M13 9.500l1.500-1 1.500 1" />
  </Icon>
)
export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)
export const FlipIcon = () => (
  <Icon>
    <path d="M4 10a8 8 0 0 1 14-3.500M20 14a8 8 0 0 1-14 3.500M18 3v4h-4M6 21v-4h4" />
  </Icon>
)
export const MoreIcon = () => (
  <Icon>
    <circle cx="5" cy="12" r="1.200" />
    <circle cx="12" cy="12" r="1.200" />
    <circle cx="19" cy="12" r="1.200" />
  </Icon>
)
export const PauseIcon = ({ size = 14 }: { size?: number }) => (
  <Icon size={size} fill="currentColor">
    <path d="M7 5.500h3v13H7zM14 5.500h3v13h-3z" />
  </Icon>
)
/** A circular arrow, pointing back or forward. */
export const SkipIcon = ({ back }: { back?: boolean }) => (
  <svg aria-hidden="true" width={30} height={30} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <g transform={back ? undefined : 'matrix(-1 0 0 1 24 0)'}>
      <path d="M5.500 7.500A8.500 8.500 0 1 1 3.500 13" />
      <path d="M5 3.500v4.500h4.500" />
    </g>
    <text x="12" y="15.800" textAnchor="middle" fontSize="8.500" fontWeight="800" fill="currentColor" stroke="none">
      5
    </text>
  </svg>
)
export const PlayIcon = ({ size = 14 }: { size?: number }) => (
  <Icon size={size} fill="currentColor">
    <path d="M8 5.500v13l10.500-6.500z" />
  </Icon>
)

/** The small picture for a clip, with a play mark on videos. The video itself isn't fetched until it's opened. */
export function ClipThumb({ code, clip, play }: { code: string; clip: Clip; play: number }) {
  const url = useClipUrl(thumbPath(code, clip))
  return (
    <span className="cthumb">
      {url && <img src={url} alt="" loading="lazy" />}
      {clip.kind === 'video' && (
        <span className="cplay" style={{ width: play, height: play }}>
          <PlayIcon size={Math.round(play * 0.55)} />
        </span>
      )}
    </span>
  )
}

/** Circles for under par, squares for over, so the marks read without relying on colour. */
export function ScoreMark({ gross, par, small }: { gross: number; par: number; small?: boolean }) {
  if (gross === 0) return <span className="smark pu">P/U</span>
  const d = gross - par
  const kind = d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'double'
  return <span className={`smark ${kind} ${small ? 'sm' : ''}`}>{gross}</span>
}

/** Marks a hole with something to watch: a play sign for a video, a picture for a photo. */
export const ClipMark = ({ video }: { video: boolean }) => (
  <span className="vmark">
    {video ? (
      <PlayIcon size={13} />
    ) : (
      <Icon size={14}>
        <path d="M3 7h4.500L9 4.500h6L16.500 7H21v13H3z" />
        <circle cx="12" cy="13" r="3.500" />
      </Icon>
    )}
  </span>
)

export function ScoreKey({ video, photo }: { video?: boolean; photo?: boolean }) {
  return (
    <div className="skey">
      <span><ScoreMark gross={2} par={4} small /> Eagle</span>
      <span><ScoreMark gross={3} par={4} small /> Birdie</span>
      <span><ScoreMark gross={4} par={4} small /> Par</span>
      <span><ScoreMark gross={5} par={4} small /> Bogey</span>
      <span><ScoreMark gross={6} par={4} small /> Double +</span>
      {video && <span><ClipMark video /> Video</span>}
      {photo && <span><ClipMark video={false} /> Photo</span>}
    </div>
  )
}
