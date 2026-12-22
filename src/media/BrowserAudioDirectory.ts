import type {
  AudioDirectoryLister,
  AudioDirectoryListing,
  LyricsFileReader,
  LyricsSidecarReadResult,
  LyricsSidecarStorage,
  LyricsSidecarWriteResult,
} from '../session/ports'
import { isSupportedAudioFileName, sortAudioFilesNaturally } from '../queue/songQueue'

const DATABASE_NAME = 'melo-player-local-files'
const OBJECT_STORE_NAME = 'handles'
const DIRECTORY_HANDLE_KEY = 'music-directory'

export type AudioDirectoryState =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'none' }
  | { readonly kind: 'permission-required'; readonly directoryName: string }
  | {
      readonly kind: 'ready'
      readonly directoryName: string
      readonly persisted: boolean
    }
  | { readonly kind: 'error'; readonly message: string }

export type AudioDirectoryActionResult = AudioDirectoryState | { readonly kind: 'cancelled' }

export type RecordingMarkerWriteResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'permission' | 'unwritable' }

export type AudioDirectoryFileSelectionResult =
  | {
      readonly kind: 'selected'
      readonly file: File
      readonly source: 'directory' | 'file-picker'
    }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'permission-required'; readonly directoryName: string }
  | { readonly kind: 'error'; readonly message: string }

export type AudioDirectoryFileLookupResult =
  | { readonly kind: 'found'; readonly file: File }
  | { readonly kind: 'missing' }
  | { readonly kind: 'unavailable' }

function sidecarName(audioFileName: string): string {
  const extensionIndex = audioFileName.lastIndexOf('.')
  const baseName = extensionIndex > 0 ? audioFileName.slice(0, extensionIndex) : audioFileName
  return `${baseName}.lrc`
}

function recordingMarkerName(audioFileName: string): string {
  const extensionIndex = audioFileName.lastIndexOf('.')
  const baseName = extensionIndex > 0 ? audioFileName.slice(0, extensionIndex) : audioFileName
  return `${baseName}.rec`
}

function errorName(error: unknown): string | null {
  return error instanceof DOMException ? error.name : null
}

function isDirectoryHandle(value: unknown): value is FileSystemDirectoryHandle {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    value.kind === 'directory' &&
    'getFileHandle' in value &&
    typeof value.getFileHandle === 'function'
  )
}

export class BrowserAudioDirectory implements LyricsSidecarStorage, AudioDirectoryLister {
  private directoryHandle: FileSystemDirectoryHandle | null = null
  private directoryHandlePersisted = false

  constructor(private readonly lyricsFileReader: LyricsFileReader) {}

  isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.isSecureContext &&
      typeof window.showDirectoryPicker === 'function'
    )
  }

  async restore(): Promise<AudioDirectoryState> {
    if (!this.isSupported() || typeof indexedDB === 'undefined') {
      return this.isSupported() ? { kind: 'none' } : { kind: 'unsupported' }
    }

    let handle: FileSystemDirectoryHandle | null
    try {
      handle = await this.loadDirectoryHandle()
    } catch {
      return {
        kind: 'error',
        message: '无法恢复上次的音乐目录，请重新选择音乐文件夹。',
      }
    }

    if (handle === null) {
      return { kind: 'none' }
    }

    this.directoryHandle = handle
    this.directoryHandlePersisted = true
    try {
      if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        return { kind: 'permission-required', directoryName: handle.name }
      }
    } catch {
      return { kind: 'permission-required', directoryName: handle.name }
    }

    return this.createReadyState(handle, true)
  }

  async chooseDirectory(): Promise<AudioDirectoryActionResult> {
    if (!this.isSupported() || typeof window.showDirectoryPicker !== 'function') {
      return { kind: 'unsupported' }
    }

    let handle: FileSystemDirectoryHandle
    try {
      handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    } catch (error) {
      if (errorName(error) === 'AbortError') {
        return { kind: 'cancelled' }
      }
      return {
        kind: 'error',
        message: '无法打开音乐文件夹。请重新选择并允许浏览器访问该目录。',
      }
    }

    this.directoryHandle = handle
    let hasPermission: boolean
    try {
      hasPermission = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted'
    } catch {
      hasPermission = false
    }

    this.directoryHandlePersisted = await this.persistDirectoryHandle(handle)
    if (!hasPermission) {
      return { kind: 'permission-required', directoryName: handle.name }
    }

    return this.createReadyState(handle, this.directoryHandlePersisted)
  }

  async requestAccess(): Promise<AudioDirectoryState> {
    const handle = this.directoryHandle
    if (handle === null) {
      return { kind: 'none' }
    }

    try {
      if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        return { kind: 'permission-required', directoryName: handle.name }
      }
    } catch {
      return { kind: 'permission-required', directoryName: handle.name }
    }

    if (!this.directoryHandlePersisted) {
      this.directoryHandlePersisted = await this.persistDirectoryHandle(handle)
    }
    return this.createReadyState(handle, this.directoryHandlePersisted)
  }

  async pickAudioFile(): Promise<AudioDirectoryFileSelectionResult> {
    const directoryHandle = this.directoryHandle
    if (
      directoryHandle === null ||
      typeof window === 'undefined' ||
      typeof window.showOpenFilePicker !== 'function'
    ) {
      return { kind: 'unsupported' }
    }

    try {
      const [fileHandle] = await window.showOpenFilePicker({
        multiple: false,
        startIn: directoryHandle,
      })
      if (fileHandle === undefined) {
        return { kind: 'cancelled' }
      }

      const file = await fileHandle.getFile()
      const relativePath = await directoryHandle.resolve(fileHandle)
      return {
        kind: 'selected',
        file,
        source: relativePath?.length === 1 ? 'directory' : 'file-picker',
      }
    } catch (error) {
      if (errorName(error) === 'AbortError') {
        return { kind: 'cancelled' }
      }
      if (errorName(error) === 'NotAllowedError') {
        return { kind: 'permission-required', directoryName: directoryHandle.name }
      }
      return {
        kind: 'error',
        message: '无法读取所选歌曲，请检查文件或目录授权后重试。',
      }
    }
  }

  async listAudioFiles(): Promise<AudioDirectoryListing> {
    const directoryHandle = this.directoryHandle
    if (directoryHandle === null) {
      return { ok: false }
    }

    try {
      if ((await directoryHandle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        return { ok: false }
      }

      const files: File[] = []
      for await (const entry of directoryHandle.values()) {
        if (entry.kind !== 'file' || !isSupportedAudioFileName(entry.name)) {
          continue
        }
        try {
          files.push(await entry.getFile())
        } catch {
          // Skip a file that disappeared or cannot be read; the rest stay playable.
        }
      }
      return { ok: true, files: sortAudioFilesNaturally(files) }
    } catch {
      return { ok: false }
    }
  }

  async getAudioFile(fileName: string): Promise<AudioDirectoryFileLookupResult> {
    const directoryHandle = this.directoryHandle
    if (directoryHandle === null) {
      return { kind: 'unavailable' }
    }
    if (!isSupportedAudioFileName(fileName)) {
      return { kind: 'missing' }
    }

    try {
      if ((await directoryHandle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        return { kind: 'unavailable' }
      }
      const fileHandle = await directoryHandle.getFileHandle(fileName)
      const file = await fileHandle.getFile()
      return { kind: 'found', file }
    } catch (error) {
      return errorName(error) === 'NotFoundError' ? { kind: 'missing' } : { kind: 'unavailable' }
    }
  }

  async read(audioFileName: string): Promise<LyricsSidecarReadResult> {
    const handle = this.directoryHandle
    if (handle === null) {
      return { ok: false, reason: 'permission' }
    }

    try {
      if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        return { ok: false, reason: 'permission' }
      }

      const fileHandle = await handle.getFileHandle(sidecarName(audioFileName))
      const result = await this.lyricsFileReader.read(await fileHandle.getFile())
      return result.ok ? { ok: true, text: result.text } : { ok: false, reason: 'unreadable' }
    } catch (error) {
      return errorName(error) === 'NotFoundError'
        ? { ok: true, text: null }
        : { ok: false, reason: 'unreadable' }
    }
  }

  async write(audioFileName: string, rawText: string): Promise<LyricsSidecarWriteResult> {
    const handle = this.directoryHandle
    if (handle === null) {
      return { ok: false, reason: 'permission' }
    }

    let writable: FileSystemWritableFileStream | null = null
    try {
      if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        return { ok: false, reason: 'permission' }
      }

      const fileHandle = await handle.getFileHandle(sidecarName(audioFileName), {
        create: true,
      })
      writable = await fileHandle.createWritable()
      await writable.write(rawText)
      await writable.close()
      return { ok: true }
    } catch (error) {
      if (writable !== null) {
        try {
          await writable.abort()
        } catch {
          // The original write error is the useful result to report.
        }
      }
      return {
        ok: false,
        reason: errorName(error) === 'NotAllowedError' ? 'permission' : 'unwritable',
      }
    }
  }

  async writeRecordingMarker(
    audioFileName: string,
    outputPath: string,
  ): Promise<RecordingMarkerWriteResult> {
    const handle = this.directoryHandle
    if (handle === null) {
      return { ok: false, reason: 'permission' }
    }

    let writable: FileSystemWritableFileStream | null = null
    try {
      if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        return { ok: false, reason: 'permission' }
      }

      const fileHandle = await handle.getFileHandle(recordingMarkerName(audioFileName), {
        create: true,
      })
      writable = await fileHandle.createWritable()
      await writable.write(outputPath)
      await writable.close()
      return { ok: true }
    } catch (error) {
      if (writable !== null) {
        try {
          await writable.abort()
        } catch {
          // The original write error is the useful result to report.
        }
      }
      return {
        ok: false,
        reason: errorName(error) === 'NotAllowedError' ? 'permission' : 'unwritable',
      }
    }
  }

  private createReadyState(
    handle: FileSystemDirectoryHandle,
    persisted: boolean,
  ): AudioDirectoryState {
    return {
      kind: 'ready',
      directoryName: handle.name,
      persisted,
    }
  }

  private async persistDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<boolean> {
    if (typeof indexedDB === 'undefined') {
      return false
    }

    let database: IDBDatabase
    try {
      database = await this.openDatabase()
    } catch {
      return false
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(OBJECT_STORE_NAME, 'readwrite')
        transaction.objectStore(OBJECT_STORE_NAME).put(handle, DIRECTORY_HANDLE_KEY)
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
      })
      return true
    } catch {
      return false
    } finally {
      database.close()
    }
  }

  private async loadDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
    const database = await this.openDatabase()
    try {
      const value = await new Promise<unknown>((resolve, reject) => {
        const transaction = database.transaction(OBJECT_STORE_NAME, 'readonly')
        const request = transaction.objectStore(OBJECT_STORE_NAME).get(DIRECTORY_HANDLE_KEY)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
        transaction.onabort = () => reject(transaction.error)
      })
      return isDirectoryHandle(value) ? value : null
    } finally {
      database.close()
    }
  }

  private openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(OBJECT_STORE_NAME)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('The local file database is blocked.'))
    })
  }
}
