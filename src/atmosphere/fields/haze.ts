import { gpuPass } from '../gpu'
import { blend, clamp, random, tint, wash, type Palette } from '../painting'
import { coverSurface, drawCover, Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  horizon: 473, layers: 5, sunHeight: 119, amplitude: 2.9, wavelength: 19,
  edge: 0.158, refraction: 0.0026, climb: 0.86, grain: 0.21,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#bd835d', 0.22),
    accent: blend(p.accent, '#827982', 0.16),
    light: blend(p.light, '#ffe6b8', 0.29),
    shade: blend(p.shade, '#342c2c', 0.22),
    ground: blend(p.ground, p.light, 0.047),
  }
}

const hotGlass = `
void main() {
  vec2 st = uv;
  float t = clockData.x * options.z;
  vec2 edge = min(st,1.-st);
  float strip = 1.-smoothstep(.0,options.x,min(edge.x,edge.y));
  float hot = strip * smoothstep(.12,.79,st.y);
  float column = noise(vec2(st.x*9.,st.y*5.+t*1.9));
  float wave = sin(st.y*148.+st.x*18.+6.*column+t*5.);
  float ripple = cos(st.y*83.+column*3.+t*4.3);
  vec2 delta = vec2(wave*.6+ripple*.49, .27*sin(column*7.+t)) *
    hot*options.y*(.63+bands.y*.4+bands.z*.51);
  vec3 color = imageAt(st+delta);
  color = mix(color,glint,hot*options.w*.15*max(0.,wave));
  frag = finishColor(color, hot * texture(art,st+delta).a);
}
`

function horizon(s: Studio) {
  const rnd = random(s.p.seed ^ 923)
  const scene = new Plate(1728, 404, s.low ? 0.72 : Math.min(1.4, s.scale))
  const c = scene.ctx
  const p = s.p
  const fog = c.createLinearGradient(0, 0, 0, 404)
  fog.addColorStop(0, tint(p.accent, 0))
  fog.addColorStop(0.4, tint(p.main, 0.25))
  fog.addColorStop(0.5, tint(p.light, 0.43))
  fog.addColorStop(0.62, tint(p.shade, 0.13))
  fog.addColorStop(1, tint(p.accent, 0))
  c.fillStyle = fog
  c.fillRect(0, 0, 1728, 404)
  for (let i = 0; i < defaults.layers; i++) {
    const phase = rnd() * 12.7
    c.beginPath()
    for (let x = 0; x <= 1732; x += 4) {
      const v = Math.sin(x / 79 + phase) * 9 + Math.cos(x / 234 - phase) * 23 + Math.sin(x / 24) * 2.1
      c.lineTo(x, 148 + i * 17 + v * (1 - i * 0.12))
    }
    c.lineTo(1728, 402)
    c.lineTo(0, 402)
    c.closePath()
    const fade = c.createLinearGradient(0, 133, 0, 382)
    fade.addColorStop(0, tint(i % 2 ? p.accent : p.main, 0.21 + i * 0.035))
    fade.addColorStop(1, tint(p.shade, 0))
    c.fillStyle = fade
    c.fill()
  }
  return scene
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const mirage = horizon(s)
  return {
    draw(f) {
      const t = f.t * defaults.climb
      const power = defaults.amplitude * (0.52 + 0.35 * f.high + 0.34 * f.mid)
      const horizon = defaults.horizon + 17 * Math.sin(t * 0.12)
      wash(ctx, 215 + 126 * f.progress, horizon - defaults.sunHeight, 351, 254, p.main, 0.22)
      wash(ctx, 1411, horizon + 31, 492, 106, p.accent, 0.15)
      const stride = low ? 9 : 3
      const dy = mirage.canvas.height / mirage.height
      for (let y = 0; y < 404; y += stride) {
        const distance = (y - 190) / 69
        const envelope = Math.exp(-distance * distance)
        const dx = Math.sin(y / defaults.wavelength + 1.71 * t) + Math.sin(y / 6.42 + 2.41 * t) * 0.59
        const h = Math.min(stride, 404 - y)
        const offset = envelope * power * dx
        ctx.drawImage(mirage.canvas, 0, y * dy, mirage.canvas.width, h * dy,
          -64 + offset, horizon - 202 + y, 1728, h + 0.44)
      }
    },
    dispose() { mirage.dispose() },
  }
}

export function createEffect(s: Studio): Renderer | null {
  const lens = coverSurface(s)
  if (!lens || !s.cover) return null
  const cover = s.cover
  const pass = gpuPass(s, hotGlass, [defaults.edge, defaults.refraction, defaults.climb, defaults.grain],
    { width: 400, height: 400, cap: 2.3, texture: true })
  let image: Plate | null = null
  return {
    draw(f) {
      const t = f.t * defaults.climb
      const c = lens.ctx
      c.clearRect(0, 0, 400, 400)
      if (pass?.draw(c, f)) return
      if (!image) {
        image = new Plate(400, 400, s.scale)
        drawCover(image.ctx, cover, 0, 0, 400)
      }
      const scale = image.canvas.width / 400
      for (let y = 124; y < 400; y += 4) {
        const alpha = clamp((y - 124) / 276) * 0.83
        c.globalAlpha = alpha
        const dx = Math.sin(y / 13 + t * 2.4) * 0.92 * alpha
        for (const x of [0, 371]) {
          c.drawImage(image.canvas, x * scale, y * scale, 29 * scale, 4 * scale, x + dx, y, 29, 4)
        }
      }
      c.globalAlpha = 1
    },
    dispose() {
      pass?.dispose()
      lens.dispose()
      image?.dispose()
    },
  }
}
