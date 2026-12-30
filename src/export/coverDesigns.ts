import { graphemes } from '../atmosphere/verseTiming'
import { formatTimecode } from '../views/formatTimecode'
import type { CoverCardInput } from './coverCard'
import { scaledSize, type CoverLayout } from './coverLayout'
import { family, layoutTitle, SANS, splitTitle } from './coverText'

type Context = CanvasRenderingContext2D

/** Focus is a percentage of the spare pixels, so the crop never reveals empty edges. */
export function cropBox(width: number, height: number, ratio: number, layout: CoverLayout) {
  const w = Math.min(width, height * ratio)
  const h = Math.min(height, width / ratio)
  return { x: (width - w) * layout.focusX / 100, y: (height - h) * layout.focusY / 100, w, h }
}

function record(ctx: Context, accent: string) {
  ctx.save()
  ctx.translate(938, 453)
  function circle(radius: number, fill: string | CanvasGradient) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.shadowBlur = 32 * ctx.canvas.width / 1440
  ctx.shadowOffsetY = ctx.shadowBlur * 0.65
  ctx.shadowColor = '#0a182450'
  circle(390, '#111c24')
  ctx.shadowColor = 'transparent'
  for (let radius = 152; radius < 385; radius += 3.1) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.strokeStyle = radius % 62 < 3 ? '#090e13' : '#ffffff22'
    ctx.lineWidth = radius % 62 < 3 ? 4 : 1
    ctx.stroke()
  }
  const glint = ctx.createConicGradient(0, 0, 0)
  for (const at of [0, 0.12, 0.24, 0.33, 0.5, 0.62, 0.74, 0.83, 1]) {
    glint.addColorStop(at, at === 0.24 || at === 0.74 ? '#cce6ff48' : '#ffffff00')
  }
  circle(389, glint)
  circle(147, accent)
  circle(54, '#fff3d6')
  circle(11, '#102b39')
  ctx.restore()
}

