import { coverToBlob } from '../media/coverBlob'
import { drawPaperGrain } from '../motion/paperGrainCanvas'
import type { PosterMotionFrame } from '../motion/posterMotion'
import type { CoverArtwork } from '../session/ports'
import type { ResolvedTheme } from '../theme/posterTheme'
import { COVER_LAYOUT_DEFAULTS, type CoverLayout } from './coverLayout'

/** 固定的版式常量；可调项见 coverLayout.ts */
export const COVER_CARD = {
  width: 1440,
  height: 1080,
  titleMaxHeight: 160,
  titleMaxWidth: 1240,
  subtitleGap: 16,
} as const

export type CoverCardMode = 'desktop' | 'mobile'

export type CoverCardLayout = CoverLayout & {
  readonly mode?: CoverCardMode | undefined
}

const MOBILE_COVER_OVERRIDES: Partial<CoverLayout> = {
  artSize: 620,
  titleSize: 88,
  subtitleSize: 32,
  titleGap: 32,
  offsetY: -16,
}

const FONT_FAMILY = "'Cinzel', 'Noto Serif SC', serif"
const MIN_FONT_SIZE = 40
const TITLE_WEIGHT = 600
const LINE_HEIGHT = 1.2
const LETTER_SPACING_EM = 0.14
/** 舞台在 1080p 下的封面边长，用于按比例放大投影与圆角 */
const STAGE_ART_SIZE = 486
const GRAIN_WIDTH = 720
const GRAIN_HEIGHT = 540
/** 静态图收敛颗粒叠乘增益，避免浅色底被压暗 */
const GRAIN_BOOST = 1.0

export interface CoverCardInput {
  readonly title: string
  /** 歌名下方的小字（艺术家或专辑）；缺失时画一条短横线 */
  readonly subtitle?: string | undefined
  readonly cover: CoverArtwork
  readonly theme: ResolvedTheme
  /** 颗粒层关闭时传 0（若传入 motionFrame，优先使用其 paperGrain 参数） */
  readonly grainOpacity: number
  readonly layout?: CoverCardLayout | undefined
  /** 可选：接入播放器动效帧，定格窗影、呼吸投影、扫光与颗粒 tick */
  readonly motionFrame?: PosterMotionFrame | undefined
}

export interface TitleLayout {
  readonly fontSize: number
  readonly lines: readonly string[]
}

function resolveLayoutOptions(layout?: CoverCardLayout): CoverLayout {
  const base = layout ?? COVER_LAYOUT_DEFAULTS
  if (layout?.mode !== 'mobile') {
    return base
  }
  const rest = { ...layout }
  delete rest.mode
  return { ...base, ...MOBILE_COVER_OVERRIDES, ...rest }
}

/** 图文整组垂直居中后按 offsetY 微移，不超出画布。 */
export function coverCardTop(titleLines: number, fontSize: number, layout: CoverLayout): number {
  const { height, subtitleGap } = COVER_CARD
  const block =
    layout.artSize +
    layout.titleGap +
    titleLines * fontSize * LINE_HEIGHT +
    subtitleGap +
    layout.subtitleSize * LINE_HEIGHT
  return Math.round(Math.max(0, Math.min((height - block) / 2 + layout.offsetY, height - block)))
}

type Measure = (text: string, fontSize: number) => number

/** 西文按词、中日韩按字切分 */
function tokenize(title: string): string[] {
  return (
    title
      .trim()
      .match(
        /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|\s+|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+/g,
      ) ?? []
  )
}

function wrap(title: string, fontSize: number, measure: Measure, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const token of tokenize(title)) {
    const next = line + token
    if (line !== '' && measure(next.trimEnd(), fontSize) > maxWidth) {
      lines.push(line.trimEnd())
      line = token.trimStart()
    } else {
      line = next
    }
  }
  if (line.trim() !== '') {
    lines.push(line.trimEnd())
  }
  return lines
}

