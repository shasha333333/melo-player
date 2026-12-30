import { gpuPass } from '../gpu'
import { blend, TAU, tint, wash, type Palette } from '../painting'
import { drawCover, Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  folds: 16, anchorX: 0.015, anchorY: 0.018, drift: 0.087, feather: 0.058,
  scale: 1.61, refraction: 0.28, glass: 0.53,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.light, 0.055),
    accent: blend(p.accent, p.main, 0.076),
    shade: blend(p.shade, p.accent, 0.091),
    light: blend(p.light, p.accent, 0.101),
    ground: blend(p.ground, p.shade, 0.044),
  }
}

const fold = `
float softCorner(float d,float edge) {
  return d < edge ? (d*d/edge+edge)*.5 : d;
}
void main() {
  float t = clockData.x*options.z;
  vec2 origin = vec2(.5+sin(t)*${defaults.anchorX},.43+${defaults.anchorY}*cos(.921*t+.8));
  vec2 q = (uv-origin)*vec2(1.77778,1.);
  float r = length(q);
  float wedge = TAU/options.x;
  float a = atan(q.y,q.x)+.166*sin(t*.83);
  float foldAngle = abs(mod(a+wedge,2.*wedge)-wedge);
  float width = wedge * options.y;
  float theta = foldAngle<wedge*.5 ? softCorner(foldAngle,width) :
    wedge-softCorner(wedge-foldAngle,width);
  float facet = r*(options.w+.058*bands.x);
  vec2 ray = vec2(cos(theta),sin(theta))*facet;
  float twist = .31*sin(t*.61)+.26;
  vec2 st = mat2(cos(twist),-sin(twist),sin(twist),cos(twist))*ray;
  st += vec2(.21+.14*sin(t),.14+.12*cos(.7*t));
  st = 1.-abs(mod(st,2.)-1.);
  vec3 source = imageAt(st);
  float v = luma(source);
  float plane = smoothstep(-.2,.5,cos(theta*options.x)*.7);
  vec3 dye = mix(pigment,accent,plane);
  vec3 toned = mix(mix(shade,dye,min(1.,v+.2)),source,${defaults.refraction});
  float crystal = .31*pow(max(0.,cos(2.*PI*(ray.x*3.1+ray.y*2.4))),22.);
  toned = mix(toned,glint,.16*v+crystal);
  float seam = smoothstep(0.,width,min(foldAngle,wedge-foldAngle));
  float mask = smoothstep(.184,.45,r)*(1.-smoothstep(.74,1.16,r));
  frag = finishColor(toned, (.42+.27*v)*mask*(.86+.14*seam));
}
`

function makeMirror(s: Studio) {
  const { p } = s
  const angle = TAU / defaults.folds
  const wedge = new Path2D()
  wedge.moveTo(0, -0.5)
  wedge.lineTo(1120, -0.5)
  wedge.lineTo(1120, Math.tan(angle) * 1120 + 0.54)
  wedge.closePath()
  const fallback = new Plate(1150, 530, s.low ? 0.67 : 1)
  const c = fallback.ctx
  if (s.cover) {
    c.save()
    c.translate(88, -104)
    c.rotate(0.16)
    c.globalAlpha = defaults.glass * 0.58
    c.filter = 'saturate(0.67) contrast(0.88)'
    drawCover(c, s.cover, 0, 0, 694)
    c.translate(1388, 0)
    c.scale(-1, 1)
    drawCover(c, s.cover, 0, 0, 694)
    c.restore()
  }
  for (let i = 0; i < 6; i++) {
    const x = 168 + 141 * i
    const gradient = c.createLinearGradient(x, 0, x + 193, 101)
    gradient.addColorStop(0, tint(i % 2 ? p.accent : p.main, 0.081))
    gradient.addColorStop(0.71, tint(i % 2 ? p.main : p.accent, 0.63))
    gradient.addColorStop(1, tint(p.light, 0.23))
    c.fillStyle = gradient
    c.strokeStyle = tint(p.ink, 0.23)
    c.beginPath()
    c.moveTo(x - 95, -2)
    c.lineTo(x + 185, x * 0.17)
    c.lineTo(x + 3, x * 0.58)
    c.lineTo(x + 45, x * 0.19)
    c.closePath()
    c.fill()
    c.stroke()
  }
  const fade = c.createLinearGradient(0, 0, 0, 530)
  fade.addColorStop(0, tint(p.ground, 0.77))
  fade.addColorStop(defaults.feather, p.ground)
  fade.addColorStop(0.96, p.ground)
  fade.addColorStop(1, tint(p.ground, 0))
  c.globalCompositeOperation = 'destination-in'
  c.fillStyle = fade
  c.fillRect(0, 0, 1150, 530)
  return { fallback, angle, wedge }
}

export function create(s: Studio): Renderer {
  const { p, ctx } = s
  const pass = gpuPass(s, fold, [defaults.folds, defaults.feather, defaults.drift, defaults.scale], { texture: true })
  let mirror: ReturnType<typeof makeMirror> | null = null
  return {
    draw(f) {
      if (pass?.draw(ctx, f)) return
      mirror ??= makeMirror(s)
      const { fallback, angle, wedge } = mirror
      const t = f.t * defaults.drift
      ctx.translate(800 + 1600 * defaults.anchorX * Math.sin(t), 387 + 900 * defaults.anchorY * Math.cos(t))
      ctx.rotate(Math.sin(t * 0.83) * 0.16)
      wash(ctx, 0, 0, 918, 823, p.main, 0.13)
      for (let i = 0; i < defaults.folds; i++) {
        ctx.save()
        ctx.rotate((i + i % 2) * angle)
        if (i % 2) ctx.scale(1, -1)
        ctx.clip(wedge)
        fallback.print(ctx, Math.cos(t) * 33 + f.bass * 11, -12)
        ctx.restore()
      }
    },
    dispose() {
      pass?.dispose()
      mirror?.fallback.dispose()
      mirror = null
    },
  }
}
