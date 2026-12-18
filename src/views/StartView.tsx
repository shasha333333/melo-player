import { useRef, type ChangeEvent } from 'react'

interface StartViewProps {
  readonly loadingFileName: string | null
  readonly errorMessage: string | null
  readonly onFileSelected: (file: File) => void
}

const AUDIO_ACCEPT = 'audio/*,.mp3,.flac,.m4a,.aac,.wav,.ogg,.opus'

export function StartView({ loadingFileName, errorMessage, onFileSelected }: StartViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const isLoading = loadingFileName !== null

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''

    if (file !== undefined) {
      onFileSelected(file)
    }
  }

  return (
    <main className="app-shell" data-screen="start">
      <p className="app-shell__eyebrow">Local-first lyric poster player</p>
      <h1 className="app-shell__title">Melo Player</h1>
      <span className="app-shell__rule" aria-hidden="true" />
      <p className="app-shell__tagline">本地优先的歌词海报播放器</p>

      <div className="start-actions">
        <button
          className="start-actions__primary"
          type="button"
          onClick={() => fileInputRef.current?.click()}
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
        <p className="start-actions__hint">歌曲信息与素材只在本机解析，不会上传。</p>
      </div>
    </main>
  )
}
