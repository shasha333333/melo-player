import { trackAllocation } from './rendererSetup'
import type { Brush } from './painting'
import { drawCover, Plate } from './surfaces'
import type { Frame, Studio } from './studio'

const vertexSource = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  uv = vec2(p.x + 1.0, 1.0 - p.y) * .5;
  gl_Position = vec4(p, 0., 1.);
}`

const common = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 frag;
uniform vec2 resolution;
uniform vec4 clockData; // time, progress, impact, sustained energy
uniform vec4 bands;     // bass, mid, treble, RMS envelope
uniform vec4 options;
uniform vec3 pigment, accent, glint, shade, ground;
uniform sampler2D art;
uniform bool hasArt;
uniform float seed;
const float PI = 3.14159265;
const float TAU = 6.28318531;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973) + seed);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
             mix(hash(cell+vec2(0,1)),hash(cell+vec2(1,1)),f.x), f.y);
}
vec3 imageAt(vec2 p) {
  p = clamp(p,vec2(.001),vec2(.999));
  if (hasArt) {
    vec4 texel = texture(art,p);
    return mix(ground, texel.rgb, texel.a);
  }
  float v = smoothstep(.08,.89,.5+.27*sin(p.x*9.+p.y*3.)+.24*cos(p.y*7.));
  return mix(mix(shade, pigment, v), mix(accent, glint, v), noise(p*3.));
}
float luma(vec3 c) { return dot(c,vec3(.2126,.7152,.0722)); }
vec4 finishColor(vec3 color, float alpha) {
  float d = (hash(gl_FragCoord.xy)-.5)/255.;
  return vec4(clamp(color+d,0.,1.),clamp(alpha,0.,1.));
}
`

export interface GpuPass {
  draw(ctx: Brush, f: Frame): boolean
  dispose(): void
}

/** Each pass owns its program, texture and context. The mode chooses its own Canvas path on failure. */
export function gpuPass(
  s: Studio, fragment: string, options: [number, number, number, number],
  spec: { width?: number; height?: number; cap?: number; texture?: boolean } = {},
): GpuPass | null {
  if (s.low) return null
  const width = spec.width ?? 1600
  const height = spec.height ?? 900
  const canvas = document.createElement('canvas')
  const density = Math.min(spec.cap ?? 1.4, s.scale)
  canvas.width = Math.round(width * density)
  canvas.height = Math.round(height * density)
  const gl = canvas.getContext('webgl2', {
    alpha: true, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power',
  })
  if (!gl) {
    canvas.width = canvas.height = 0
    return null
  }
  const shaders: WebGLShader[] = []
  let program: WebGLProgram | null = null
  let tex: WebGLTexture | null = null
  let closed = false
  function dispose() {
    if (closed || !gl) return
    closed = true
    canvas.removeEventListener('webglcontextlost', dispose)
    if (!gl.isContextLost()) {
      gl.useProgram(null)
      gl.deleteTexture(tex)
      gl.deleteProgram(program)
      shaders.forEach((shader) => gl.deleteShader(shader))
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    shaders.length = 0
    canvas.width = canvas.height = 0
  }
  // A restored GL context has no program or textures. Retire the lost pass and
  // keep the mode-specific Canvas rendering path until the next normal rebuild.
  try {
    canvas.addEventListener('webglcontextlost', dispose, { once: true })
    program = gl.createProgram()
    tex = gl.createTexture()
    if (!program || !tex) throw new Error('No GL program')
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, common + fragment]] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error('No GL shader')
      shaders.push(shader)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'GL compile')
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('GL link')
    gl.useProgram(program)
    const linkedProgram = program
    const u = (name: string) => gl.getUniformLocation(linkedProgram, name)
    const palette = { pigment: s.p.main, accent: s.p.accent, glint: s.p.light, shade: s.p.shade, ground: s.p.ground }
    for (const [name, color] of Object.entries(palette)) {
      const rgb = parseInt(color.slice(1), 16)
      gl.uniform3f(u(name), ((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255)
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(u('resolution'), canvas.width, canvas.height)
    gl.uniform4fv(u('options'), options)
    gl.uniform1f(u('seed'), (s.p.seed % 8191) / 8191)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (spec.texture && s.cover?.naturalWidth) {
      const edge = Math.max(256, Math.min(1024, Math.ceil(512 * s.scale)))
      const plate = new Plate(edge, edge)
      try {
        plate.ctx.imageSmoothingQuality = 'high'
        drawCover(plate.ctx, s.cover, 0, 0, edge)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas)
      } finally {
        plate.dispose()
      }
      gl.uniform1i(u('hasArt'), 1)
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      gl.uniform1i(u('hasArt'), 0)
    }
    gl.uniform1i(u('art'), 0)
    const clock = u('clockData')
    const bands = u('bands')
    trackAllocation({ dispose })
    return {
      draw(ctx, f) {
        if (closed) return false
        if (gl.isContextLost()) { dispose(); return false }
        gl.uniform4f(clock, f.t, f.progress, f.impact, f.chorus)
        gl.uniform4f(bands, f.bass, f.mid, f.high, f.level)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        ctx.drawImage(canvas, 0, 0, width, height)
        return true
      },
      dispose,
    }
  } catch {
    dispose()
    return null
  }
}
