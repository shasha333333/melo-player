import type { CoverAnalysis, Polarity, RgbColor } from '../theme/posterTheme'

export const TAU = Math.PI * 2
export const WIDTH = 1600
export const HEIGHT = 900

export type Brush = CanvasRenderingContext2D

function mix(a: RgbColor, b: RgbColor, weight: number): RgbColor {
  return {
    r: a.r + (b.r - a.r) * weight,
    g: a.g + (b.g - a.g) * weight,
    b: a.b + (b.b - a.b) * weight,
  }
}

function channel(x: number) {
  return Math.min(255, Math.max(0, Math.round(x))).toString(16).padStart(2, '0')
}

function hex({ r, g, b }: RgbColor) {
  return '#' + channel(r) + channel(g) + channel(b)
}

export function tint(color: string, opacity: number) {
  return color + channel(opacity * 255)
}

const ivory = { r: 246, g: 240, b: 223 }
const charcoal = { r: 14, g: 16, b: 21 }
const slate = { r: 75, g: 111, b: 126 }
const clay = { r: 177, g: 114, b: 81 }

// Keep value within the middle of the print range even for black/white or fluorescent art.
function pigment(rgb: RgbColor, dark: boolean) {
  const level = rgb.r * 0.27 + rgb.g * 0.62 + rgb.b * 0.11
  const target = (dark ? 149 : 91) + (level - 128) * 0.18
  const c = (value: number) => target + (value - level) * 0.78
  return { r: c(rgb.r), g: c(rgb.g), b: c(rgb.b) }
}

/** Keep the same jacket and its paper grain together. Untagged files get a stable
 * arrangement of their own, even if there is no readable artwork. */
function layoutSeed(source: RgbColor, fileName: string) {
  let seed = 1 + (source.r << 16) + (source.g << 8) + (source.b | 0)
  for (let i = 0; i < fileName.length; i++) {
    seed = Math.imul(seed ^ fileName.charCodeAt(i), 16777619) >>> 0
  }
  return seed
}

export function paletteFor(cover: CoverAnalysis | null | undefined, polarity: Polarity, fileName = '') {
  const dark = polarity === 'dark-gallery'
  const primary = cover?.averageRgb ?? slate
  const shadow = cover?.shadowRgb ?? primary
  const neutral = Math.max(primary.r, primary.g, primary.b) - Math.min(primary.r, primary.g, primary.b) < 7
  const source = neutral ? mix(primary, slate, 0.19) : primary
  const secondary = cover?.secondaryRgb ?? (cover ? mix(source, mix(shadow, clay, 0.55), 0.67) : clay)
  const main = pigment(source, dark)
  const accent = pigment(secondary, dark)
  const depth = mix(charcoal, mix(shadow, source, 0.24), 0.19)
  const highlight = cover?.highlightRgb ?? ivory
  const paper = mix(mix(ivory, highlight, 0.16), secondary, 0.065)
  const ink = dark ? mix(paper, main, 0.21) : mix(depth, main, 0.24)
  return {
    dark,
    main: hex(main),
    accent: hex(accent),
    shade: hex(depth),
    light: hex(mix(mix(ivory, highlight, 0.29), main, 0.08)),
    ink: hex(ink),
    ground: hex(dark ? depth : paper),
    seed: layoutSeed(source, cover ? '' : fileName),
  }
}

export type Palette = ReturnType<typeof paletteFor>

export function clamp(value: number, low = 0, high = 1) {
  return Math.min(high, Math.max(low, value))
}

export function blend(from: string, to: string, fraction: number) {
  const a = parseInt(from.slice(1, 7), 16)
  const b = parseInt(to.slice(1, 7), 16)
  const t = clamp(fraction)
  let color = '#'
  for (const shift of [16, 8, 0]) {
    color += channel(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t)
  }
  return color
}

export function smooth(lo: number, hi: number, x: number) {
  const t = clamp((x - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}

export function fract(x: number) {
  return x - Math.floor(x)
}

// One deterministic grain/mark layout per cover, so pausing and scrubbing never cause sparkle.
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/** Cache a dry layer once, then animate the plate instead of rebuilding tiny marks per frame. */
export function plate(draw: (ctx: Brush) => void, width = WIDTH, height = HEIGHT) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  return canvas
}

export function wash(
  ctx: Brush, x: number, y: number, rx: number, ry: number,
  color: string, opacity: number, rotation = 0,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.scale(rx, ry)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, tint(color, opacity))
  gradient.addColorStop(0.38, tint(color, opacity * 0.69))
  gradient.addColorStop(0.76, tint(color, opacity * 0.16))
  gradient.addColorStop(1, tint(color, 0))
  ctx.fillStyle = gradient
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

export function rule(ctx: Brush, x: number, y: number, u: number, v: number) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.stroke()
}

export function ellipse(ctx: Brush, x: number, y: number, rx: number, ry = rx, tilt = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, tilt, 0, TAU)
}

export function grainTile(seed: number) {
  const rnd = random(seed)
  return plate((ctx) => {
    const pixels = ctx.createImageData(256, 256)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const v = rnd() < 0.5 ? 0 : 255
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v
      pixels.data[i + 3] = Math.round(2 + rnd() * 12)
    }
    ctx.putImageData(pixels, 0, 0)
  }, 256, 256)
}
