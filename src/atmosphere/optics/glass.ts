import { gpuPass } from '../gpu'
import { blend, ellipse, tint, wash, type Palette } from '../painting'
import { coverSurface, drawCover, Plate } from '../surfaces'
import type { Frame, Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  index: 1.333, dispersion: 0.026, magnification: 0.034, depth: 0.093,
  waveCount: 5, rings: 21, caustics: 0.45,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#85b2b4', 0.16),
    accent: blend(p.accent, '#7a91b1', 0.12),
    light: blend(p.light, '#f0fafa', 0.28),
    shade: blend(p.shade, '#0c282f', 0.18),
    ground: blend(p.ground, p.accent, 0.05),
  }
}

// Project the refracted wave normals to a tank floor. High intensity appears where
// the ray map folds and its 2x2 Jacobian becomes small.
const caustic = `
void main() {
  float t = clockData.x*.32;
  vec2 q = (uv-vec2(.5,.431))*vec2(1.77778,1.);
  float eta = options.x + options.y * (bands.y*.6+bands.z*.4);
  vec2 wave = vec2(0.);
  mat2 jac = mat2(1.);
  vec2 ray = q;
  for (int i=0;i<${defaults.waveCount};i++) {
    float k = float(i);
    float theta = k*2.4 + .29*sin(t*.33+k+seed);
    vec2 dir = vec2(cos(theta),sin(theta));
    float frequency = 12.+k*5.6;
    float phase = dot(q,dir)*frequency + t*(1.+.22*k)+seed*6.;
    float amplitude = options.z*(eta-1.)/(1.+.35*k);
    wave += dir*amplitude*cos(phase);
    jac -= outerProduct(dir,dir)*(frequency*amplitude*sin(phase));
  }
  ray += wave;
  float flux = abs(determinant(jac));
  float ridge = exp(-flux*7.6);
  float glow = .4/(.57+flux);
  vec2 lens = ray * vec2(1.45,1.92);
  float r = length(lens);
  float lip = exp(-abs(r-.957)*128.) + .47*exp(-abs(r-.9)*46.);
  float shadeEdge = exp(-abs(r-1.06)*39.);
  vec3 base = mix(pigment,accent,smoothstep(-.69,.68,ray.x+.17*sin(t)));
  base = mix(base,shade,shadeEdge*.51 + .12);
  float fresnel = .34+.48*abs(dot(normalize(lens+vec2(.0001)),normalize(vec2(-.6,.9))));
  float caustic = options.w*(ridge*.91 + glow*.55);
  base = mix(base,glint,clamp(caustic + lip*fresnel,0.,.89));
  float veil = smoothstep(.19,.54,abs(q.x));
  frag = finishColor(base,veil*(.29 + caustic*.65 + lip*.52 + shadeEdge*.19));
}
`

// Use continuous radial optical power on the small cover. The flat rim meets
// the original pixels exactly. Only the central few percent of scale is displaced.
const frontGlass = `
void main() {
  float t = clockData.x;
  vec2 centre = vec2(.5+(clockData.y-.5)*.0275, .5+sin(t*.23)*.01);
  vec2 q = uv-centre;
  float r2 = dot(q,q)*3.9;
  float rim = 1.-smoothstep(.22,1.,r2);
  float gain = options.x*(.76+bands.y*.14+bands.z*.10);
  float eta = options.y + options.z*(bands.y*.6+bands.z*.4);
  float sag = max(0.,1.-r2);
  float wave = sin(dot(q,vec2(11.,16.))+.36*t)*cos(dot(q,vec2(-16.,5.))-.27*t);
  float power = gain*(.26+.74*sag) + .0024*(eta-1.)*wave;
  vec2 st = centre+q/(1.+power*rim);
  vec4 sampleColor = texture(art,st);
  float grazing = smoothstep(.18,.52,r2)*(1.-smoothstep(.52,.87,r2));
  float glintWeight = grazing*.033*clamp(.5+dot(q,vec2(-1.2,-1.3)),0.,1.);
  vec3 color = mix(sampleColor.rgb,glint,glintWeight);
  frag = finishColor(color, sampleColor.a*rim);
}
`

function coat(s: Studio) {
  const lens = coverSurface(s)
  if (!lens || !s.cover) return null
  const pass = gpuPass(s, frontGlass, [
    defaults.magnification, defaults.index, defaults.dispersion, 0,
  ], { width: 400, height: 400, cap: 2.4, texture: true })
  const image = s.cover
  let source: Plate | null = null
  const rings = s.low ? 1 : defaults.rings
  return {
    render(f: Frame) {
      const c = lens.ctx
      c.clearRect(0, 0, 400, 400)
      if (pass?.draw(c, f)) return
      if (!source) {
        source = new Plate(400, 400, Math.min(2.4, s.scale))
        drawCover(source.ctx, image, 0, 0, 400)
      }
      const amount = defaults.magnification * (0.76 + f.mid * 0.14 + f.high * 0.10)
      const cx = 200 + (f.progress - 0.5) * 11
      const cy = 200 + Math.sin(f.t * 0.23) * 4
      // Clip concentric annuli, varying optical power radially while retaining a flat outer rim.
      for (let i = rings; i > 0; i--) {
        const fraction = i / rings
        const radius = 292 * fraction
        const z = 1 + amount * (rings === 1 ? 0.6 : 1 - fraction * fraction)
        c.save()
        c.beginPath()
        c.arc(cx, cy, radius + 0.32, 0, Math.PI * 2)
        if (i > 1) c.arc(cx, cy, radius - 292 / rings, 0, Math.PI * 2, true)
        c.clip('evenodd')
        source.print(c, cx * (1 - z), cy * (1 - z), 400 * z, 400 * z)
        c.restore()
      }
    },
    close() {
      lens.dispose()
      pass?.dispose()
      source?.dispose()
      source = null
    },
  }
}

export function create(s: Studio): Renderer {
  const { ctx, p } = s
  const water = gpuPass(s, caustic, [defaults.index, defaults.dispersion, defaults.depth, defaults.caustics])
  const front = coat(s)
  return {
    draw(f) {
      const rendered = water?.draw(ctx, f)
      if (!rendered) {
        for (const side of [-1, 1]) {
          const x = 800 + 633 * side
          wash(ctx, x, 412, 504, 593, side < 0 ? p.main : p.accent, 0.39)
          for (let i = 0; i < 17; i++) {
            const k = i * 0.38 + f.t * 0.23
            const r = 36 + i * 18 + Math.sin(k * 1.3) * 11
            ctx.strokeStyle = tint(i % 3 ? p.accent : p.light, 0.31)
            ctx.lineWidth = 1.04 + f.mid * 1.8
            ellipse(ctx, x + 51 * Math.cos(k), 397 + 80 * Math.sin(k), r, r * 0.57, -0.46)
            ctx.stroke()
          }
        }
      }
      front?.render(f)
    },
    dispose() {
      front?.close()
      water?.dispose()
    },
  }
}
