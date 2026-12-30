import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { renderCoverCard, type CoverCardInput } from '../export/coverCard'
import { useDeferredPreference } from '../storage/useDeferredPreference'
import { coverFileNameFor } from '../export/coverFileName'
import { chooseCoverFolder, saveCoverFile } from '../export/coverFolder'
import { loadCoverLayout, saveCoverLayout, type CoverLayout } from '../export/coverLayout'
import type { PosterMotionFrame, PosterMotionSettings } from '../motion/posterMotion'
import type { LoadedSong } from '../session/MeloPlayerSession'
import type { ResolvedTheme } from '../theme/posterTheme'

export function useCoverExport(
  song: LoadedSong,
  theme: ResolvedTheme,
  motion: PosterMotionSettings,
  motionFrame: PosterMotionFrame,
  getObsOutputName: () => string,
) {
  const { cover, poster, playback } = song
  const title = poster.title
  const subtitle = poster.artist ?? song.trackInfo.album
  const frozenAt = playback.status === 'playing' ? null : playback.positionSeconds
  // A preview depends on edits and still frames, not the 60 Hz animation clock.
  const previewSource = useMemo(
    () => ({ title, subtitle, cover, theme, motion, frozenAt }),
    [title, subtitle, cover, theme, motion, frozenAt],
  )
  const coverSourceRef = useRef({ ...previewSource, motionFrame })
  useLayoutEffect(() => {
    coverSourceRef.current = { ...previewSource, motionFrame }
  }, [previewSource, motionFrame])

  const [coverExportMessage, setCoverExportMessage] = useState<string | null>(null)
  const [coverLayout, setCoverLayout] = useState(loadCoverLayout)
  const coverLayoutRef = useRef(coverLayout)
  const handleCoverLayoutChange = useCallback((next: CoverLayout) => {
    coverLayoutRef.current = next
    setCoverLayout(next)
  }, [])
  useDeferredPreference(coverLayout, saveCoverLayout)
  const readCard = useCallback((options: CoverLayout): CoverCardInput | null => {
    const source = coverSourceRef.current
    if (source.cover === null) {
      return null
    }
    return {
      title: source.title,
      subtitle: source.subtitle,
      cover: source.cover,
      theme: source.theme,
      grainOpacity: source.motion.paperGrain.enabled ? source.motion.paperGrain.opacity : 0,
      layout: { ...options, mode: 'mobile' },
      motionFrame: source.motionFrame,
    }
  }, [])
  const snapshotCoverExport = useCallback(() => {
    // 开录时固定内容与版式，录制中途的改动不影响这次导出
    const card = readCard(coverLayoutRef.current)
    const rendered = card ? renderCoverCard(card) : Promise.resolve(null)
    rendered.catch(() => {})
    return async (fileName: string) => {
      const blob = await rendered
      return blob === null ? null : saveCoverFile(fileName, blob)
    }
  }, [readCard])
  const captureCoverExport = useCallback(() => {
    const exportCover = snapshotCoverExport()
    return async (outputPath: string) => {
      const result = await exportCover(coverFileNameFor(outputPath))
      if (result === null) {
        return '当前歌曲没有封面，未导出封面图。'
      }
      return result.kind === 'download'
        ? '封面已走浏览器下载（封面文件夹未选择或未授权）。'
        : null
    }
  }, [snapshotCoverExport])
  const latestExport = useRef(0)
  useLayoutEffect(() => {
    setCoverExportMessage(null)
    return () => { latestExport.current++ }
  }, [song.fileName])

  const handleExportCover = useCallback(() => {
    const operation = ++latestExport.current
    setCoverExportMessage('正在导出…')
    void snapshotCoverExport()(`${getObsOutputName()}.png`).then(
      (result) => {
        if (operation !== latestExport.current) return
        setCoverExportMessage(
          result === null
            ? '当前歌曲没有封面。'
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
    previewSource, coverLayout, coverExportMessage, handleCoverLayoutChange, readCard,
    captureCoverExport, handleExportCover, handleChooseCoverFolder,
  }
}
