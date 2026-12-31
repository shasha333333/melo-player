function key(file: File, field: string) {
  return 'melo.lrc.' + field + '.' + JSON.stringify([file.name, file.size, file.lastModified])
}

export function readLyricMemory(file: File) {
  try {
    const url = localStorage.getItem(key(file, 'url'))
    const pinned = !!url && localStorage.getItem(key(file, 'chosen')) === url
    const amount = Number(localStorage.getItem(key(file, 'offset')))
    return {
      url: url && /^https?:\/\//i.test(url) ? url : null, pinned,
      offsetMs: Number.isFinite(amount) ? Math.max(-10000, Math.min(10000, Math.round(amount))) : 0,
    }
  } catch { return { url: null, pinned: false, offsetMs: 0 } }
}

export function rememberLyricLink(file: File, url: string | null, pinned: boolean) {
  if (url) localStorage.setItem(key(file, 'url'), url)
  else localStorage.removeItem(key(file, 'url'))
  if (url && pinned) localStorage.setItem(key(file, 'chosen'), url)
  else localStorage.removeItem(key(file, 'chosen'))
}

export function rememberLyricOffset(file: File, offsetMs: number) {
  if (offsetMs) localStorage.setItem(key(file, 'offset'), String(offsetMs))
  else localStorage.removeItem(key(file, 'offset'))
}
