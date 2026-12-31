import { backgroundName, COATINGS, LYRIC_STYLES, MODES, SOUNDS, VISUALIZERS } from './modes'
import { ARRANGEMENTS, COLOR_SETS } from './mixOptions'
import { defaultBindings, bindingActions, bindingNames, installBindings, type Bindings } from './shortcuts'
import type { Preferences } from '../atmosphere/preferences'

export const groups = {
  background: '背景特效', coating: '封面效果', visualizer: '可视化',
  lyrics: '歌词样式', sound: '听感', colors: '画面配色', arrangement: '舞台布局',
}
export type Group = keyof typeof groups
export const groupKeys = Object.keys(groups) as Group[]
export interface Item {
  id: string
  name: string
  enabled: boolean
  random: boolean
  power?: number
}
export const coverOrders = {
  albumFirst: '专辑 → 歌名', titleFirst: '歌名 → 专辑',
  album: '仅专辑', title: '仅歌名', off: '关闭自动搜索',
}
export interface CoverSearchConfig {
  order: keyof typeof coverOrders
  includeArtist: boolean
  /** Maximum distinct previews in manual search. */
  limit: number
}
export const lyricSources = {
  sidecar: '同目录 LRC', embedded: '内嵌歌词', saved: '已保存直链', online: '在线搜索',
}
export type LyricSource = keyof typeof lyricSources
export const onlineOrders = {
  enhancedFirst: '增强优先', standardFirst: '普通优先', enhanced: '仅增强', standard: '仅普通',
}
export interface LyricsSearchConfig {
  display: 'simplified' | 'original' | 'traditional'
  auto: boolean
  sources: LyricSource[]
  order: keyof typeof onlineOrders
  includeArtist: boolean
  matchAlbum: boolean
  tolerance: number
  limit: number
  preferSimplified: boolean
  remember: boolean
  rememberOffset: boolean
  stripVersion: boolean
}
export interface Config {
  lyricsSearch: LyricsSearchConfig
  coverSearch: CoverSearchConfig
  version: 1
  bindings: Bindings
  options: Record<Group, Item[]>
}

