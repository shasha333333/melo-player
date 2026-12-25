// 独立数据库，避免改动音乐目录所用数据库的版本
const DATABASE_NAME = 'melo-player-cover-export'
const STORE = 'handles'
const KEY = 'cover-directory'

export type CoverSaveResult =
  | { readonly kind: 'folder'; readonly directoryName: string }
  | { readonly kind: 'download' }

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = run(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

/** 选择封面保存文件夹；取消返回 null。 */
export async function chooseCoverFolder(): Promise<string | null> {
  if (typeof window.showDirectoryPicker !== 'function') {
    throw new Error('当前浏览器不支持选择文件夹')
  }
  let handle: FileSystemDirectoryHandle
  try {
    handle = await window.showDirectoryPicker({ mode: 'readwrite' })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return null
    }
    throw error
  }
  await withStore('readwrite', (store) => store.put(handle, KEY))
  return handle.name
}

async function writeToFolder(fileName: string, blob: Blob): Promise<string | null> {
  try {
    const handle = await withStore<FileSystemDirectoryHandle | undefined>('readonly', (store) =>
      store.get(KEY),
    )
    if (
      handle === undefined ||
      (await handle.queryPermission({ mode: 'readwrite' })) !== 'granted'
    ) {
      return null
    }
    const file = await handle.getFileHandle(fileName, { create: true })
    const writable = await file.createWritable()
    await writable.write(blob)
    await writable.close()
    return handle.name
  } catch {
    return null
  }
}

function download(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 优先写入已授权文件夹，不可用时退回浏览器下载。 */
export async function saveCoverFile(fileName: string, blob: Blob): Promise<CoverSaveResult> {
  const directoryName = await writeToFolder(fileName, blob)
  if (directoryName !== null) {
    return { kind: 'folder', directoryName }
  }
  download(fileName, blob)
  return { kind: 'download' }
}
