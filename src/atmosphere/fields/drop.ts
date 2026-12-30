import { blend, ellipse, fract, random, smooth, tint, wash, type Brush, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  period: 41, drag: 1.87, viscosity: 0.72, lobes: 21, filaments: 41,
  spread: 0.27, rotation: 5.83, depth: 493, terminalDrag: 0.38,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.23),
    accent: blend(p.accent, p.main, 0.14),
    shade: blend(p.shade, '#172535', 0.18),
    light: blend(p.light, p.accent, 0.17),
    ground: blend(p.ground, p.light, 0.057),
  }
}

interface Tendril {
  u: number
  size: number
  drift: number
  twist: number
  seed: number
}

function bifurcate(c: Brush, arm: Tendril, width: number, height: number, age: number,
  diffusivity: number, color: string, coarse: boolean) {
  const length = arm.size * height * (0.35 + 0.52 * age)
  const x = width * arm.u
  const y = height - 0.31 * width * arm.u ** 2
  const direction = arm.u < 0 ? -1 : 1
  const turn = age * arm.twist + arm.seed
  const toe = x + arm.drift * width * (1 + diffusivity * 0.55)
  c.strokeStyle = tint(color, 0.18)
  c.lineWidth = coarse ? 2.5 : 1.04 + arm.size * 2.15
  c.beginPath()
  c.moveTo(x, y - 7)
  c.bezierCurveTo(x + width * 0.09 * direction, y + length * 0.34,
    toe - Math.sin(turn) * width * 0.2, y + length * 0.66, toe, y + length)
  c.stroke()
  if (coarse) return
  for (const branch of [-1, 1]) {
    c.beginPath()
    c.lineWidth = 0.97
    const curl = length * 0.34 * branch
    for (let i = 0; i < 21; i++) {
      const t = i / 20
      c.lineTo(toe + Math.sin(t * 3.9 + turn) * curl * t, y + length + t * length * 0.37 + Math.sin(5.5 * t) * t * 8)
    }
    c.stroke()
    if (branch === direction && arm.size > 0.24) {
      // The heaviest part of each filament pinches into one or two coherent beads.
      const tipX = toe + Math.sin(3.9 + turn) * curl
      const tipY = y + length * 1.37 + Math.sin(5.5) * 8
      for (let bead = 0; bead < 2; bead++) {
        const fall = fract(arm.seed * 0.67 + age * 1.34 + bead * 0.5)
        const alpha = smooth(0, 0.11, fall) * (1 - smooth(0.52, 1, fall))
        const size = 0.7 + 6.7 * arm.size * (1 - fall * 0.64)
        const drift = arm.drift * width * fall * diffusivity
        const descent = length * fall ** 1.41 * defaults.terminalDrag
        c.fillStyle = tint(color, alpha * 0.38)
        ellipse(c, tipX + drift, tipY + descent, size, size * (1.46 - fall * 0.38), -arm.drift)
        c.fill()
      }
    }
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const rnd = random(p.seed ^ 8744)
  const arms: Tendril[] = Array.from({ length: low ? 8 : defaults.lobes }, () => ({
    u: rnd() * 1.82 - 0.91, size: 0.13 + rnd() * 0.32,
    drift: (rnd() - 0.5) * 0.41, twist: 2.34 + rnd() * 3.8, seed: rnd() * 6.28,
  }))
  const sources = [
    { x: 185, offset: 0.31, color: p.main, sign: 1 },
    { x: 1437, offset: 0.53, color: p.accent, sign: -1 },
    { x: 237, offset: 0.82, color: p.accent, sign: 1 },
    { x: 1341, offset: 0.04, color: p.main, sign: -1 },
  ]
  let diffusion = 0.26
  return {
    draw(f) {
      const mix = f.mid * 0.49 + f.high * 0.33 + f.bass * 0.18
      diffusion = f.jump ? mix : mix + (diffusion - mix) * Math.exp(-f.dt / defaults.viscosity)
      for (const cloud of sources) {
        const age = fract(f.t / defaults.period + cloud.offset)
        const alpha = smooth(0, 0.19, age) * (1 - smooth(0.61, 1, age))
        if (alpha < 0.006) continue
        const descent = 1 - (1 - age) ** defaults.drag
        const width = 71 + Math.sqrt(age) * 174 * (1 + diffusion * defaults.spread)
        const h = 63 + defaults.depth * descent
        const roll = age * defaults.rotation
        ctx.save()
        ctx.translate(cloud.x + Math.sin(roll) * 47, 44)
        ctx.scale(cloud.sign, 1)
        ctx.rotate(0.08 * Math.cos(roll))
        ctx.globalAlpha = alpha
        wash(ctx, 0, h - 33, width * 1.48, 97 + age * 116, cloud.color, 0.44)
        wash(ctx, -16, h * 0.62, width * 0.37, h * 0.76, cloud.color, 0.32)
        const lineCount = low ? 14 : defaults.filaments
        for (let i = 0; i < lineCount; i++) {
          const u = i / (lineCount - 1)
          const spread = width * (0.64 + u * 0.47)
          ctx.strokeStyle = tint(i % 6 === 0 ? p.ink : cloud.color, (low ? 0.22 : 0.105) * (1.25 - u * 0.63))
          ctx.lineWidth = low ? 3 : 1.31 + 1.66 * u
          for (const side of [-1, 1]) {
            ctx.beginPath()
            ctx.moveTo((u - 0.5) * 13, -27)
            ctx.bezierCurveTo(-0.31 * spread, h * 0.31, side * spread * 0.32, h * 0.79, 0, h - u * 21)
            ctx.bezierCurveTo(side * spread * 0.51, h + 16, side * spread * 1.14, h - 33,
              side * spread, h - 0.37 * width)
            for (let j = 0; j <= (low ? 12 : 31); j++) {
              const a = j / (low ? 12 : 31) * (4.12 + age * 3.4)
              const radius = Math.exp(-0.21 * a) * 0.225 * spread
              ctx.lineTo(side * (0.775 * spread + Math.cos(a) * radius),
                h - 0.37 * width - Math.sin(a) * radius)
            }
            ctx.stroke()
          }
        }
        for (const arm of arms) bifurcate(ctx, arm, width, h, age, diffusion, cloud.color, low)
        ctx.restore()
      }
    },
    dispose() {
      arms.length = 0
      sources.length = 0
      diffusion = 0
    },
  }
}
