export const LAST_PLAYED_STORAGE_KEY = 'melo-player.last-played.v1'

export interface LastPlayedRecord {
  readonly fileName: string
}

export function parseLastPlayedRecord(raw: string | null): LastPlayedRecord | null {
  if (raw === null) {
    return null
  }
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return null
    }
    const record = value as { readonly schemaVersion?: unknown; readonly fileName?: unknown }
    if (
      record.schemaVersion !== 1 ||
      typeof record.fileName !== 'string' ||
      record.fileName.length === 0
    ) {
      return null
    }
    return { fileName: record.fileName }
  } catch {
    return null
  }
}

export class BrowserLastPlayedStorage {
  constructor(private readonly storage: Storage | null = null) {}

  private getStorage(): Storage | null {
    if (this.storage !== null) {
      return this.storage
    }
    try {
      return window.localStorage
    } catch {
      return null
    }
  }

  load(): LastPlayedRecord | null {
    const storage = this.getStorage()
    if (storage === null) {
      return null
    }
    try {
      return parseLastPlayedRecord(storage.getItem(LAST_PLAYED_STORAGE_KEY))
    } catch {
      return null
    }
  }

  save(fileName: string): void {
    const storage = this.getStorage()
    if (storage === null) {
      return
    }
    try {
      storage.setItem(
        LAST_PLAYED_STORAGE_KEY,
        JSON.stringify({ schemaVersion: 1, fileName }),
      )
    } catch {
      // Persistence is best-effort; playback must still work when storage is unavailable.
    }
  }

  clear(): void {
    const storage = this.getStorage()
    if (storage === null) {
      return
    }
    try {
      storage.removeItem(LAST_PLAYED_STORAGE_KEY)
    } catch {
      // Persistence is best-effort; playback must still work when storage is unavailable.
    }
  }
}
