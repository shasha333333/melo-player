import { blend, random, rule, TAU, tint, wash, type Brush, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  fibres: 16300, washes: 8, edgeIterations: 7, brushCount: 116, capillarySpread: 0.073,
  moisture: 0.49, fibreStretch: 24, release: 0.76, pools: 127, wicking: 0.059,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.ink, 0.38),
    accent: blend(p.accent, p.ink, 0.19),
    shade: blend(p.shade, '#101922', 0.17),
    light: blend(p.light, '#fbf5e1', 0.31),
    ground: blend(p.ground, p.light, p.dark ? 0.026 : 0.22),
  }
}

function tideLine(rnd: () => number, passes: number) {
  let points = Array.from({ length: 15 }, () => 0.77 + rnd() * 0.22)
  for (let i = 0; i < passes; i++) {
    const roughness = 0.265 * 0.59 ** i
    points = points.flatMap((value, j) => [
      value, (value + points[(j + 1) % points.length]) / 2 + (rnd() - 0.5) * roughness,
    ])
  }
  const path = new Path2D()
  points.forEach((radius, i) => {
    const theta = TAU * i / points.length
    path.lineTo(Math.cos(theta) * radius * 300, Math.sin(theta) * radius * 300)
  })
  path.closePath()
  return path
}

// Ink settles into a broken ring just outside the main wash. Keep the two sides of
// its edge irregular and let the lighter paper show through the capillary gaps.
function wetRim(pigment: string, rnd: () => number) {
  const edge = new Plate(760, 760, 0.85)
  const c = edge.ctx
  c.translate(380, 380)
  const path = tideLine(rnd, 6)
  c.lineJoin = 'round'
  c.lineWidth = 18
  c.strokeStyle = tint(pigment, 0.079)
  c.stroke(path)
  c.setLineDash([17, 5, 2, 7, 23, 2, 9, 4])
  c.lineWidth = 2.5
  c.strokeStyle = tint(pigment, 0.19)
  c.stroke(path)
  c.clip(path)
  for (let i = 0; i < defaults.pools; i++) {
    const angle = rnd() * TAU
    const r = 198 + rnd() * 84
    wash(c, Math.cos(angle) * r, Math.sin(angle) * r,
      20 + 32 * rnd(), 7 + 15 * rnd(), pigment, 0.093 + 0.21 * rnd(), angle)
  }
  return edge
}

function dryBrush(c: Brush, p: Palette, rnd: () => number, count: number) {
  // Individual hairs lift off at different positions, leaving narrow gaps of untouched paper.
  for (let i = 0; i < count; i++) {
    const y = (rnd() - 0.5) * 111
    const start = -278 + rnd() * 94
    const end = 105 + rnd() * 198 - Math.abs(y) * 1.84
    c.lineWidth = 0.45 + rnd() * 2.25
    c.strokeStyle = tint(i % 9 ? p.ink : p.ground, 0.33 + rnd() * 0.44)
    c.beginPath()
    c.moveTo(start, y * 0.93 + 16)
    c.bezierCurveTo(-82, y - 80, 60, y * 0.68 + 88, end, y * 0.36 - 38)
    c.stroke()
  }
}

export function create(s: Studio): Renderer {
  const { ctx, low, p } = s
  const rnd = random(p.seed ^ 0x53554d49)
  const paper = new Plate(1600, 900, low ? 0.6 : Math.min(1.4, s.scale))
  const count = low ? 3400 : defaults.fibres
  for (let i = 0; i < count; i++) {
    const x = rnd() * 1600
    const y = rnd() * 900
    const theta = rnd() * Math.PI
    const length = 2 + rnd() ** 3 * defaults.fibreStretch
    paper.ctx.lineWidth = 0.38 + rnd() * 0.67
    paper.ctx.strokeStyle = tint(rnd() > 0.34 ? p.ink : p.light, 0.034 + rnd() * 0.088)
    rule(paper.ctx, x, y, x + length * Math.cos(theta), y + Math.sin(theta) * length * 0.67)
  }
  const patches = [
    { x: 44, y: 568, w: 486, h: 257, tilt: -0.48, pigment: p.main },
    { x: 1493, y: 291, w: 456, h: 203, tilt: -0.56, pigment: p.accent },
    { x: 130, y: 664, w: 353, h: 162, tilt: -0.35, pigment: p.ink },
    { x: 1522, y: 426, w: 317, h: 133, tilt: -0.37, pigment: p.main },
  ].slice(0, low ? 2 : 4).map((item) => {
    const plate = new Plate(760, 760, low ? 0.48 : 1)
    const c = plate.ctx
    c.translate(380, 380)
    for (let pass = 0; pass < (low ? 3 : defaults.washes); pass++) {
      const edge = tideLine(rnd, low ? 3 : defaults.edgeIterations)
      c.fillStyle = tint(item.pigment, low ? 0.19 : 0.081)
      c.strokeStyle = tint(item.pigment, 0.13)
      c.fill(edge)
      c.stroke(edge)
      c.scale(0.94, 0.963)
    }
    wash(c, -70, 18, 268, 255, item.pigment, 0.54)
    const rim = low ? null : wetRim(item.pigment, rnd)
    return { ...item, plate, rim }
  })
  const hairs = new Plate(640, 300, low ? 0.5 : Math.min(s.scale, 1.35))
  hairs.ctx.translate(320, 150)
  dryBrush(hairs.ctx, p, rnd, low ? 36 : defaults.brushCount)
  let wet = 0
  return {
    draw(f) {
      wet = f.jump ? f.level : f.level + (wet - f.level) * Math.exp(-f.dt / defaults.release)
      for (const [i, patch] of patches.entries()) {
        const spread = defaults.capillarySpread * (Math.sin(f.t * 0.29 + i * 1.81) + wet * 0.76)
        ctx.save()
        ctx.translate(patch.x, patch.y)
        ctx.rotate(patch.tilt)
        ctx.scale(patch.w / 300 * (1 + spread), patch.h / 300 * (1 + spread * 1.41))
        ctx.globalAlpha = 0.52 + wet * defaults.moisture * 0.67
        if (patch.rim) {
          ctx.save()
          const flow = defaults.wicking * (0.35 + wet + Math.cos(f.t * 0.23 + i) * 0.46)
          ctx.scale(1 + flow, 1.02 + flow * 0.57)
          ctx.translate(Math.sin(f.t * 0.18 + i) * 5.2, 3.7 * wet)
          ctx.globalAlpha = 0.39 + 0.43 * wet
          patch.rim.print(ctx, -380, -380)
          ctx.restore()
        }
        patch.plate.print(ctx, -380, -380)
        ctx.globalAlpha = (1 - wet * 0.73) * (i < 2 ? 0.33 : 0.55)
        hairs.print(ctx, -234, -132 + f.bass * 6, 457, 264)
        ctx.restore()
      }
      paper.print(ctx)
    },
    dispose() {
      paper.dispose()
      hairs.dispose()
      for (const patch of patches) {
        patch.rim?.dispose()
        patch.plate.dispose()
      }
      patches.length = 0
    },
  }
}
