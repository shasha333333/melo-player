import type { AppearanceStorage, AppearanceStorageSnapshot } from '../session/ports'

export const APPEARANCE_STORAGE_KEY = 'melo-player.appearance.v1'

export class BrowserAppearanceStorage implements AppearanceStorage {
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

  load() {
    const storage = this.getStorage()
    if (storage === null) {
      return { ok: false as const, reason: 'unreadable' as const }
    }
    try {
      const raw = storage.getItem(APPEARANCE_STORAGE_KEY)
      if (raw === null) {
        return { ok: true as const, snapshot: null }
      }
      return { ok: true as const, snapshot: JSON.parse(raw) as unknown }
    } catch {
      return { ok: false as const, reason: 'unreadable' as const }
    }
  }

  save(snapshot: AppearanceStorageSnapshot) {
    const storage = this.getStorage()
    if (storage === null) {
      return { ok: false as const, reason: 'unwritable' as const }
    }
    try {
      storage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(snapshot))
      return { ok: true as const }
    } catch {
      return { ok: false as const, reason: 'unwritable' as const }
    }
  }
}
