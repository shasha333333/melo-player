import { gpuPass } from '../gpu'
import { blend, random, tint, wash, type Palette } from '../painting'
import { Plate } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const defaults = {
  sheets: 4, height: 0.36, warp: 0.113, radiance: 0.58, drift: 0.097,
  filamentPitch: 3.6, softness: 0.027, diffuseDrift: 0.071,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#71a69a', 0.19),
    accent: blend(p.accent, '#787ea8', 0.19),
    light: blend(p.light, p.main, 0.3),
    shade: blend(p.shade, '#111f2f', 0.33),
    ground: blend(p.ground, p.main, 0.044),
  }
}

const curtain = `
void main() {
  float t = clockData.x * options.w;
  float x = uv.x*1.78 + seed + .13*clockData.y;
  float y = uv.y;
  vec3 radiance = vec3(0.);
  float energy = 0.;
  for (int i=0; i<${defaults.sheets}; i++) {
    float k = float(i);
    float u = x + .18*k + .043*sin(t*.73 + k + y*2.6);
    float fold = noise(vec2(u*8.3-t*.64, .24*t+k))-.5;
    float foot = .56 + options.y*sin(6.2*u+1.2*t) + fold*.22
      + .062*sin(14.*u-.5*t) + (k-1.5)*.068 + .022*bands.x;
    float d = foot-y;
    float h = options.x*(.74+.44*noise(vec2(4.*u+t*.64,k)));
    float column = exp(-max(d,0.)/h*1.72)*smoothstep(-.045,.064,d);
    float hem = exp(-abs(d)*1.215/${defaults.softness});
    float ray = .8*noise(vec2(188.*u+fold*6.,k+t*.43))+
      .2*noise(vec2(u*428.+k,t*.32));
    float streak = .35+.65*ray*ray;
    float density = (column*streak + hem*.18) * (.45+noise(vec2(u*6.,k*2.+t*.29)));
    vec3 dye = mix(pigment,accent,smoothstep(-.11,.34,d+.084*sin(u*7.)));
    radiance += density*mix(dye,glint,.08*hem);
    energy += density;
  }
  float envelope = 1.-exp(-energy*options.z*(1.25+.33*bands.x));
  vec3 tint = radiance/max(energy,.001);
  float fade = .49+.51*smoothstep(.10,.44,abs(uv.x-.5));
  frag = finishColor(mix(shade,tint,.92),envelope*fade);
}
`

export function create(s: Studio): Renderer {
  const { ctx, p } = s
  const pass = gpuPass(s, curtain, [defaults.height, defaults.warp, defaults.radiance, defaults.drift], { cap: 1.17 })
  const cloth: Plate[] = []
  function curtainPlate(layer: number) {
    const rnd = random(p.seed + layer * 5)
    const plate = new Plate(1940, 900, 0.61)
    const c = plate.ctx
    for (let x = 0; x < 1940; x += defaults.filamentPitch) {
      const u = x / 230 + layer * 0.75
      const floor = 450 + Math.sin(u) * 121 + Math.sin(u * 2.8) * 54 + 22 * Math.sin(u * 5.2)
      const h = 221 + rnd() * 123 + Math.cos(u) * 91
      const stop = c.createLinearGradient(x, floor - h, x, floor + 28)
      stop.addColorStop(0, tint(p.accent, 0))
      stop.addColorStop(0.52, tint(p.accent, 0.09 + rnd() * 0.09))
      stop.addColorStop(0.89, tint(layer ? p.accent : p.main, 0.29 + rnd() * 0.11))
      stop.addColorStop(1, tint(p.main, 0))
      c.fillStyle = stop
      c.fillRect(x, floor - h, 4.38, h + 28)
    }
    return plate
  }
  return {
    draw(f) {
      const phase = f.t * defaults.diffuseDrift
      const glow = 0.13 * f.bass + 0.048 * f.level
      const sway = 0.74 + 0.23 * f.bass
      wash(ctx, 157 + Math.sin(phase) * 176 * sway, 421 + Math.cos(phase * 0.87) * 116,
        595 + f.bass * 49, 624, p.main, 0.19 + glow, -0.31)
      wash(ctx, 1421 - Math.cos(phase * 0.75) * 163 * sway, 316 + Math.sin(phase * 1.2) * 107,
        607, 537 + f.bass * 73, p.accent, 0.22 + glow, 0.4)
      if (!s.low) wash(ctx, 695 + 385 * Math.cos(phase * 0.63), 52,
        937, 421, p.main, 0.09 + 0.08 * f.chorus, 0.18 * Math.sin(phase))
      if (pass?.draw(ctx, f)) return
      if (!cloth.length) cloth.push(curtainPlate(0), curtainPlate(1))
      for (const [i, strip] of cloth.entries()) {
        const x = 139 * Math.sin(f.t * defaults.drift * (1 + i * 0.29) + i)
        const y = 46 * Math.cos(f.t * 0.15 + i) + 19 * f.bass
        strip.print(ctx, -170 + x, y - 27)
      }
    },
    dispose() {
      pass?.dispose()
      for (const plate of cloth) plate.dispose()
      cloth.length = 0
    },
  }
}