function item(id: string, name: string): Item {
  return { id, name, enabled: true, random: true }
}
function list(choices: Record<string, string>) {
  return Object.entries(choices).map(([id, name]) => item(id, name))
}
export const defaults: Config = {
  version: 1, bindings: defaultBindings,
  lyricsSearch: {
    display: 'simplified', preferSimplified: true, auto: true, order: 'enhancedFirst',
    sources: ['sidecar', 'embedded', 'saved', 'online'], includeArtist: true, matchAlbum: true,
    tolerance: 3, limit: 5, remember: true, rememberOffset: true, stripVersion: true,
  },
  coverSearch: { order: 'albumFirst', includeArtist: true, limit: 5 },
  options: {
    background: MODES.map(({ id }) => item(id, backgroundName(id))),
    coating: list(COATINGS), visualizer: list(VISUALIZERS), lyrics: list(LYRIC_STYLES),
    sound: list(SOUNDS), colors: list(COLOR_SETS), arrangement: list(ARRANGEMENTS),
  },
}
export function validate(config: Config) {
  if (config?.version !== 1 || !config.bindings || !config.options) throw Error('无法识别配置版本')
  if (config.coverSearch === undefined) config = { ...config, coverSearch: defaults.coverSearch }
  const lyrics = { ...defaults.lyricsSearch, ...config.lyricsSearch }
  const sources = lyrics.sources
  if (!['simplified', 'original', 'traditional'].includes(lyrics.display) ||
      typeof lyrics.order !== 'string' || !Object.hasOwn(onlineOrders, lyrics.order) ||
      !Array.isArray(sources) || sources.length !== Object.keys(lyricSources).length ||
      new Set(sources).size !== sources.length || !sources.every(key => Object.hasOwn(lyricSources, key)) ||
      !Number.isInteger(lyrics.tolerance) || lyrics.tolerance < 1 || lyrics.tolerance > 30 ||
      !Number.isInteger(lyrics.limit) || lyrics.limit < 1 || lyrics.limit > 20 ||
      [lyrics.auto, lyrics.includeArtist, lyrics.matchAlbum, lyrics.remember, lyrics.rememberOffset,
        lyrics.stripVersion, lyrics.preferSimplified].some(value => typeof value !== 'boolean'))
    throw Error('请检查歌词搜索配置')
  config = { ...config, lyricsSearch: lyrics }
  const search = config.coverSearch
  if (!search || typeof search.order !== 'string' || !Object.hasOwn(coverOrders, search.order) ||
      typeof search.includeArtist !== 'boolean' || !Number.isInteger(search.limit) ||
      search.limit < 1 || search.limit > 10) throw Error('请检查封面搜索配置')
  const bindings = { ...defaultBindings, ...config.bindings }
  if (!Object.hasOwn(config.bindings, 'shuffle')) {
    const old = bindings.randomBackground
    if (old?.enabled && Array.isArray(old.keys) && old.keys.includes('N')) {
      const keys = old.keys.filter(key => key !== 'N')
      bindings.randomBackground = { keys, enabled: keys.length > 0 }
    } else {
      bindings.shuffle = { keys: [], enabled: false }
    }
  }
  config = { ...config, bindings }
  const used = new Map<string, string>()
  for (const action of bindingActions) {
    const binding = config.bindings[action]
    if (!binding || typeof binding.enabled !== 'boolean' || !Array.isArray(binding.keys) ||
        binding.keys.length > 5 || (binding.enabled && !binding.keys.length)) throw Error('请检查快捷键设置')
    for (const key of binding.keys) {
      if (typeof key !== 'string' || !/^(Shift\+)?([A-Z0-9/]|Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Escape)$/.test(key))
        throw Error('不支持该按键，请使用字母、数字、方向键、空格、Esc 或 /')
      if (!binding.enabled) continue
      if (used.has(key)) throw Error(key + ' 已绑定「' + used.get(key) + '」')
      used.set(key, bindingNames[action])
    }
  }
  for (const group of groupKeys) {
    const rows = config.options[group]
    if (!Array.isArray(rows) || rows.length > 150 || !rows.some(row => row.enabled))
      throw Error(groups[group] + ' 至少需要一个启用项，最多 150 项')
    const names = new Set<string>()
    for (const row of rows) {
      if (!defaults.options[group].some(base => base.id === row.id) ||
          typeof row.name !== 'string' || !row.name.trim() || row.name.length > 40 ||
          typeof row.enabled !== 'boolean' || typeof row.random !== 'boolean' ||
          (row.power !== undefined && (group === 'colors' || group === 'arrangement' || group === 'lyrics' ||
            row.id === 'original' || !Number.isInteger(row.power) || row.power < 1 || row.power > 100)))
        throw Error('请检查' + groups[group] + '的名称和参数')
      if (names.has(row.name.trim())) throw Error(groups[group] + '名称重复')
      names.add(row.name.trim())
    }
  }
  // Older saved option lists predate these layouts. Keep custom rows and their order.
  const layouts = config.options.arrangement
  const additions = defaults.options.arrangement.filter(row =>
    !['original', 'split', 'immersive'].includes(row.id) && !layouts.some(saved => saved.id === row.id))
  if (!additions.length) return config
  const arrangement = [...layouts]
  const taken = new Set(layouts.map(row => row.name.trim()))
  for (const row of additions) {
    if (arrangement.length >= 150) break
    let name = row.name
    for (let n = 2; taken.has(name); n++) name = row.name + ' ' + n
    taken.add(name)
    arrangement.push({ ...row, name })
  }
  return { ...config, options: { ...config.options, arrangement } }
}

const storageKey = 'melo.config.v1'
function load(): Config {
  try { return validate(JSON.parse(localStorage.getItem(storageKey) ?? 'null')) }
  catch { return defaults }
}
export let config = load()
installBindings(config.bindings)

export function saveConfig(next: Config) {
  next = validate(next)
  localStorage.setItem(storageKey, JSON.stringify(next))
  config = next
  installBindings(next.bindings)
}

export function available(group: Group, random = false) {
  return config.options[group].filter(row => row.enabled && (!random || row.random))
}

// The persisted effect ID stays compatible with existing mixes. Variants can override its intensity.
export function applyItem(current: Preferences, group: Group, row: Item, preview = false): Preferences {
  const next = { ...current, [group]: row.id }
  if (group === 'lyrics') {
    next.detail = null
    delete next.lyricLevels
  }
  if (group !== 'colors' && group !== 'arrangement') {
    const power = row.power ?? (preview ? current.strength[group] || 72 : undefined)
    if (power !== undefined) next.strength = { ...current.strength, [group]: power }
    if (group === 'visualizer' && row.id === 'wave' && (row.power || preview))
      next.wave = { ...current.wave, opacity: row.power ?? (current.wave.opacity || 60) }
  }
  return next
}

// Validate the live mix separately from the editor preview and stored presets.
export function reconcileMix(current: Preferences): Preferences {
  let next = current
  for (const group of groupKeys) {
    if (group === 'lyrics' && current.detail) continue
    const rows = config.options[group]
    if (rows.some(row => row.enabled && row.id === current[group])) continue
    const fallback = rows.find(row => row.enabled && row.id === 'original')
      ?? rows.find(row => row.enabled)
    if (fallback) next = applyItem(next, group, fallback)
  }
  return next
}
