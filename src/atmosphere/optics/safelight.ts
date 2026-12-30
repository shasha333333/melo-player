import { gpuPass } from '../gpu'
import { blend, ellipse, smooth, tint, wash, type Palette } from '../painting'
import { drawCover, Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  temperature: 0.63, amber: 0.49, rise: 2.1, release: 4.7,
  ripplePower: 0.009, cycles: 69, density: 0.74, unexposed: 0.16,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#a53321', defaults.temperature),
    accent: blend(p.accent, '#d3873f', defaults.amber),
    light: blend(p.light, '#f7bd78', 0.53),
    shade: blend(p.shade, '#250f12', 0.44),
    ground: blend(p.ground, '#683128', p.dark ? 0.19 : 0.09),
  }
}

const developer = `
void main() {
  float t = clockData.x*.21;
  vec2 plate = vec2(abs(uv.x-.5)-.364,uv.y-.48);
  plate.x *= 1.77778;
  float theta = .16*sign(uv.x-.5);
  plate = mat2(cos(theta),-sin(theta),sin(theta),cos(theta))*plate;
  vec2 drop = plate - vec2(.09*sin(t),.13*cos(t*1.28));
  float radius = length(drop);
  float wave = sin(radius*options.y - t*5.+noise(plate*7.)*1.7);
  float secondary = sin(plate.y*52. + plate.x*15. + t*2.7);
  float ripple = (.68*wave+.32*secondary)*exp(-radius*2.1);
  vec2 refraction = normalize(drop+vec2(.001))*ripple*options.x;
  vec2 st = plate*1.52+.5+refraction;
  float wet = noise(st*5.+vec2(t*.12,t*.25))*.72+noise(st*14.-t*.14)*.28;
  float lum = luma(imageAt(st));
  float exposed = smoothstep(.17,.75,lum*.72+clockData.w*.53+wet*.31-.18);
  float border = max(abs(st.x-.5),abs(st.y-.5));
  float mask = 1.-smoothstep(.445,.50,border);
  float paperEdge = exp(-abs(border-.493)*145.)*.5;
  vec3 base = mix(shade,pigment,clamp(.54+.21*wave+.24*wet,0.,1.));
  vec3 positive = mix(pigment,accent,exposed);
  positive = mix(positive,glint,pow(exposed,2.5)*(.33+.59*clockData.w));
  vec3 printed = mix(base,positive,mask*options.z);
  printed = mix(printed,glint,paperEdge*.73+.19*pow(max(0.,ripple),3.));
  float side = smoothstep(.126,.34,abs(uv.x-.5));
  frag = finishColor(printed,side*(.31+mask*.42+paperEdge*.3));
}
`

function contactProof(s: Studio) {
  const { p } = s
  const proof = new Plate(480, 480, s.low ? 0.58 : 1)
  const c = proof.ctx
  c.fillStyle = p.shade
  c.fillRect(0, 0, 480, 480)
  if (s.cover) {
    c.filter = 'grayscale(1) contrast(1.25)'
    drawCover(c, s.cover, 14, 14, 452)
    c.filter = 'none'
    c.globalCompositeOperation = 'multiply'
    c.fillStyle = p.accent
    c.fillRect(0, 0, 480, 480)
    c.globalCompositeOperation = 'source-over'
  } else {
    wash(c, 222, 222, 259, 259, p.accent, 0.81)
    c.strokeStyle = p.light
    for (const radius of [71, 79, 163]) {
      ellipse(c, 240, 240, radius)
      c.stroke()
    }
  }
  c.strokeStyle = tint(p.light, 0.69)
  c.lineWidth = 4
  c.strokeRect(4, 4, 472, 472)
  return proof
}

export function create(s: Studio): Renderer {
  const { ctx, p } = s
  const pass = gpuPass(s, developer, [defaults.ripplePower, defaults.cycles, defaults.density, 0], { texture: true })
  let proof: Plate | null = null
  let exposure = defaults.unexposed
  return {
    draw(f) {
      const target = defaults.unexposed + 0.81 * smooth(0.14, 0.83, f.chorus)
      const seconds = target > exposure ? defaults.rise : defaults.release
      exposure = f.jump ? target : target + (exposure - target) * Math.exp(-f.dt / seconds)
      const lit = pass?.draw(ctx, { ...f, chorus: exposure })
      if (!lit) {
        proof ??= contactProof(s)
        for (const side of [-1, 1]) {
          ctx.save()
          ctx.translate(800 + side * 630, 429)
          ctx.rotate(side * 0.16)
          ctx.globalAlpha = 0.32 + exposure * 0.35
          proof.print(ctx, -240, -240)
          ctx.restore()
          for (let i = 0; i < 8; i++) {
            const r = (i + 1) * 33 + 9 * Math.sin(f.t * 0.53 + i * 0.72)
            ctx.strokeStyle = tint(p.accent, 0.42 - i * 0.041)
            ellipse(ctx, 800 + side * 634, 403, r, r * 0.67, 0.27)
            ctx.stroke()
          }
        }
      }
      wash(ctx, 70, 87, 456, 760, p.main, 0.41 + 0.12 * exposure, -0.21)
      wash(ctx, 1450, 696, 478, 315, p.accent, 0.23 + 0.18 * exposure, -0.41)
    },
    dispose() {
      pass?.dispose()
      proof?.dispose()
      exposure = 0
    },
  }
}