/** 从大到小找第一个放得下的字号；仍放不下则在最小字号截断加省略号。 */
export function layoutTitle(
  title: string,
  measure: Measure,
  maxSize: number = COVER_LAYOUT_DEFAULTS.titleSize,
  maxWidth: number = COVER_CARD.titleMaxWidth,
  maxHeight: number = COVER_CARD.titleMaxHeight,
): TitleLayout {
  const maxLines = (size: number): number => Math.min(2, Math.floor(maxHeight / (size * LINE_HEIGHT)))
  const fits = (lines: readonly string[], size: number): boolean =>
    lines.length <= maxLines(size) && lines.every((line) => measure(line, size) <= maxWidth)

  for (let size = maxSize; size >= MIN_FONT_SIZE; size -= 2) {
    const lines = wrap(title, size, measure, maxWidth)
    if (fits(lines, size)) {
      return { fontSize: size, lines }
    }
  }

  const lines = wrap(title, MIN_FONT_SIZE, measure, maxWidth).slice(0, 2)
  const clipped = lines.map((line, index) => {
    const isLast = index === lines.length - 1
    let text = line
    while (text !== '' && measure(isLast ? `${text}…` : text, MIN_FONT_SIZE) > maxWidth) {
      text = text.slice(0, -1)
    }
    return isLast ? `${text}…` : text
  })
  return { fontSize: MIN_FONT_SIZE, lines: clipped }
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (context === null) {
    throw new Error('无法创建画布')
  }
  return context
}

function drawBackground(context: CanvasRenderingContext2D, theme: ResolvedTheme): void {
  const { width, height } = COVER_CARD
  const centerX = width / 2
  const centerY = height * 0.44
  const background = context.createRadialGradient(
    centerX,
    centerY,
    0,
    centerX,
    centerY,
    Math.hypot(centerX, height - centerY),
  )
  background.addColorStop(0, theme.tokens['--bg-center'])
  background.addColorStop(1, theme.tokens['--bg-edge'])
  context.fillStyle = background
  context.fillRect(0, 0, width, height)
}

/** 对应播放器 .window-shadow-layer：重复窗格、模糊、径向遮罩与动效变换。 */
function drawWindowShadow(
  context: CanvasRenderingContext2D,
  theme: ResolvedTheme,
  frame: PosterMotionFrame['windowShadow'] | undefined,
): void {
  if (!frame || frame.opacity <= 0) {
    return
  }

  const { width, height } = COVER_CARD
  const density = context.canvas.width / width
  const tile = document.createElement('canvas')
  tile.width = 168
  tile.height = 168
  const tileContext = context2d(tile)
  tileContext.fillStyle = theme.tokens['--window-shadow-color']
  tileContext.fillRect(95, 0, 73, 168)

  // 播放器图层本身是 inset:-25%，先按 150% 舞台尺寸绘制，再裁回舞台。
  const layerWidth = Math.round(width * 1.5)
  const layerHeight = Math.round(height * 1.5)
  const layer = document.createElement('canvas')
  layer.width = Math.round(layerWidth * density)
  layer.height = Math.round(layerHeight * density)
  const layerContext = context2d(layer)
  layerContext.scale(density, density)
  const pattern = layerContext.createPattern(tile, 'repeat')
  if (pattern === null) {
    return
  }

  layerContext.save()
  layerContext.translate(layerWidth / 2, layerHeight / 2)
  layerContext.rotate((-26 * Math.PI) / 180)
  layerContext.translate(
    (frame.translateXPercent / 100) * layerWidth,
    (frame.translateYPercent / 100) * layerHeight,
  )
  layerContext.scale(frame.scale, frame.scale)
  layerContext.filter = `blur(${28 * density}px)`
  layerContext.fillStyle = pattern
  layerContext.fillRect(-layerWidth, -layerHeight, layerWidth * 2, layerHeight * 2)
  layerContext.restore()

  // CSS mask: ellipse 75% 70% at 48% 46%, 20% → 68% → 100% 渐隐。
  // 直接在窗影上做椭圆遮罩，避免再分配一个 150% 的透明画板。
  layerContext.save()
  layerContext.globalCompositeOperation = 'destination-in'
  layerContext.translate(layerWidth * 0.48, layerHeight * 0.46)
  layerContext.scale(layerWidth * 0.75, layerHeight * 0.70)
  const gradient = layerContext.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)')
  gradient.addColorStop(0.20, 'rgba(0, 0, 0, 1)')
  gradient.addColorStop(0.68, 'rgba(0, 0, 0, 0.35)')
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
  layerContext.fillStyle = gradient
  layerContext.fillRect(-1, -1, 2, 2)
  layerContext.restore()

  context.save()
  context.globalAlpha = frame.opacity
  context.drawImage(layer, -width * 0.25, -height * 0.25, layerWidth, layerHeight)
  context.restore()
  tile.width = tile.height = 0
  layer.width = layer.height = 0
}

