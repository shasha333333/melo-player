import { blend, fract, rule, smooth, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  arches: 21, near: 0.41, far: 4.27, focalWidth: 533, focalHeight: 314,
  speed: 0.031, beatStep: 0.016, radius: 0.36, floorMarks: 17,
  footing: 153, floorGain: 0.28, stoneWidth: 19, lantern: 0.26,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.23),
    accent: blend(p.accent, p.light, 0.081),
    shade: blend(p.shade, p.accent, 0.081),
    light: blend(p.light, p.main, 0.11),
    ground: blend(p.ground, p.accent, 0.073),
  }
}

function portal(width: number, height: number, radius: number) {
  const path = new Path2D()
  path.moveTo(-width, height)
  path.lineTo(-width, -height + radius)
  path.arcTo(-width, -height, -width + radius, -height, radius)
  path.lineTo(width - radius, -height)
  path.arcTo(width, -height, width, -height + radius, radius)
  path.lineTo(width, height)
  path.lineTo(-width, height)
  return path
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const n = low ? 11 : defaults.arches
  const portals = Array.from({ length: n }, (_, i) => ({ z: 0, index: i }))
  const { focalWidth: w, focalHeight: h, near, far } = defaults
  const arch = portal(w, h, w * defaults.radius)
  const moulding = portal(w - defaults.stoneWidth, h - defaults.stoneWidth, w * defaults.radius - 13)
  const stone = new Path2D(arch)
  stone.addPath(moulding)
  const reveal = ctx.createLinearGradient(0, -h, 0, h)
  reveal.addColorStop(0, tint(p.light, 0.24))
  reveal.addColorStop(0.27, tint(p.main, 0.19))
  reveal.addColorStop(0.77, tint(p.accent, 0.078))
  reveal.addColorStop(1, tint(p.shade, 0.21))
  // Mirror each foot across the floor in arch space, then project it with the
  // parent arch. The reflected light follows the same vanishing point.
  const reflection = ctx.createLinearGradient(0, h, 0, h + defaults.footing)
  reflection.addColorStop(0, tint(p.accent, defaults.floorGain))
  reflection.addColorStop(0.36, tint(p.main, defaults.floorGain * 0.52))
  reflection.addColorStop(1, tint(p.main, 0))
  const lines = new Path2D()
  for (const side of [-1, 1]) {
    for (const y of [-0.38, 0.39, 0.81, 1]) {
      lines.moveTo(side * w / far, y * h / far)
      lines.lineTo(side * w / near, y * h / near)
    }
  }
  return {
    draw(f) {
      const sway = Math.sin(f.t * 0.14) * 18
      ctx.translate(800 + sway + 36 * (f.progress - 0.5), 386 + Math.cos(f.t * 0.132) * 17)
      ctx.rotate(Math.sin(f.t * 0.068) * 0.049)
      const travel = f.t * defaults.speed + f.beat * defaults.beatStep / n
      for (const a of portals) a.z = far - fract(a.index / n + travel) * (far - near)
      portals.sort((a, b) => b.z - a.z)
      wash(ctx, 0, 0, 1146, 687, p.main, 0.22)
      ctx.strokeStyle = tint(p.accent, 0.32)
      ctx.lineWidth = 0.98
      ctx.stroke(lines)
      if (!low) {
        for (let i = 0; i <= defaults.floorMarks; i++) {
          const x = (2 * i / defaults.floorMarks - 1) * w
          rule(ctx, x / far, h / far, x / near, h / near)
        }
      }
      for (const a of portals) {
        const visibility = smooth(near, near + 0.31, a.z) * (1 - smooth(1.37, far, a.z))
        if (visibility < 0.005) continue
        const factor = (1 + f.impact * 0.008) / a.z
        const accent = a.index % 4 === 0
        ctx.save()
        ctx.scale(factor, factor)
        if (!low) {
          ctx.save()
          ctx.globalAlpha = visibility * (accent ? 1 : 0.47)
          ctx.fillStyle = reveal
          ctx.fill(stone, 'evenodd')
          ctx.fillStyle = reflection
          for (const side of [-1, 1]) {
            const foot = side * (w - defaults.stoneWidth / 2)
            ctx.fillRect(foot - defaults.stoneWidth / 2, h, defaults.stoneWidth, defaults.footing)
            ctx.strokeStyle = reflection
            ctx.lineWidth = 1.35
            rule(ctx, side * w, h, side * w, h + defaults.footing)
          }
          ctx.restore()
        }
        ctx.strokeStyle = tint(accent ? p.accent : p.main, visibility * (accent ? 0.89 : 0.59))
        ctx.lineWidth = (accent ? 2.18 : 1.24) / Math.sqrt(factor)
        ctx.stroke(arch)
        if (!low && accent) {
          ctx.strokeStyle = tint(p.light, visibility * 0.57)
          ctx.stroke(moulding)
          for (const side of [-1, 1]) {
            wash(ctx, (w - 11) * side, 15, 19, h, p.accent, visibility * defaults.lantern)
            ctx.fillStyle = tint(p.light, visibility * (0.44 + f.impact * 0.09))
            ctx.fillRect((w - 10) * side - 1.8, -47, 3.6, 121)
          }
        }
        ctx.restore()
      }
      wash(ctx, 0, 0, 463, 298, p.ground, 0.57)
    },
    dispose() {
      portals.length = 0
    },
  }
}
