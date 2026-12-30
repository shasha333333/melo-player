import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CoverCardInput } from '../export/coverCard'
import { useDeferredPreference } from '../storage/useDeferredPreference'
import { coverFileNameFor } from '../export/coverFileName'
import { chooseCoverFolder, saveCoverFile } from '../export/coverFolder'
import { captureScene, type StillFrame } from '../export/coverStill'
import { loadCoverLayout, needsArtwork, saveCoverLayout, usesScene, type CoverLayout } from '../export/coverLayout'
import type { PosterMotionFrame, PosterMotionSettings } from '../motion/posterMotion'
import type { LoadedSong } from '../session/MeloPlayerSession'
import { resolveTheme, type ResolvedTheme } from '../theme/posterTheme'

export function useCoverExport(
  song: LoadedSong,
  theme: ResolvedTheme,
  motion: PosterMotionSettings,
  motionFrame: PosterMotionFrame,
  getObsOutputName: () => string,
  lyric: string | null,
) {
  const { cover, poster, playback } = song
  const stageRef = useRef<HTMLElement>(null)
  const [coverLayout, setCoverLayout] = useState(loadCoverLayout)
  const [coverExportMessage, setCoverExportMessage] = useState<string | null>(null)
  const [pin, setPin] = useState<{ frame: StillFrame; motionFrame: PosterMotionFrame } | null>(null)
  const [track, setTrack] = useState({ name: song.fileName, cover })
  if (track.name !== song.fileName || track.cover !== cover) {
    setTrack({ name: song.fileName, cover })
    setCoverExportMessage(null)
    setPin(null)
  }

  const pausedAt = playback.status === 'playing' ? null : playback.positionSeconds
  const album = song.trackInfo.album
  const previewSource = useMemo(
    () => ({ poster, album, cover, theme, motion, pausedAt, pin }),
    [poster, album, cover, theme, motion, pausedAt, pin],
  )
  const latest = { track, poster, album, cover, theme, playback, motionFrame, motion, lyric, pin, coverLayout }
  const current = useRef(latest)
  useLayoutEffect(() => { current.current = latest })
  useDeferredPreference(coverLayout, saveCoverLayout)

  const handleCoverLayoutChange = useCallback((next: CoverLayout) => {
    if (next.design !== 'still' || next.source !== current.current.coverLayout.source) setPin(null)
    setCoverExportMessage(null)
    setCoverLayout(next)
  }, [])

  const readCard = useCallback((options: CoverLayout): CoverCardInput | null => {
    const source = current.current
    const { poster, playback, pin } = source
    const art = needsArtwork(options) ? source.cover : null
    if (needsArtwork(options) && !art) return null
    const frame = options.design === 'still' ? pin?.frame ?? {
      seconds: playback.positionSeconds,
      duration: playback.durationSeconds,
      lyric: source.lyric,
      scene: usesScene(options) ? captureScene(stageRef.current) : null,
    } : undefined
    if (usesScene(options) && !frame?.scene) return null
    const subtitle = {
      auto: poster.artist ?? source.album, subtitle: poster.subtitle, album: source.album, none: undefined,
    }[options.caption]
    return {
      title: poster.title, subtitle, cover: art, frame,
      theme: options.paper === 'theme' ? source.theme
        : resolveTheme(options.paper === 'dark' ? 'dark-gallery' : 'light-paper', null),
      grainOpacity: source.motion.paperGrain.enabled ? source.motion.paperGrain.opacity : 0,
      layout: { ...options, mode: 'mobile' },
      motionFrame: pin?.motionFrame ?? source.motionFrame,
    }
  }, [])

  const togglePin = useCallback(() => {
    setCoverExportMessage(null)
    const source = current.current
    if (source.pin) {
      setPin(null)
      return
    }
    const card = readCard(source.coverLayout)
    if (!card?.frame) {
      setCoverExportMessage('画面尚未就绪，请检查剧照来源。')
      return
    }
    setPin({ frame: card.frame, motionFrame: source.motionFrame })
  }, [readCard])
  const snapshotCoverExport = useCallback(() => {
    // 开录时固定内容与版式，录制中途的改动不影响这次导出
    const card = readCard(current.current.coverLayout)
    const rendered = card
      ? import('../export/coverCard').then(({ renderCoverCard }) => renderCoverCard(card))
      : Promise.resolve(null)
    rendered.catch(() => {})
    return async (fileName: string) => {
      const blob = await rendered
      return blob === null ? null : saveCoverFile(fileName, blob)
    }
  }, [readCard])
  const captureCoverExport = useCallback(() => {
    const scene = usesScene(current.current.coverLayout)
    const exportCover = snapshotCoverExport()
    return async (outputPath: string) => {
      const result = await exportCover(coverFileNameFor(outputPath))
      if (result === null) {
        return scene ? '开录时氛围画面未就绪，未导出封面图。' : '当前歌曲没有封面，未导出封面图。'
      }
      return result.kind === 'download'
        ? '封面已走浏览器下载（封面文件夹未选择或未授权）。'
        : null
    }
  }, [snapshotCoverExport])
  const latestExport = useRef(0)

  const handleExportCover = useCallback(() => {
    const scene = usesScene(current.current.coverLayout)
    const started = current.current.track
    const operation = ++latestExport.current
    setCoverExportMessage('正在导出…')
    void snapshotCoverExport()(`${getObsOutputName()}.png`).then(
      (result) => {
        if (operation !== latestExport.current || started !== current.current.track) return
        setCoverExportMessage(
          result === null
            ? scene ? '请先启用氛围背景或可视化。' : '当前歌曲没有封面。'
            : result.kind === 'folder'
              ? `已保存到「${result.directoryName}」。`
              : '已通过浏览器下载。',
        )
      },
      () => {
        if (operation === latestExport.current) setCoverExportMessage('封面导出失败。')
      },
    )
  }, [getObsOutputName, snapshotCoverExport])
  const handleChooseCoverFolder = useCallback(() => {
    void chooseCoverFolder().then(
      (name) => {
        if (name !== null) setCoverExportMessage(`封面将保存到「${name}」。`)
      },
      () => setCoverExportMessage('无法选择封面文件夹。'),
    )
  }, [])

  return {
    stageRef, togglePin, pinnedAt: pin?.frame.seconds ?? null,
    previewSource, coverLayout, coverExportMessage, handleCoverLayoutChange, readCard,
    captureCoverExport, handleExportCover, handleChooseCoverFolder,
  }
}
