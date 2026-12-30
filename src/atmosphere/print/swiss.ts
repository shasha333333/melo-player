import { blend, ellipse, rule, tint, type Brush, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { title: true }

export const defaults = {
  columns: 12, unit: 116, left: 104, top: 154, rows: 5, typeSize: 557,
  fine: 0.86, offset: 3.4, baseline: 4.4, scaleTicks: 60, proofWidth: 12,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.12),
    accent: blend(p.accent, p.main, 0.065),
    light: blend(p.light, '#fff7df', 0.15),
    shade: blend(p.shade, '#171716', 0.21),
    ink: blend(p.ink, p.dark ? p.light : p.shade, 0.29),
    ground: blend(p.ground, p.light, p.dark ? 0.025 : 0.15),
  }
}

function printType(ctx: Brush, value: string, x: number, y: number, w: number, h: number, color: string) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.fillStyle = color
  ctx.font = `900 ${defaults.typeSize}px "Arial Black", "Microsoft YaHei", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const metrics = ctx.measureText(value)
  const width = Math.max(1, metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight)
  ctx.translate(x + 0.5 * w, y + 0.55 * h)
  ctx.scale(Math.min(2.7, w * 1.24 / width), 1.12)
  ctx.fillText(value, 0, 0)
  ctx.restore()
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const { left, top, columns, rows, unit, scaleTicks } = defaults
  const right = left + columns * unit
  const bottom = top + rows * unit
  const glyphs = Array.from(s.title.trim()).filter((ch) => /[\p{L}\p{N}]/u.test(ch))
  const first = glyphs[0]?.toLocaleUpperCase() ?? 'M'
  const last = glyphs.length > 1 ? glyphs[glyphs.length - 1].toLocaleUpperCase() : '01'
  const grid = new Plate(1600, 900, low ? 0.75 : Math.min(s.scale, 1.8))
  const c = grid.ctx
  c.strokeStyle = tint(p.ink, 0.21)
  c.lineWidth = defaults.fine
  for (let i = 0; i <= columns; i++) rule(c, left + unit * i, top, left + unit * i, bottom)
  for (let i = 0; i <= rows; i++) rule(c, left, top + i * unit, right, top + i * unit)
  c.fillStyle = tint(p.main, 0.67)
  c.fillRect(left, top + 3 * unit, 4 * unit, unit)
  c.fillStyle = tint(p.accent, 0.74)
  c.fillRect(right - 3 * unit, top, unit, 4 * unit)
  c.fillStyle = tint(p.ink, 0.67)
  c.fillRect(right - 4 * unit, bottom - defaults.baseline, unit * 4, defaults.baseline)
  c.fillRect(left, top, unit * 4, defaults.baseline)
  if (low) {
    c.fillStyle = tint(p.accent, 0.34)
    ellipse(c, left + unit * 1.5, top + unit * 1.5, unit * 1.5)
    c.fill()
    c.fillStyle = p.main
    c.font = '900 212px sans-serif'
    c.fillText(first, left, top + 2.7 * unit, 3 * unit)
  } else {
    printType(c, first, left, top + unit, 3 * unit, 3 * unit, tint(p.ink, 0.72))
    printType(c, last, right - 3 * unit, top + unit, 3 * unit, 3 * unit, tint(p.main, 0.82))
  }
  c.strokeStyle = tint(p.ink, 0.57)
  c.lineWidth = 1
  for (let i = 0; i <= scaleTicks; i++) {
    const x = left + i / scaleTicks * unit * 4
    rule(c, x, bottom - (i % 5 ? 6 : 16), x, bottom)
  }
  c.font = '500 14px ui-monospace, monospace'
  c.fillStyle = tint(p.ink, 0.76)
  c.textAlign = 'right'
  c.fillText('12  /  12', right, bottom - 24)
  if (!low) {
    const proof = [p.shade, p.main, p.accent, p.light]
    const step = defaults.proofWidth
    for (let i = 0; i < proof.length; i++) {
      c.fillStyle = tint(proof[i], 0.81)
      c.fillRect(right - step * (proof.length - i) * 1.3, bottom - 67, step, step)
    }
    // Typeset a small rotated imprint within the outer grid margin.
    c.save()
    c.translate(left - 15, top + 4 * unit)
    c.rotate(-Math.PI / 2)
    c.textAlign = 'left'
    c.font = '500 12px ui-monospace, monospace'
    c.fillStyle = tint(p.ink, 0.57)
    c.fillText(s.title.toLocaleUpperCase(), 0, 0, 2.87 * unit)
    c.restore()
  }
  const counter = !low ? new Plate(416, 407, Math.min(1.72, s.scale)) : null
  if (counter) printType(counter.ctx, first, 16, 16, 3 * unit, 3 * unit, tint(p.accent, 0.49))
  return {
    draw(f) {
      grid.print(ctx)
      const offset = defaults.offset + Math.sin(f.t * 0.21) * 1.7 + f.mid * 2.2
      ctx.save()
      ctx.globalCompositeOperation = p.dark ? 'screen' : 'multiply'
      counter?.print(ctx, left - 16 + offset, top + unit - 16 + offset * 0.46)
      ctx.fillStyle = tint(p.accent, 0.66)
      ctx.fillRect(right - 4 * unit + offset, top, 0.57 * unit, 4 * unit)
      ctx.restore()
      ctx.fillStyle = tint(p.ink, 0.76)
      ctx.font = '500 14px ui-monospace, monospace'
      const current = Math.min(columns, 1 + Math.floor(f.progress * columns))
      ctx.fillText(String(current).padStart(2, '0') + '  /  12', left, top + 32)
      ctx.fillStyle = p.ink
      ctx.fillRect(left + f.progress * unit * 4 - 1.25, bottom - 29, 2.5, 30)
    },
    dispose() {
      grid.dispose()
      counter?.dispose()
      glyphs.length = 0
    },
  }
}
