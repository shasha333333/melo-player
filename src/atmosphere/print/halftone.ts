import { blend, clamp, random, TAU, tint, wash, type Palette } from '../painting'
import { gpuPass } from '../gpu'
import { sampleArt } from '../surfaces'
import type { Renderer, Studio } from '../studio'

export const resources = { cover: true }

export const defaults = {
  cells: 47, pitch: 11.1, dotGrowth: 0.23, chromaticOffset: 2.7,
  shadowClip: 0.115, highlightClip: 0.88, negativeSize: 510, lensPeriod: 0.20,
}

export function mapPalette(p: Palette): Palette {
  return {
    ...p,
    main: blend(p.main, '#407f91', 0.19),
    accent: blend(p.accent, '#b3585a', 0.17),
    light: blend(p.light, '#fffff3', 0.15),
    shade: blend(p.shade, '#000000', 0.8),
    ground: blend(p.ground, p.main, 0.06),
  }
}

// Sample the negative at cell centres. Compute spot area in print space, then
// separate the two colour runs without raising the floor of the black channel.
const negative = `
float dotInk(vec2 d, float r, float aa) {
  return 1.-smoothstep(r-aa, r+aa, length(d));
}
float radiusAt(vec2 centre, float value) {
  float shine = smoothstep(options.w-.05,options.w,value);
  float wave = sin(clockData.x*.44+centre.x*.116+centre.y*.087);
  return mix(.16+.40*sqrt(max(0.,1.-value)),.299,shine)*
    (1.+${defaults.dotGrowth.toFixed(2)}*(wave*.32+bands.z*.47));
}
// Register each separation against its own shifted lattice. Sampling the key
// plate's cell here would shear a dot whenever it crosses a neighbouring cell.
float offsetInk(vec2 xy, float radiusScale, float aa) {
  vec2 cell = floor(xy+.5);
  float value = luma(imageAt(cell/${defaults.cells.toFixed(1)}+.5));
  float density = smoothstep(options.z,options.z+.063,value)*
                  (1.-smoothstep(options.w-.05,options.w,value));
  return dotInk(xy-cell,radiusAt(cell,value)*radiusScale,aa)*density;
}
void main() {
  float side = uv.x < .5 ? -1. : 1.;
  vec2 q = uv*vec2(1600.,900.) - vec2(800.+622.*side,side<0.?451.:408.);
  float theta = side*PI/18.;
  float t = clockData.x;
  float zoom = 1.+sin(t*${defaults.lensPeriod.toFixed(2)})*.037+.018*bands.x;
  q = mat2(cos(theta), -sin(theta), sin(theta), cos(theta))*q/zoom;
  float border = max(abs(q.x),abs(q.y));
  if (border>258.) { frag = vec4(0.); return; }
  float pitch = options.x;
  vec2 centre = floor(q/pitch+.5);
  vec2 uvPrint = centre/${defaults.cells.toFixed(1)}+.5;
  vec2 d = q/pitch-centre;
  vec3 source = imageAt(uvPrint);
  float value = luma(source);
  float warm = source.r-source.b;
  float black = 1.-smoothstep(options.z,options.z+.063,value);
  float shine = smoothstep(options.w-.05,options.w,value);
  float radius = radiusAt(centre,value);
  float aa = .73*1600./resolution.x/pitch;
  vec2 split = vec2(side*options.y*(.73+.64*bands.z),1.)/pitch;
  float key = dotInk(d,radius,aa);
  float red = offsetInk(q/pitch-split,.985,aa);
  float blue = offsetInk(q/pitch+split,.96,aa);
  vec3 base = mix(ground,glint,.32);
  vec3 ink = mix(pigment,accent,smoothstep(-.17,.21,warm));
  ink = mix(shade,ink,smoothstep(.12,.35,value));
  ink = mix(ink,glint,shine);
  float colour = (1.-black)*(1.-shine);
  base = mix(base,accent,red*colour*.52);
  base = mix(base,pigment,blue*colour*.47);
  vec3 printColor = mix(base,ink,key*.93);
  printColor = mix(printColor,vec3(0.),key*black);
  float paper = 1.-smoothstep(237.,240.,border);
  float line = (1.-smoothstep(.52,1.68,abs(border-247.)))*.57;
  float density = .41 + .51*max(key,max(red,blue)*colour);
  frag = finishColor(mix(printColor,pigment,line),paper*density+line);
}
`