/** 对应播放器 .vignette-overlay 的 ellipse at center 渐变。 */
function drawVignette(context: CanvasRenderingContext2D, theme: ResolvedTheme): void {
  const { width, height } = COVER_CARD
  context.save()
  context.translate(width / 2, height / 2)
  context.scale(width / 2, height / 2)
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
  gradient.addColorStop(0.44, 'rgba(0, 0, 0, 0)')
  gradient.addColorStop(1, theme.tokens['--vignette-edge'])
  context.fillStyle = gradient
  context.fillRect(-1, -1, 2, 2)
  context.restore()
}

interface ShadowLayer {
  readonly offsetX: number
  readonly offsetY: number
  readonly blur: number
  readonly color: string
}

/** 将播放器最终生成的 box-shadow 字符串拆成 Canvas 可绘制的阴影层。 */
function parseBoxShadow(value: string): ShadowLayer[] {
  const layers: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      layers.push(value.slice(start, index).trim())
      start = index + 1
    }
  }
  layers.push(value.slice(start).trim())

  return layers.flatMap((layer) => {
    const match = layer.match(
      /^(-?(?:\d+\.?\d*|\.\d+))(?:px)?\s+(-?(?:\d+\.?\d*|\.\d+))(?:px)?\s+((?:\d+\.?\d*|\.\d+))(?:px)?(?:\s+[-\d.]+px)?\s+(.+)$/,
    )
    if (!match || layer.includes('inset')) return []
    return [{
      offsetX: Number(match[1]),
      offsetY: Number(match[2]),
      blur: Number(match[3]),
      color: match[4].trim(),
    }]
  })
}

function drawArtwork(
  context: CanvasRenderingContext2D,
  image: ImageBitmap,
  theme: ResolvedTheme,
  artTop: number,
  artSize: number,
  breath: PosterMotionFrame['coverShadowBreath'] | undefined,
): void {
  const { width } = COVER_CARD
  const x = (width - artSize) / 2
  const scale = artSize / STAGE_ART_SIZE
  // Canvas 的阴影偏移与模糊半径使用设备像素，不随坐标变换缩放。
  const shadowScale = scale * context.canvas.width / width
  const radius = 3 * scale
  const isDark = theme.polarity === 'dark-gallery'
  const shadowRgb = theme.tokens['--shadow-rgb']

  const outline = (): void => {
    context.beginPath()
    context.roundRect(x, artTop, artSize, artSize, radius)
  }

  // 使用播放器动效帧最终生成的 box-shadow，而不是在导出端另算一套呼吸曲线。
  const playerShadow = breath?.boxShadow
  const parsedShadows = playerShadow ? parseBoxShadow(playerShadow) : []
  const shadows: readonly ShadowLayer[] = parsedShadows.length > 0
    ? parsedShadows
    : isDark
      ? [
          { offsetX: 0, offsetY: 28, blur: 64, color: `rgba(${shadowRgb}, 0.62)` },
          { offsetX: 0, offsetY: 6, blur: 18, color: `rgba(${shadowRgb}, 0.35)` },
        ]
      : [
          { offsetX: 0, offsetY: 26, blur: 56, color: `rgba(${shadowRgb}, 0.14)` },
          { offsetX: 0, offsetY: 6, blur: 16, color: `rgba(${shadowRgb}, 0.07)` },
        ]

  // CSS 阴影列表中第一层位于最上方，因此 Canvas 反向绘制，保持遮盖顺序。
  for (const shadow of [...shadows].reverse()) {
    context.save()
    context.shadowColor = shadow.color
    context.shadowBlur = shadow.blur * shadowScale
    context.shadowOffsetX = shadow.offsetX * shadowScale
    context.shadowOffsetY = shadow.offsetY * shadowScale
    context.fillStyle = theme.tokens['--bg-edge']
    outline()
    context.fill()
    context.restore()
  }

  // 与舞台的 object-fit: cover 一致，非正方形封面居中裁切。
  const side = Math.min(image.width, image.height)
  context.save()
  outline()
  context.clip()
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    x,
    artTop,
    artSize,
    artSize,
  )
  context.restore()

  // 对应 .cover-frame 的 1px 边框与 .cover-bevel 的上下内高光。
  context.save()
  context.strokeStyle = theme.tokens['--cover-border']
  context.lineWidth = scale
  outline()
  context.stroke()

  context.beginPath()
  context.roundRect(x + scale / 2, artTop + scale / 2, artSize - scale, artSize - scale, radius)
  context.clip()
  context.lineWidth = scale
  context.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  context.beginPath()
  context.moveTo(x, artTop + scale / 2)
  context.lineTo(x + artSize, artTop + scale / 2)
  context.stroke()
  context.strokeStyle = 'rgba(42, 40, 37, 0.08)'
  context.beginPath()
  context.moveTo(x, artTop + artSize - scale / 2)
  context.lineTo(x + artSize, artTop + artSize - scale / 2)
  context.stroke()
  context.restore()
}

