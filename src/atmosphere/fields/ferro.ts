import { gpuPass } from '../gpu'
import { blend, TAU, tint, wash, type Palette } from '../painting'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  spokes: 13, amplitude: 0.176, base: 0.762, roughness: 0.19,
  damping: 0.33, polePitch: 8, steps: 48, radius: 223,
  occlusionDistance: 0.073, lightbox: 0.42,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, p.shade, 0.36),
    accent: blend(p.accent, p.ink, 0.08),
    light: blend(p.light, '#deecf3', 0.17),
    shade: blend(p.shade, '#090b0f', 0.53),
    ground: blend(p.ground, p.main, 0.054),
  }
}

const metal = `
float field(vec3 x) {
  vec3 n = normalize(x+vec3(.00001));
  float longitude = atan(n.y,n.x);
  float latitude = asin(clamp(n.z,-1.,1.));
  float rotation = clockData.x*.103;
  float stripe = cos(options.x*longitude+rotation+sin(latitude*5.-rotation*.79));
  float row = cos(latitude*${defaults.polePitch.toFixed(1)} + .71*sin(longitude*3.+rotation));
  float peaks = pow(max(0.,.5+.27*stripe+.23*row),3.2) * (1.-n.z*n.z);
  float scale = .44+bands.x*.74+clockData.z*.19;
  float crest = options.y * (peaks*1.52 + .13*sin(6.*latitude - rotation));
  return length(x) - options.z - crest*scale;
}
vec3 normalAt(vec3 p) {
  vec2 h = vec2(.003,0.);
  return normalize(vec3(
    field(p+h.xyy)-field(p-h.xyy),
    field(p+h.yxy)-field(p-h.yxy),
    field(p+h.yyx)-field(p-h.yyx)));
}
void main() {
  vec2 q = vec2((abs(uv.x-.5)-.364)*1.77778,uv.y-.463);
  q *= 3.61;
  q.y += .071*sin(clockData.x*.15 + 1.8*sign(uv.x-.5));
  if (length(q)>1.26) { frag = vec4(0.); return; }
  vec3 pos = vec3(q,1.11);
  float d = 1.;
  for (int i=0;i<${defaults.steps};i++) {
    d = field(pos);
    if (d < .002 || pos.z < -.35) break;
    pos.z -= d*.48;
  }
  if (d>.009 || pos.z<-.35) { frag = vec4(0.); return; }
  vec3 n = normalAt(pos);
  vec3 view = vec3(0.,0.,1.);
  vec3 reflected = reflect(-view,n);
  float fresnel = .07+.93*pow(1.-clamp(n.z,0.,1.),3.8);
  float softbox = pow(max(dot(reflected,normalize(vec3(-.81,-.66,.44))),0.),26.);
  float strip = exp(-abs(reflected.y+.46+reflected.x*.26)*48.)*smoothstep(-.4,.5,reflected.z);
  float rim = smoothstep(.09,.89,reflected.x);
  vec3 lamp = normalize(vec3(.27,-.8,.44));
  float key = max(dot(n,lamp),0.);
  // Probe the next spike along the light ray. Keep the cavity darker than the
  // mirror-polished surface even when the reflected strip passes through it.
  float probe = ${defaults.occlusionDistance};
  float open = smoothstep(.01,.95,field(pos+probe*lamp)/probe);
  float occlusion = mix(.48,1.,open);
  vec2 pane = abs(reflected.xy-vec2(.43,.24));
  float windowLight = (1.-smoothstep(.074,.117,pane.x))*
                      (1.-smoothstep(.27,.42,pane.y))*smoothstep(.12,.48,reflected.z);
  vec3 body = mix(shade,pigment,(.26+key*.55)*occlusion);
  vec3 color = mix(body,accent,clamp(.19*rim+fresnel*.6,0.,.89));
  float specular = softbox*.79+strip*(1.-options.w)+windowLight*${defaults.lightbox};
  color = mix(color,glint,clamp(specular*occlusion+fresnel*.24,0.,.965));
  frag = finishColor(color, .91*(1.-smoothstep(.002,.009,d)));
}
`

export function create(s: Studio): Renderer {
  const { ctx, p } = s
  const liquid = gpuPass(s, metal, [defaults.spokes, defaults.amplitude, defaults.base, defaults.roughness], { cap: 0.94 })
  const rim = new Float32Array(361)
  let field = 0.12
  return {
    draw(f) {
      field = f.jump ? f.bass : f.bass + (field - f.bass) * Math.exp(-f.dt / defaults.damping)
      for (const side of [-1, 1]) {
        wash(ctx, 800 + side * 582, 473, 327, 303, p.shade, 0.36)
        wash(ctx, 800 + side * 518, 314, 298, 280, p.accent, 0.19)
      }
      if (liquid?.draw(ctx, { ...f, bass: field })) return
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(800 + side * 583, 413 + Math.sin(f.t * 0.17 + side) * 13)
        ctx.rotate(side * Math.sin(f.t * 0.12) * 0.22)
        const gradient = ctx.createRadialGradient(-83, -92, 8, 0, 0, 255)
        gradient.addColorStop(0, p.light)
        gradient.addColorStop(0.12, p.accent)
        gradient.addColorStop(0.46, p.main)
        gradient.addColorStop(0.72, p.shade)
        gradient.addColorStop(1, p.accent)
        ctx.fillStyle = gradient
        ctx.lineWidth = 1.86
        for (let i = 0; i < rim.length; i++) {
          const a = i / 360 * TAU
          const tooth = (0.5 + 0.5 * Math.cos(a * defaults.spokes + 0.14 * f.t)) ** 3
          rim[i] = defaults.radius * (0.84 + tooth * defaults.amplitude * (0.67 + field))
        }
        for (let ring = 0; ring < 5; ring++) {
          ctx.beginPath()
          for (let i = 0; i < rim.length; i++) {
            const a = i / 360 * TAU
            const r = rim[i] * (1 - ring * 0.056)
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
          }
          ctx.closePath()
          if (!ring) ctx.fill()
          ctx.strokeStyle = tint(ring % 2 ? p.shade : p.light, 0.57 / (1 + ring))
          ctx.stroke()
        }
        ctx.restore()
      }
    },
    dispose() {
      liquid?.dispose()
      rim.fill(0)
      field = 0
    },
  }
}
