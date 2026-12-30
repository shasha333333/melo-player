import { blend, clamp, random, rule, tint, type Palette } from '../painting'
import { Plate, sampleArt } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true, fps: 24 }

export const defaults = {
  lineSpacing: 4.35, nib: 0.98, crossAngle: 1.08, crease: 0.91, shoulder: 0.43,
  sample: 84, amplitude: 0.74, frameInset: 58, rosetteTurns: 19, lip: 8.4,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#955b38', 0.36),
    accent: blend(p.accent, p.dark ? '#d4a778' : '#613f29', 0.26),
    ink: blend(p.ink, p.main, 0.2),
    light: blend(p.light, '#f6dab2', 0.29),
    shade: blend(p.shade, '#311d15', 0.39),
  }
}

function plateBorder(p: Palette, scale: number) {
  const plate = new Plate(1600, 900, scale)
  const c = plate.ctx
  const m = defaults.frameInset
  for (const [j, color] of [p.shade, p.light, p.main, p.ink].entries()) {
    const inset = m + [0, 2, 8, 13][j]
    c.lineWidth = [2.4, 1.8, 1.16, 0.53][j]
    c.strokeStyle = tint(color, j === 1 ? 0.76 : 0.38)
    c.strokeRect(inset, inset, 1600 - 2 * inset, 900 - 2 * inset)
  }
  c.lineWidth = 0.87
  c.strokeStyle = tint(p.ink, 0.5)
  for (const x of [m, 1600 - m]) {
    for (const y of [m, 900 - m]) {
      const dx = x < 800 ? 1 : -1
      const dy = y < 450 ? 1 : -1
      for (let i = 0; i < 9; i++) {
        rule(c, x + dx * 3, y + dy * (i * 4 + 6), x + dx * (i * 4 + 6), y + dy * 3)
      }
    }
  }
  return plate
}

/** A closed guilloché traced around the two oval plates by a geared ruling engine. */
function engravedLip() {
  const path = new Path2D()
  const points = 1520
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i <= points; i++) {
      const angle = i / points * Math.PI * 2
      const tooth = angle * defaults.rosetteTurns + k * Math.PI * 2 / 3
      const relief = 1 - Math.cos(tooth) * Math.cos(3 * angle) * 0.79
      const x = (229 + relief * defaults.lip) * Math.cos(angle) - Math.sin(tooth) * 5
      const y = (287 + relief * defaults.lip) * Math.sin(angle) + Math.cos(tooth) * 5
      if (i) path.lineTo(x, y)
      else path.moveTo(x, y)
    }
    path.closePath()
  }
  return path
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed + 487)
  const frame = plateBorder(p, Math.min(s.scale, low ? 0.8 : 1.65))
  const size = defaults.sample
  const values = low ? null : sampleArt(s.cover, size)
  const lip = low ? null : engravedLip()
  const strata: Path2D[][] = []
  for (let pass = 0; pass < (low ? 1 : 3); pass++) {
    const paths = Array.from({ length: 4 }, () => new Path2D())
    const spacing = low ? 7.6 : defaults.lineSpacing
    const theta = [0.18, defaults.crossAngle, -0.76][pass]
    const co = Math.cos(theta)
    const si = Math.sin(theta)
    for (let j = -320; j < 320; j += spacing) {
      const jitter = (rnd() - 0.5) * 0.41
      let previous = -1
      for (let i = -320; i <= 320; i += low ? 10 : 5) {
        const x = i * co - j * si
        const y0 = i * si + j * co + jitter
        const y = y0 + 22 * Math.cos(x / 62 + y0 / 107) - 9 * Math.cos(x / 21 - y0 / 82)
        const r2 = (x / 224) ** 2 + (y / 281) ** 2
        if (r2 > 1) { previous = -1; continue }
        const u = Math.floor(clamp(0.5 + x / 452) * (size - 1))
        const v = Math.floor(clamp(0.5 + y / 564) * (size - 1))
        const k = 4 * (u + v * size)
        const darkness = values && values[k + 3] > 60
          ? 1 - (values[k] + values[k + 1] * 2 + values[k + 2]) / 1020
          : 0.51 + 0.23 * Math.sin(x / 47 + y / 111) + 0.19 * Math.cos(y / 54)
        const depth = clamp(darkness * 0.87 + r2 * 0.21 + x / 1780)
        if (pass && depth < defaults.shoulder + 0.186 * (pass - 1)) { previous = -1; continue }
        const index = Math.min(3, Math.floor(depth * 4))
        if (index !== previous) paths[index].moveTo(x, y)
        else paths[index].lineTo(x, y)
        previous = index
      }
    }
    strata.push(paths)
  }
  return {
    draw(f) {
      frame.print(ctx)
      const pressure = clamp(f.level * 0.85 + f.bass * 0.34 + f.impact * 0.21)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(800 + side * 516, 441 + Math.sin(f.t * 0.18) * 4)
        ctx.scale(-side, 1)
        ctx.rotate(0.13)
        ctx.lineCap = 'round'
        if (lip) {
          ctx.lineWidth = 0.81
          ctx.strokeStyle = tint(p.accent, 0.29 + pressure * 0.13)
          ctx.stroke(lip)
          ctx.save()
          ctx.translate(0, defaults.crease)
          ctx.strokeStyle = tint(p.light, 0.33)
          ctx.stroke(lip)
          ctx.restore()
        }
        for (const [pass, paths] of strata.entries()) {
          const density = pass === 0 ? 0.73 : pass === 1 ? 0.17 + pressure * 0.63 : pressure ** 2
          for (const [index, path] of paths.entries()) {
            ctx.lineWidth = defaults.nib * (0.61 + index * 0.26 + pressure * defaults.amplitude * 0.47)
            ctx.strokeStyle = tint(p.light, density * 0.45)
            ctx.save()
            ctx.translate(0, defaults.crease)
            ctx.stroke(path)
            ctx.restore()
            ctx.strokeStyle = tint(pass === 0 ? p.ink : pass === 1 ? p.main : p.accent,
              density * (0.51 + index * 0.15))
            ctx.stroke(path)
          }
        }
        ctx.restore()
      }
    },
    dispose() {
      frame.dispose()
      strata.length = 0
    },
  }
}
