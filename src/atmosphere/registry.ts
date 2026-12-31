import type { Coating, LyricStyle, Scene, Sound, Visualizer } from '../config/modes'
import type { EffectModule, LyricModule, ModeModule, SoundModule } from './studio'

// Explicit imports keep the original poster free of mode code. Only the selected scene loads.
export const registry: Record<Scene, () => Promise<ModeModule>> = {
  // I · 古典绘画与印刷
  oil: () => import('./print/oil'),
  ink: () => import('./print/ink'),
  swiss: () => import('./print/swiss'),
  screen: () => import('./print/screen'),
  etching: () => import('./print/etching'),
  halftone: () => import('./print/halftone'),
  // II · 光学镜头与暗房
  tilt: () => import('./optics/tilt'),
  film: () => import('./optics/film'),
  aberration: () => import('./optics/aberration'),
  glass: () => import('./optics/glass'),
  safelight: () => import('./optics/safelight'),
  // III · 流体与自然介质
  smoke: () => import('./fields/smoke'),
  aurora: () => import('./fields/aurora'),
  ferro: () => import('./fields/ferro'),
  drop: () => import('./fields/drop'),
  haze: () => import('./fields/haze'),
  // IV · 几何与拓扑空间
  prism: () => import('./geometry/prism'),
  terrain: () => import('./geometry/terrain'),
  mobius: () => import('./geometry/mobius'),
  dust: () => import('./geometry/dust'),
  tunnel: () => import('./geometry/tunnel'),
  // V · 声学仪器与矢量
  knot: () => import('./instruments/knot'),
  crt: () => import('./instruments/crt'),
  vu: () => import('./instruments/vu'),
  vector: () => import('./instruments/vector'),
  // VI · 歌词与听感
  spring: () => import('./stage/spring'),
  orbit: () => import('./stage/orbit'),
  cinema: () => import('./stage/cinema'),
  bloom: () => import('./stage/bloom'),
  vinyl: () => import('./stage/vinyl'),
  tape: () => import('./stage/tape'),
  room: () => import('./stage/room'),
  midnight: () => import('./stage/midnight'),
}

export const lyricRegistry: Record<Exclude<LyricStyle, 'original'>, () => Promise<LyricModule>> = {
  spring: () => import('./stage/springLyrics'),
  orbit: () => import('./stage/orbitLyrics'),
  cinema: () => import('./stage/cinemaLyrics'),
  bloom: () => import('./stage/bloomLyrics'),
}

export const soundRegistry: Record<Exclude<Sound, 'original'>, () => Promise<SoundModule>> = {
  vinyl: () => import('./stage/vinylSound'),
  tape: () => import('./stage/tapeSound'),
  room: () => import('./stage/roomSound'),
  midnight: () => import('./stage/midnightSound'),
}

export const coatingRegistry: Record<Exclude<Coating, 'original'>, () => Promise<EffectModule>> = {
  glass: () => import('./optics/glass'),
  haze: () => import('./fields/haze'),
}

export const visualizerRegistry: Record<Exclude<Visualizer, 'original'>, () => Promise<EffectModule>> = {
  vu: () => import('./instruments/vu'),
  wave: () => import('./instruments/wave'),
}