function waves(ctx: Context, ink: string, accent: string) {
  ctx.save()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(1130, 405, 162, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = ink
  for (let j = 0; j < 64; j++) {
    ctx.beginPath()
    for (let x = 0; x <= 1443; x += 3) {
      const y = 687 + j * 9 + Math.sin(x / 171 + j * 0.068) * 89 +
        Math.cos(x / 99 + j * 0.023) * 45 - 130 * Math.exp(-Math.pow((x - 1115) / 327, 2))
      ctx.lineTo(x, y)
    }
    ctx.globalAlpha = j % 9 === 0 ? 0.96 : 0.6
    ctx.lineWidth = j % 9 === 0 ? 3 : 1.6
    ctx.stroke()
  }
  ctx.restore()
}

export function drawDesign(ctx: Context, image: ImageBitmap | null, card: CoverCardInput, layout: CoverLayout) {
  const { title, frame, theme } = card
  const sub = card.subtitle?.trim() ?? ''
  const dark = theme.polarity === 'dark-gallery'
  const ink = theme.tokens['--ink-primary']
  const ground = theme.tokens['--bg-center']
  const accent = dark ? '#ff976b' : '#ce542e'
  const face = family(layout)
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.fillStyle = ink
  ctx.imageSmoothingQuality = 'high'

  function picture(x: number, y: number, w: number, h: number) {
    if (!image) throw new Error('缺少专辑图')
    const crop = cropBox(image.width, image.height, w / h, layout)
    ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, x, y, w, h)
  }

  function font(size: number, fontFace = face, tracking = 0.065) {
    ctx.font = '600 ' + size + 'px ' + fontFace
    ctx.letterSpacing = size * tracking + 'px'
  }
  // Single-line areas have a strict width budget, including mixed scripts and unbroken filenames.
  function label(text: string, x: number, y: number, size: number, width: number,
    align: CanvasTextAlign = 'left', fontFace = face, key?: 'titleSize' | 'subtitleSize', max = Infinity) {
    if (!text) return
    ctx.textAlign = align
    font(size, fontFace)
    const limit = Math.min(max, size * width / Math.max(1, ctx.measureText(text).width))
    const fit = key ? scaledSize(layout, key, size, Math.max(36, limit)) : Math.max(28, Math.min(size, limit))
    font(fit, fontFace)
    if (ctx.measureText(text).width > width + 1) {
      const glyphs = graphemes(text).slice(0, 130)
      while (glyphs.length && ctx.measureText(glyphs.join('') + '…').width > width) glyphs.pop()
      text = glyphs.join('') + '…'
    }
    ctx.fillText(text, x, y, width)
  }

  function rule(x: number, y: number, width: number, color = ink, height = 2) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, width, height)
    ctx.fillStyle = ink
  }

  switch (layout.design) {
    case 'poster':
    case 'type': {
      const poster = layout.design === 'poster'
      if (poster) {
        picture(0, 0, 1440, 1080)
        const wash = ctx.createLinearGradient(0, 0, 0, 660)
        const rgb = dark ? '14,22,30' : '255,249,232'
        wash.addColorStop(0, 'rgba(' + rgb + ',0.86)')
        wash.addColorStop(0.64, 'rgba(' + rgb + ',0.68)')
        wash.addColorStop(1, 'rgba(' + rgb + ',0)')
        ctx.fillStyle = wash
        ctx.fillRect(0, 0, 1440, 660)
        ctx.fillStyle = ink
      } else {
        waves(ctx, ink, accent)
      }
      const width = poster ? 1230 : 845
      label(sub, 88, 95, 46, width, 'left', face, 'subtitleSize')
      if (sub) rule(90, 163, 86, accent, 6)
      const block = layoutTitle(title, (s, size) => {
        font(size)
        return ctx.measureText(s).width
      }, 260, width, 316)
      const titleSize = scaledSize(layout, 'titleSize', 239, block.fontSize)
      font(titleSize)
      ctx.textAlign = 'left'
      const middle = sub ? 344 : 267
      const lines = block.lines.length === 2 && /^[\u3400-\u9fff]+$/.test(title) && !block.lines[1].endsWith('…')
        ? splitTitle(title, block.lines[0].length) : block.lines
      lines.forEach((line, index) => {
        const offset = (index - (lines.length - 1) / 2) * titleSize * 1.2
        ctx.fillText(line, 78, middle + offset, width)
      })
      break
    }
    case 'spine': {
      picture(0, 0, 1080, 1080)
      rule(1080, 0, 10, accent, 1080)
      rule(1152, 120, 216)
      const glyphs = graphemes(title)
      if (glyphs.length <= 20 && /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u.test(title)) {
        const columns = glyphs.length <= 6 ? [glyphs] : splitTitle(title, 10).map(graphemes)
        const rows = Math.max(...columns.map((column) => column.length))
        const step = scaledSize(layout, 'titleSize', 204, Math.min(670 / rows, columns.length === 1 ? 250 : 145))
        font(step * 0.84, face, 0)
        ctx.textAlign = 'center'
        columns.forEach((column, col) => {
          column.forEach((glyph, row) => {
            ctx.fillText(glyph, 1264 + (columns.length - 1 - col * 2) * 65,
              485 + (row - (column.length - 1) / 2) * step)
          })
        })
      } else {
        ctx.save()
        ctx.translate(1260, 485)
        ctx.rotate(Math.PI / 2)
        label(title, 0, 0, 108, 680, 'center', face, 'titleSize', 208)
        ctx.restore()
      }
      rule(1230, 862, 60, accent, 9)
      label(sub, 1260, 954, 51, 300, 'center', face, 'subtitleSize')
      break
    }
    case 'vinyl': {
      record(ctx, accent)
      ctx.save()
      ctx.shadowBlur = 50 * ctx.canvas.width / 1440
      ctx.shadowColor = '#0c202e66'
      ctx.shadowOffsetY = ctx.shadowBlur * 0.4
      picture(112, 63, 780, 780)
      ctx.restore()
      rule(112, 914, 1216)
      label(title, 108, 986, 92, sub ? 858 : 1220, 'left', face, 'titleSize', 105)
      label(sub, 1328, 986, 39, 310, 'right', face, 'subtitleSize')
      break
    }
    case 'still': {
      if (!frame) throw new Error('未获取剧照')
      if (frame.scene) ctx.drawImage(frame.scene, 0, 135, 1440, 810)
      else picture(0, 135, 1440, 810)
      const lyric = layout.showLyric && frame.lyric?.trim()
      label(title, 65, 68, 55, lyric && sub ? 896 : 1310, 'left', face, 'titleSize', 82)
      const bandWidth = layout.showTime ? 962 : 1310
      if (lyric) {
        label(sub, 1375, 68, 38, 355, 'right', face, 'subtitleSize')
        label(lyric, 720, 1011, 54, bandWidth, 'center')
      } else {
        label(sub, 720, 1011, 40, bandWidth, 'center', face, 'subtitleSize')
      }
      if (layout.showTime) {
        const progress = Math.min(1, Math.max(0, frame.seconds / (frame.duration || 1)))
        rule(0, 941, 1440, ground, 4)
        rule(0, 941, 1440 * progress, accent, 4)
        label(formatTimecode(frame.seconds), 64, 1011, 32, 146, 'left', SANS)
        label(formatTimecode(frame.duration), 1376, 1011, 32, 146, 'right', SANS)
      }
      break
    }
  }
  ctx.restore()
}
