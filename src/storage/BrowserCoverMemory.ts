import type { TrackInfo } from '../session/trackInfo'
import type { CoverMemory, CoverArtwork } from '../session/ports'

const DATABASE = 'melo-player.cover-memory'
const STORE = 'track-covers'
const VERSION = 2

function trackKey(file: File) {
  // The identity belongs to the original audio file, never to the editable display title.
  return JSON.stringify([file.name, file.size, file.lastModified])
}

async function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION)
    let abandoned = false
    const timer = window.setTimeout(() => {
      abandoned = true
      reject(new Error('封面存储暂不可用'))
    }, 1800)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE)
        return
      }
      // Migrate v1 atomically, one record at a time, discarding the image bytes.
      const cursor = request.transaction!.objectStore(STORE).openCursor()
      cursor.onsuccess = () => {
        const row = cursor.result
        if (!row) return
        const url = row.value?.url
        if (valid(url)) row.update(url)
        else row.delete()
        row.continue()
      }
    }
    request.onblocked = request.onerror = () => {
      window.clearTimeout(timer)
      abandoned = true
      reject(new Error('无法打开本机封面存储'))
    }
    request.onsuccess = () => {
      window.clearTimeout(timer)
      if (abandoned) {
        request.result.close()
        return
      }
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
  })
}

async function transaction<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const action = request(tx.objectStore(STORE))
      // A blocked browser storage backend must not keep the audio selection pending.
      const timer = window.setTimeout(() => {
        try { tx.abort() } catch { /* already completed */ }
        reject(new Error('封面存储响应超时'))
      }, mode === 'readonly' ? 2000 : 6500)
      tx.oncomplete = () => {
        window.clearTimeout(timer)
        resolve(action.result)
      }
      tx.onabort = tx.onerror = () => {
        window.clearTimeout(timer)
        reject(tx.error ?? new Error('封面存储失败'))
      }
    })
  } finally {
    db.close()
  }
}

function valid(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value)
}

export class BrowserCoverMemory implements CoverMemory {
  private readonly pending = new Map<string, Promise<void>>()

  async load(file: File) {
    const key = trackKey(file)
    try {
      // A second paste can enqueue another write while this track is being reopened.
      while (this.pending.has(key)) await this.pending.get(key)?.catch(() => {})
      const value: unknown = await transaction('readonly', (store) => store.get(key))
      if (valid(value)) return value
      if (value && typeof value === 'object' && 'data' in value &&
          value.data instanceof Uint8Array && value.data.length &&
          (!('mimeType' in value) || typeof value.mimeType === 'string')) return value as CoverArtwork
      return null
    } catch {
      return null
    }
  }

  async write(file: File, value: string | CoverArtwork | null) {
    const key = trackKey(file)
    const previous = this.pending.get(key) ?? Promise.resolve()
    const operation = previous.catch(() => {}).then(async () => {
      if (value) await transaction('readwrite', (store) => store.put(value, key))
      else await transaction('readwrite', (store) => store.delete(key))
    })
    this.pending.set(key, operation)
    try {
      await operation
    } finally {
      if (this.pending.get(key) === operation) this.pending.delete(key)
    }
  }
}

export const trackMemory = {
  load(file: File): TrackInfo | null {
    try {
      const info = JSON.parse(localStorage.getItem('melo.track.' + trackKey(file)) ?? 'null')
      if (typeof info?.title !== 'string' || !info.title.trim()) return null
      if (['artist', 'album', 'year', 'subtitle', 'serial'].some(
        key => key in info && typeof info[key] !== 'string',
      )) return null
      return info
    } catch { return null }
  },
  save(file: File, info: TrackInfo) {
    localStorage.setItem('melo.track.' + trackKey(file), JSON.stringify(info))
  },
}
