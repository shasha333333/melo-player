import type { AlignmentStorage, TimingCache } from '../../lyrics/alignment/contracts'

const store = 'songs'
let opening: Promise<IDBDatabase> | undefined
function open() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('melo.alignment.v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store).createIndex('used', 'used')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function transaction<T>(op: (s: IDBObjectStore, set: (v: T) => void) => void) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    let value: T
    tx.oncomplete = () => resolve(value)
    tx.onabort = () => reject(tx.error)
    op(tx.objectStore(store), next => { value = next })
  })
}

export const storage: AlignmentStorage = {
  read(key) {
    return transaction<TimingCache | undefined>((s, set) => {
      const request = s.get(key)
      request.onsuccess = () => {
        const record = request.result
        if (!record) return
        set(record.value)
        s.put({ ...record, used: Date.now() }, key)
      }
    })
  },
  async write(key, value) {
    const write = () => transaction<void>(s => { s.put({ value, used: Date.now() }, key) })
    try { await write() } catch (error) {
      if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error
      await transaction<void>(s => {
        const first = s.index('used').openCursor()
        first.onsuccess = () => { first.result?.delete() }
      })
      await write()
    }
  },
  clear(audioId) {
    return transaction<void>(s => { s.delete(IDBKeyRange.bound(audioId + ':', audioId + ':\uffff')) })
  },
}
