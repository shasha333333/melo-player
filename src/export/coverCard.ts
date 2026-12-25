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

  // 暗角：CSS 的 `ellipse at center`（farthest-corner）
  // context.save()
  // context.translate(width / 2, height / 2)
  // context.scale(width / Math.SQRT2, height / Math.SQRT2)
  // const vignette = context.createRadialGradient(0, 0, 0, 0, 0, 1)
  // vignette.addColorStop(0.44, 'rgba(0, 0, 0, 0)')
  // vignette.addColorStop(1, theme.tokens['--vignette-edge'])
  // context.fillStyle = vignette
  // context.fillRect(-1, -1, 2, 2)
  // context.restore()
}

function drawWindowShadow(
  context: CanvasRenderingContext2D,
  theme: ResolvedTheme,
  frame: PosterMotionFrame['windowShadow'] | undefined,
): void {
  if (!frame || frame.opacity <= 0) {
    return
  }
  const { width, height } = COVER_CARD
  const cx = width * (0.5 + frame.translateXPercent / 100)
  const cy = height * (0.44 + frame.translateYPercent / 100)
  const radius = Math.max(width, height) * 0.56 * frame.scale
  const rgb = theme.tokens['--shadow-rgb']
  const isDark = theme.polarity === 'dark-gallery'
  const maxAlpha = isDark ? 0.24 : 0.12

  context.save()
  context.globalAlpha = Math.min(maxAlpha, frame.opacity * (isDark ? 0.75 : 0.45))
  const grad = context.createRadialGradient(cx, cy, radius * 0.06, cx, cy, radius)
  grad.addColorStop(0, `rgba(${rgb}, ${isDark ? 0.42 : 0.24})`)
  grad.addColorStop(0.55, `rgba(${rgb}, ${isDark ? 0.12 : 0.06})`)
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  context.fillStyle = grad
  context.fillRect(0, 0, width, height)
  context.restore()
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
  const rgb = theme.tokens['--shadow-rgb']
  const lift = breath?.lift ?? 0
  const isDark = theme.polarity === 'dark-gallery'

  const shadows: ReadonlyArray<readonly [number, number, number]> = breath
    ? [
        [
          20 + lift * 14,
          48 + lift * 30,
          isDark ? Math.min(0.75, 0.5 + lift * 0.14) : Math.min(0.2, 0.06 + lift * 0.045),
        ],
        [
          6 + lift * 4,
          16 + lift * 10,
          isDark ? 0.28 : Math.min(0.11, 0.03 + lift * 0.02),
        ],
      ]
    : isDark
      ? [
          [40, 120, 0.4],
          [28, 64, 0.62],
          [6, 18, 0.35],
        ]
      : [
          [40, 120, 0.12],
          [26, 56, 0.16],
          [6, 16, 0.07],
        ]

  const outline = (): void => {
    context.beginPath()
    context.roundRect(x, artTop, artSize, artSize, 3 * scale)
  }

  for (const [offsetY, blur, alpha] of shadows) {
    context.save()
    context.shadowColor = `rgba(${rgb}, ${alpha})`
    context.shadowBlur = blur * scale
    context.shadowOffsetY = offsetY * scale
    context.fillStyle = theme.tokens['--bg-edge']
    outline()
    context.fill()
    context.restore()
  }

  // 与舞台的 object-fit: cover 一致，非正方形封面居中裁切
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

  context.strokeStyle = theme.tokens['--cover-border']
  context.lineWidth = scale
  outline()
  context.stroke()
}

function drawEmbossedSheen(
  context: CanvasRenderingContext2D,
  artTop: number,
  artSize: number,
  frame: PosterMotionFrame['embossedSheen'] | undefined,
): void {
  if (!frame || frame.opacity <= 0 || frame.translateXPercent === null) {
    return
  }
  const { width } = COVER_CARD
  const x = (width - artSize) / 2
  const scale = artSize / STAGE_ART_SIZE
  const offset = (frame.translateXPercent / 100) * artSize

  context.save()
  context.beginPath()
  context.roundRect(x, artTop, artSize, artSize, 3 * scale)
  context.clip()
  context.globalAlpha = Math.min(0.45, frame.opacity * 0.25)
  const grad = context.createLinearGradient(
    x + offset - artSize * 0.45,
    artTop,
    x + offset + artSize * 0.45,
    artTop + artSize,
  )
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)')
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.9)')
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  context.fillStyle = grad
  context.fillRect(x, artTop, artSize, artSize)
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
}

export async function renderCoverCard(input: CoverCardInput): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = COVER_CARD.width
  canvas.height = COVER_CARD.height
  const context = context2d(canvas)
  const image = await createImageBitmap(coverToBlob(input.cover))
  try {
    const subtitle = input.subtitle?.trim() ?? ''
    const options = resolveLayoutOptions(input.layout)
    const isMobile = input.layout?.mode === 'mobile'
    const titleMaxWidth = isMobile ? COVER_CARD.width - 120 : COVER_CARD.titleMaxWidth
    const titleMaxHeight = isMobile ? 210 : COVER_CARD.titleMaxHeight

    // 画布不会等待网页字体，先按实际文字加载
    await document.fonts.load(titleFont(options.titleSize), `${input.title}${subtitle}`)
    const title = layoutTitle(
      input.title,
      measureTitle(context),
      options.titleSize,
      titleMaxWidth,
      titleMaxHeight,
    )
    const artTop = coverCardTop(title.lines.length, title.fontSize, options)

    const motion = input.motionFrame
    const grainOpacity = 0
    // const grainOpacity = motion ? motion.paperGrain.opacity : input.grainOpacity
    const grainTick = motion?.paperGrain.tick ?? 0

    drawBackground(context, input.theme)
    // drawWindowShadow(context, input.theme, motion?.windowShadow)
    drawArtwork(context, image, input.theme, artTop, options.artSize, motion?.coverShadowBreath)
    drawEmbossedSheen(context, artTop, options.artSize, motion?.embossedSheen)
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
  } finally {
    image.close()
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('PNG 编码失败'))
      } else {
        resolve(blob)
      }
    }, 'image/png')
  })
}