function drawEmbossedSheen(
  context: CanvasRenderingContext2D,
  artTop: number,
  artSize: number,
  theme: ResolvedTheme,
  frame: PosterMotionFrame['embossedSheen'] | undefined,
): void {
  if (!frame || frame.opacity <= 0 || frame.translateXPercent === null) {
    return
  }
  const { width } = COVER_CARD
  const x = (width - artSize) / 2
  const scale = artSize / STAGE_ART_SIZE
  const isDark = theme.polarity === 'dark-gallery'

  // 对齐播放器 .cover-sheen：inset:-40%、112deg，以及明暗主题各自的色阶。
  const layerSize = artSize * 1.8
  const layerLeft = x - artSize * 0.4
  const layerTop = artTop - artSize * 0.4
  const translateX = (frame.translateXPercent / 100) * layerSize
  const centerX = layerLeft + layerSize / 2 + translateX
  const centerY = layerTop + layerSize / 2
  const angle = (112 * Math.PI) / 180
  const halfLength = (layerSize * Math.SQRT2) / 2
  const dx = Math.sin(angle) * halfLength
  const dy = -Math.cos(angle) * halfLength

  context.save()
  context.beginPath()
  context.roundRect(x, artTop, artSize, artSize, 3 * scale)
  context.clip()
  context.globalAlpha = frame.opacity
  const gradient = context.createLinearGradient(
    centerX - dx,
    centerY - dy,
    centerX + dx,
    centerY + dy,
  )
  if (isDark) {
    gradient.addColorStop(0, 'rgba(255, 250, 238, 0)')
    gradient.addColorStop(0.38, 'rgba(255, 250, 238, 0)')
    gradient.addColorStop(0.49, 'rgba(255, 250, 238, 0.16)')
    gradient.addColorStop(0.5, 'rgba(255, 250, 238, 0.24)')
    gradient.addColorStop(0.62, 'rgba(255, 250, 238, 0)')
    gradient.addColorStop(1, 'rgba(255, 250, 238, 0)')
  } else {
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0)')
    gradient.addColorStop(0.38, 'rgba(255, 255, 255, 0)')
    gradient.addColorStop(0.49, 'rgba(255, 255, 255, 0.28)')
    gradient.addColorStop(0.5, 'rgba(255, 253, 246, 0.42)')
    gradient.addColorStop(0.52, 'rgba(255, 255, 255, 0.16)')
    gradient.addColorStop(0.62, 'rgba(255, 255, 255, 0)')
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
  }
  context.fillStyle = gradient
  context.fillRect(layerLeft + translateX, layerTop, layerSize, layerSize)
  context.restore()
}

const titleFont = (size: number): string => `${TITLE_WEIGHT} ${size}px ${FONT_FAMILY}`

function measureTitle(context: CanvasRenderingContext2D): Measure {
  return (text, size) => {
    context.font = titleFont(size)
    context.letterSpacing = `${size * LETTER_SPACING_EM}px`
    return context.measureText(text).width
  }
}