interface Cell {
  x: number
  y: number
  value: number
  separation: number
  phase: number
  tone: number
}

function exposeDots(s: Studio, n: number, pitch: number) {
  const { p } = s
  const image = sampleArt(s.cover, n)
  const rnd = random(p.seed + 82)
  const dots: Cell[] = []
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const k = (row * n + col) * 4
      const x = (col + 0.5 - n / 2) * pitch
      const y = (row + 0.5 - n / 2) * pitch
      const coverage = image !== null && image[k + 3] > 70
      const value = coverage
        ? (image[k] * 0.265 + image[k + 1] * 0.65 + image[k + 2] * 0.085) / 255
        : clamp(0.55 + 0.34 * Math.sin((x - y) / 82) - 0.17 * Math.cos(y / 27) + rnd() * 0.04)
      const channel = coverage ? (image[k] - image[k + 2]) / 255 : Math.sin((x + y) / 77)
      const tone = value < defaults.shadowClip ? 0 : value < 0.28 ? 1 :
        value > defaults.highlightClip ? 4 : channel > 0.06 ? 3 : 2
      dots.push({ x, y, value, tone, phase: x / 96 + y / 128, separation: channel > 0 ? 5 : 6 })
    }
  }
  return dots
}

export function create(s: Studio): Renderer {
  const { ctx, p, low } = s
  const pass = gpuPass(s, negative, [
    defaults.pitch, defaults.chromaticOffset, defaults.shadowClip, defaults.highlightClip,
  ], { texture: true, cap: 1.65 })
  const n = low ? 26 : defaults.cells
  const pitch = low ? defaults.negativeSize / n : defaults.pitch
  let dots: Cell[] | null = null
  const inks = ['#000000', p.shade, p.main, p.accent, p.light]
  return {
    draw(f) {
      if (pass?.draw(ctx, f)) return
      dots ??= exposeDots(s, n, pitch)
      const fields = Array.from({ length: 7 }, () => new Path2D())
      for (const { x, y, value, tone, phase, separation } of dots) {
        const wave = Math.sin(f.t * 0.44 + phase)
        const size = 0.16 + Math.sqrt(1 - value) * 0.4
        const r = pitch * (tone === 4 ? 0.30 : size) *
          (1 + defaults.dotGrowth * (wave * 0.32 + f.high * 0.47))
        fields[tone].moveTo(x + r, y)
        fields[tone].arc(x, y, r, 0, TAU)
        if (!low && tone > 1 && tone < 4) {
          fields[separation].moveTo(x + r, y)
          fields[separation].arc(x, y, r, 0, TAU)
        }
      }
      const z = 1 + Math.sin(f.t * defaults.lensPeriod) * 0.037 + 0.018 * f.bass
      const shift = defaults.chromaticOffset * (0.73 + f.high * 0.64)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(800 + side * 622, side < 0 ? 451 : 408)
        ctx.rotate(side * Math.PI / 18)
        ctx.scale(z, z)
        wash(ctx, 0, 0, 387, 389, p.shade, 0.19)
        ctx.beginPath()
        ctx.roundRect(-239, -239, 478, 478, 2.5)
        ctx.clip()
        ctx.fillStyle = tint(p.light, p.dark ? 0.09 : 0.49)
        ctx.fillRect(-243, -243, 486, 486)
        if (!low) {
          for (const [i, color] of [p.accent, p.main].entries()) {
            ctx.save()
            ctx.translate((i ? -1 : 1) * side * shift, 1)
            ctx.fillStyle = tint(color, 0.43)
            ctx.fill(fields[5 + i])
            ctx.restore()
          }
        }
        inks.forEach((color, i) => {
          ctx.fillStyle = i === 0 ? color : tint(color, i === 4 ? 0.98 : 0.87)
          ctx.fill(fields[i])
        })
        ctx.restore()
      }
    },
    dispose() {
      pass?.dispose()
      dots = null
      inks.length = 0
    },
  }
}
