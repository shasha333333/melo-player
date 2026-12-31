import { useRef, type ChangeEvent } from 'react'
import type { AudioDirectoryState } from '../media/BrowserAudioDirectory'

interface StartViewProps {
  readonly loadingFileName: string | null
  readonly directoryLoadingFileName: string | null
  readonly errorMessage: string | null
  readonly directoryFileError: string | null
  readonly directoryState: AudioDirectoryState
  readonly onFileSelected: (file: File) => void
  readonly onChooseDirectory: () => void
  readonly onRequestDirectoryAccess: () => void
  readonly onDirectoryAudioPicker: () => Promise<boolean>
}

const AUDIO_ACCEPT = 'audio/*,.mp3,.flac,.m4a,.aac,.wav,.ogg,.opus'

export function StartView({
  loadingFileName,
  directoryLoadingFileName,
  errorMessage,
  directoryFileError,
  directoryState,
  onFileSelected,
  onChooseDirectory,
  onRequestDirectoryAccess,
  onDirectoryAudioPicker,
}: StartViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const isLoading = loadingFileName !== null || directoryLoadingFileName !== null

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''

    if (file !== undefined) {
      onFileSelected(file)
    }
  }

  const handleAudioSelection = async () => {
    if (directoryState.kind === 'ready' && (await onDirectoryAudioPicker())) {
      return
    }

    fileInputRef.current?.click()
  }

  return (
    <main className="app-shell" data-screen="start">
      <p className="app-shell__eyebrow">Local-first lyric poster player</p>
      <h1 className="app-shell__title">Melo Player</h1>
      <span className="app-shell__rule" aria-hidden="true" />
      <p className="app-shell__tagline">本地优先的歌词海报播放器</p>

      <div className="start-actions">
        <button data-action="chooseSong"
          className="start-actions__primary"
          type="button"
          onClick={() => {
            void handleAudioSelection()
          }}
          disabled={isLoading}
        >
          选择本地歌曲
        </button>
        <input
          ref={fileInputRef}
          className="visually-hidden"
          type="file"
          accept={AUDIO_ACCEPT}
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileChange}
        />
        {loadingFileName !== null && (
          <p className="start-actions__status" role="status">
            正在解析「{loadingFileName}」…
          </p>
        )}
        {errorMessage !== null && (
          <p className="start-actions__error" role="alert">
            {errorMessage}
          </p>
        )}
        <p className="start-actions__hint">搜封面和歌词时会向 iTunes、LRCLIB 发送歌曲信息，增强歌词从 GitHub 的 AMLL 库读取。音频留在本机。</p>
        {directoryState.kind === 'unsupported' ? (
          <p className="start-actions__hint">
            当前浏览器不支持音乐目录授权；仍可选择单首歌曲，但无法保存同目录 LRC。
          </p>
        ) : (
          <section className="start-directory" aria-label="音乐文件夹">
            {directoryState.kind === 'ready' ? (
              <>
                <button data-action="directory"
                  className="start-directory__label start-directory__location"
                  type="button"
                  onClick={onChooseDirectory}
                  disabled={isLoading}
                  title="点击更换音乐文件夹"
                  aria-label={`更换音乐文件夹，当前为${directoryState.directoryName}`}
                >
                  当前音乐文件夹：{directoryState.directoryName}
                  {!directoryState.persisted && '（授权不会在下次打开时保留）'}
                </button>
              </>
            ) : directoryState.kind === 'permission-required' ? (
              <>
                <p className="start-directory__label">
                  请重新授权访问「{directoryState.directoryName}」，以读取歌曲和同目录 LRC。
                </p>
                <button data-action="authorize"
                  className="start-actions__secondary"
                  type="button"
                  onClick={onRequestDirectoryAccess}
                  disabled={isLoading}
                >
                  重新授权
                </button>
              </>
            ) : directoryState.kind === 'error' ? (
              <>
                <p className="start-actions__error" role="alert">
                  {directoryState.message}
                </p>
                <button data-action="directory"
                  className="start-actions__secondary"
                  type="button"
                  onClick={onChooseDirectory}
                  disabled={isLoading}
                >
                  重新选择音乐文件夹
                </button>
              </>
            ) : (
              <button data-action="directory"
                className="start-actions__secondary"
                type="button"
                onClick={onChooseDirectory}
                disabled={isLoading}
              >
                选择音乐文件夹并授权读写
              </button>
            )}
            {directoryLoadingFileName !== null && (
              <p className="start-actions__status" role="status">
                正在读取「{directoryLoadingFileName}」…
              </p>
            )}
            {directoryFileError !== null && (
              <p className="start-actions__error" role="alert">
                {directoryFileError}
              </p>
            )}
          </section>
        )}
      </div>
    </main>
  )
}