function drawText(
  context: CanvasRenderingContext2D,
  { fontSize, lines }: TitleLayout,
  subtitle: string,
  theme: ResolvedTheme,
  top: number,
  subtitleSize: number,
  maxWidth: number,
): void {
  const { width, subtitleGap } = COVER_CARD
  const spacing = fontSize * LETTER_SPACING_EM
  context.save()
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = titleFont(fontSize)
  context.letterSpacing = `${spacing}px`
  context.fillStyle = theme.tokens['--ink-primary']
  lines.forEach((line, index) => {
    // 末字后的字距会让文字偏左，补回一半
    context.fillText(line, width / 2 + spacing / 2, top + fontSize * LINE_HEIGHT * (index + 0.5))
  })

  const middle =
    top + lines.length * fontSize * LINE_HEIGHT + subtitleGap + (subtitleSize * LINE_HEIGHT) / 2
  context.fillStyle = theme.tokens['--ink-secondary']
  if (subtitle === '') {
    const dashWidth = Math.max(56, Math.round(subtitleSize * 2.2))
    const dashHeight = Math.max(3, Math.round(subtitleSize * 0.12))
    context.fillRect(width / 2 - dashWidth / 2, middle - dashHeight / 2, dashWidth, dashHeight)
  } else {
    context.font = `600 ${subtitleSize}px ${FONT_FAMILY}`
    context.letterSpacing = `${subtitleSize * 0.2}px`
    context.fillText(subtitle, width / 2 + subtitleSize * 0.1, middle, maxWidth)
  }
  context.restore()
}

function drawGrain(
  context: CanvasRenderingContext2D,
  theme: ResolvedTheme,
  opacity: number,
  tick: number,
): void {
  if (opacity <= 0) {
    return
  }
  const grain = document.createElement('canvas')
  grain.width = GRAIN_WIDTH
  grain.height = GRAIN_HEIGHT
  drawPaperGrain(grain, tick)
  const isDark = theme.polarity === 'dark-gallery'
  const alpha = isDark
    ? Math.min(1, opacity * GRAIN_BOOST)
    : Math.min(0.12, opacity * GRAIN_BOOST)

  context.save()
  context.globalAlpha = alpha
  context.globalCompositeOperation = isDark ? 'overlay' : 'multiply'
  context.drawImage(grain, 0, 0, COVER_CARD.width, COVER_CARD.height)
  context.restore()
  grain.width = grain.height = 0
}

/** 让预览与导出在排字前等待同一组字形到位。 */
export function loadCoverFonts(input: CoverCardInput) {
  const { titleSize } = resolveLayoutOptions(input.layout)
  return document.fonts.load(titleFont(titleSize), input.title + (input.subtitle?.trim() ?? ''))
}

/** 同一张底稿使用 1440×1080 的坐标系，预览按实际需要的像素数绘制。 */
export function paintCoverCard(
  canvas: HTMLCanvasElement,
  image: ImageBitmap,
  input: CoverCardInput,
  targetWidth: number = COVER_CARD.width,
) {
  const { width, height } = COVER_CARD
  canvas.width = Math.max(4, Math.min(width, 4 * Math.ceil(targetWidth / 4)))
  canvas.height = canvas.width * height / width
  const context = context2d(canvas)
  context.scale(canvas.width / width, canvas.height / height)
  const subtitle = input.subtitle?.trim() ?? ''
  const options = resolveLayoutOptions(input.layout)
  const isMobile = input.layout?.mode === 'mobile'
  const titleMaxWidth = isMobile ? width - 120 : COVER_CARD.titleMaxWidth
  const titleMaxHeight = isMobile ? 210 : COVER_CARD.titleMaxHeight
  const title = layoutTitle(
    input.title,
    measureTitle(context),
    options.titleSize,
    titleMaxWidth,
    titleMaxHeight,
  )
  const artTop = coverCardTop(title.lines.length, title.fontSize, options)

  const motion = input.motionFrame
  const grainOpacity = motion?.paperGrain.opacity ?? input.grainOpacity
  const grainTick = motion?.paperGrain.tick ?? 0

  drawBackground(context, input.theme)
  drawWindowShadow(context, input.theme, motion?.windowShadow)
  drawVignette(context, input.theme)
  drawArtwork(context, image, input.theme, artTop, options.artSize, motion?.coverShadowBreath)
  drawEmbossedSheen(context, artTop, options.artSize, input.theme, motion?.embossedSheen)
  drawText(
    context,
    title,
    subtitle,
    input.theme,
    artTop + options.artSize + options.titleGap,
    options.subtitleSize,
    titleMaxWidth,
  )
  drawGrain(context, input.theme, grainOpacity, grainTick)
}

export async function renderCoverCard(input: CoverCardInput): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const image = await createImageBitmap(coverToBlob(input.cover))
  try {
    await loadCoverFonts(input)
    paintCoverCard(canvas, image, input)
  } finally {
    image.close()
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 0
      if (blob === null) reject(new Error('PNG 编码失败'))
      else resolve(blob)
    }, 'image/png')
  })
}