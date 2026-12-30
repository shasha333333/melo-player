import { gpuPass } from '../gpu'
import { blend, clamp, ellipse, smooth, tint, wash, type Palette } from '../painting'
import { Plate, sampleArt } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  red: 0.019, green: -0.003, blue: -0.026, darkFloor: 0.096,
  incidence: 0.39, aperture: 0.55, glints: 7,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#93614d', 0.14),
    accent: blend(p.accent, '#4a8799', 0.21),
    light: blend(p.light, '#eef6fb', 0.2),
    shade: blend(p.shade, '#090e18', 0.48),
    ground: blend(p.ground, p.shade, 0.038),
  }
}

const disperse = `
void main() {
  vec2 q = vec2((uv.x-.5)*1.77778, uv.y-.45);
  float t = clockData.x * .159;
  vec2 axis = vec2(cos(t*.38),sin(t*.38));
  vec2 lens = vec2(abs(q.x)-.65, q.y-.108*sin(t+sign(q.x)*1.32));
  lens *= mat2(.924,-.382,.382,.924);
  float r = length(lens*vec2(1.24,.85));
  vec2 normal = normalize(lens+vec2(.001));
  vec2 ray = lens * (1.14 + .28*r*r) + .5;
  ray.x += .063*sin(t);
  vec2 delta = (normal*r*3. + axis*.45) * (.72 + bands.z*.62);
  vec3 rgb = vec3(
    imageAt(ray+delta*options.r).r,
    imageAt(ray+delta*options.g).g,
    imageAt(ray+delta*options.b).b);
  vec3 ref = imageAt(ray);
  float lightMask = smoothstep(options.w,.65,luma(ref));
  vec3 clean = mix(shade, mix(pigment,accent,clamp(ray.y,0.,1.)),.27+lightMask*.38);
  vec3 split = mix(clean,rgb,.68*lightMask);
  float black = 1.-smoothstep(.01,options.w,luma(ref));
  split = mix(split,shade,black*.74);
  float aperture = (1.-smoothstep(.24,.49,r)) * smoothstep(.22,.49,abs(q.x));
  float arc = r + .031*sin(6.*lens.y+t);
  float fringe = exp(-abs(arc-.323)*145.) + .45*exp(-abs(arc-.371)*87.);
  vec3 streak = mix(accent,glint,.61+.33*axis.y);
  float light = fringe * (.22 + lightMask*.51);
  float line = exp(-abs(lens.x+.095*sin(4.*lens.y+t)+.14)*58.);
  split = mix(split,streak,clamp(light + line*.23,0.,.85));
  frag = finishColor(split, aperture*(.51+.14*lightMask)+fringe*.23);
}
`

/** Project each colour from a slightly different radial position. This plate is
 * only developed on the first Canvas fallback frame, including after GL loss. */
function splitPlate(s: Studio) {
  const n = s.low ? 208 : 384
  const photo = sampleArt(s.cover, n)
  if (!photo) return null
  const plate = new Plate(n, n)
  const result = plate.ctx.createImageData(n, n)
  const channels = [defaults.red, defaults.green, defaults.blue]
  for (let y = 0; y < n; y++) {
    const dy = y - n * 0.5
    for (let x = 0; x < n; x++) {
      const dx = x - n * 0.5
      const radius = Math.sqrt(dx * dx + dy * dy) * 2 / n
      if (radius > 1) continue
      const index = (x + n * y) * 4
      const lum = (photo[index] + 2 * photo[index + 1] + photo[index + 2]) / 1020
      const amount = smooth(defaults.darkFloor, 0.69, lum) * radius
      for (let i = 0; i < 3; i++) {
        const power = channels[i] * amount
        const sx = clamp(Math.round(x + (dx * 1.74 + n * 0.17) * power), 0, n - 1)
        const sy = clamp(Math.round(y + dy * 1.29 * power), 0, n - 1)
        result.data[index + i] = photo[(sy * n + sx) * 4 + i]
      }
      result.data[index + 3] = photo[index + 3] * (1 - smooth(0.58, 1, radius)) * 0.52
    }
  }
  plate.ctx.putImageData(result, 0, 0)
  return plate
}

function prismArc(s: Studio) {
  const { p } = s
  const fallback = new Plate(610, 735, s.low ? 0.6 : 1)
  const c = fallback.ctx
  c.translate(305, 368)
  c.rotate(defaults.incidence)
  for (const [i, color] of [p.main, p.light, p.accent].entries()) {
    wash(c, (i - 1) * 62, 0, 124, 371, color, defaults.aperture * 0.75)
    c.strokeStyle = tint(color, 0.63)
    c.lineWidth = i + 1.3
    ellipse(c, (i - 1) * 9, -21, 211 + i * 5, 275)
    c.stroke()
  }
  return fallback
}

export function create(s: Studio): Renderer {
  const { ctx, p } = s
  const pass = gpuPass(s, disperse, [defaults.red, defaults.green, defaults.blue, defaults.darkFloor], { texture: true })
  let fallback: Plate | null = null
  let split: Plate | null | undefined
  return {
    draw(f) {
      const rendered = pass?.draw(ctx, f)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(800 + side * 593, 410)
        ctx.scale(side, 1)
        if (!rendered) {
          if (split === undefined) split = splitPlate(s)
          const drift = 18 * Math.sin(f.t * 0.19)
          split?.print(ctx, -261 + drift, -291, 522, 582)
          fallback ??= prismArc(s)
          fallback.print(ctx, -305 + drift, -368)
        }
        const angle = 0.44 + Math.sin(f.t * 0.16) * 0.34
        for (let i = 0; i < defaults.glints; i++) {
          const phase = angle + i * 0.27
          const x = Math.cos(phase) * 224 - 61
          const y = Math.sin(phase) * 347 - 132
          wash(ctx, x, y, 31 + i * 4.6, 6 + f.high * 4, i % 2 ? p.accent : p.light,
            0.16 + 0.071 * Math.sin(phase * 2), -0.71 + phase * 0.15)
        }
        ctx.restore()
      }
    },
    dispose() {
      pass?.dispose()
      split?.dispose()
      fallback?.dispose()
    },
  }
}
