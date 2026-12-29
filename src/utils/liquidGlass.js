/**
 * iOS「液态玻璃」底栏渲染器（WebGL1）
 *
 * V6 重写要点：
 *  - 不再做「透明黑胶囊 + 一圈发光描边」；整条底栏和选中镜片都按有厚度的凸透镜处理：
 *    窄边强折射、镜片内部轻微放大、色散只留在边缘、高光收成 1~2px 的局部亮边；
 *  - 底栏颜色根据背后视频/画面的明暗自适应，不再用固定深色和假光带；
 *  - 手机端底栏在视频下方时，采样当前视频底部一条画面并镜像延伸到玻璃后面；
 *    平板端底栏压在视频上时，直接采样底栏背后的真实视频区域；
 *  - 不再做整帧视频 getImageData 取色；纹理降到低分辨率，更新由 30fps 循环节流；
 *  - 没有视频垫底（非视频页）时只输出一层很低透明度的自适应玻璃覆盖，配合 CSS
 *    backdrop-filter 做轻微霜化，让 DOM 内容保持可读。
 */

const VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const FRAG = `
precision highp float;

uniform vec2 uRes;          // 底栏 CSS 尺寸
uniform float uDpr;
uniform vec2 uLensCenter;   // 镜片中心（CSS x，y 固定为底栏中线）
uniform vec2 uLensSize;     // 镜片 CSS 宽高
uniform float uGlint;       // 0..1，高光横向位置
uniform float uEnergy;      // 0..1，拖动能量
uniform float uHasVideo;    // 1 = 底栏有真实视频纹理
uniform float uMirror;      // 1 = 底栏在视频下方，纹理按底边镜像延伸
uniform sampler2D uBackdrop;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec2 sdfNormal(vec2 p, vec2 b, float r, float eps) {
  vec2 g = vec2(
    sdRoundBox(p + vec2(eps, 0.0), b, r) - sdRoundBox(p - vec2(eps, 0.0), b, r),
    sdRoundBox(p + vec2(0.0, eps), b, r) - sdRoundBox(p - vec2(0.0, eps), b, r)
  );
  return normalize(g + vec2(1e-5));
}

vec2 mirroredUv(vec2 uv) {
  if (uMirror > 0.5) uv.y = 1.0 - uv.y;
  return clamp(uv, vec2(0.002), vec2(0.998));
}

vec3 sampleBackdrop(vec2 cssP) {
  vec2 uv = mirroredUv(cssP / uRes);
  vec3 c = texture2D(uBackdrop, uv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(lum), c, 1.07);
}

vec3 backdropAverage() {
  vec3 a = texture2D(uBackdrop, mirroredUv(vec2(0.14, 0.24))).rgb;
  vec3 b = texture2D(uBackdrop, mirroredUv(vec2(0.86, 0.24))).rgb;
  vec3 c = texture2D(uBackdrop, mirroredUv(vec2(0.22, 0.78))).rgb;
  vec3 d = texture2D(uBackdrop, mirroredUv(vec2(0.78, 0.78))).rgb;
  vec3 e = texture2D(uBackdrop, mirroredUv(vec2(0.50, 0.50))).rgb;
  return (a + b + c + d + e) * 0.2;
}

// 以 straight alpha 合成一层覆盖色，保持输出仍是 straight alpha
vec4 overlayOn(vec4 base, vec3 col, float a) {
  a = clamp(a, 0.0, 1.0);
  float outA = a + base.a * (1.0 - a);
  vec3 prem = col * a + base.rgb * base.a * (1.0 - a);
  return vec4(prem / max(outA, 1e-4), outA);
}

void main() {
  // 左上角为原点的 CSS 像素坐标
  vec2 p = vec2(gl_FragCoord.x / uDpr, (uRes.y * uDpr - gl_FragCoord.y) / uDpr);

  // 底栏胶囊
  float barR = uRes.y * 0.5 - 0.5;
  vec2 barCenter = uRes * 0.5;
  vec2 barHalf = uRes * 0.5 - vec2(0.85);
  float dBar = sdRoundBox(p - barCenter, barHalf, barR);
  float barMask = 1.0 - smoothstep(-0.85, 0.85, dBar);
  if (barMask <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec2 nBar = sdfNormal(p - barCenter, barHalf, barR, 0.75);
  float edgeBar = clamp(uRes.y * 0.105, 4.0, 7.0);
  float depthBar = clamp(-dBar / edgeBar, 0.0, 1.0);
  float rimBar = pow(1.0 - depthBar, 2.4);

  vec3 avg = vec3(0.22, 0.26, 0.36);
  float avgLum = 0.26;
  if (uHasVideo > 0.5) {
    avg = backdropAverage();
    avgLum = dot(avg, vec3(0.2126, 0.7152, 0.0722));
  }

  vec2 lightDir = normalize(vec2(-0.42, -0.91));
  vec2 bounceDir = normalize(vec2(0.42, 0.90));
  float fresBar = pow(1.0 - depthBar, 5.0);
  float topBar = pow(max(dot(nBar, lightDir), 0.0), 2.4) * fresBar;
  float bottomBar = pow(max(dot(nBar, bounceDir), 0.0), 3.0) * fresBar;

  // ---------- 底栏本体 ----------
  vec4 barOut;
  if (uHasVideo > 0.5) {
    // 底栏外沿轻微折射，只发生在窄窄的一圈
    float barShift = mix(3.0, 6.0, clamp(uEnergy, 0.0, 1.0)) * rimBar;
    vec3 bg = sampleBackdrop(p + nBar * barShift);
    float lum = dot(bg, vec3(0.2126, 0.7152, 0.0722));
    // 背景越亮，暗色 tint 越重，保证白色小字可读；背景暗则保持通透
    float tintA = mix(0.26, 0.66, smoothstep(0.20, 0.78, lum));
    vec3 tintCol = mix(vec3(0.020, 0.022, 0.032), avg * 0.42 + vec3(0.012), 0.50);
    vec3 col = mix(bg, tintCol, tintA);
    col *= 1.01;
    col += vec3(0.008, 0.009, 0.012);
    // 克制的边缘高光：偏上，不是一圈蓝白光带
    col += vec3(1.0, 0.99, 0.97) * topBar * 0.15;
    col += avg * bottomBar * 0.09;
    barOut = vec4(col, 0.94);
  } else {
    // 非视频页：只叠一层低透明度自适应暗玻璃，DOM 内容仍会透出来（配合 CSS 轻微霜化）
    float rimLift = clamp(topBar * 0.55 + bottomBar * 0.20, 0.0, 0.6);
    vec3 col = mix(vec3(0.035, 0.040, 0.055), vec3(0.86, 0.90, 1.0), rimLift * 0.65);
    float a = 0.30 + rimLift * 0.20;
    barOut = vec4(col, a);
  }

  // ---------- 选中镜片（凸透镜） ----------
  vec2 lc = vec2(uLensCenter.x, uRes.y * 0.5);
  vec2 lp = p - lc;
  vec2 lb = max(uLensSize * 0.5, vec2(1.0));
  float lr = min(lb.x, lb.y);
  float dLens = sdRoundBox(lp, lb, lr);
  float lensInside = 1.0 - smoothstep(-0.9, 0.9, dLens);
  vec2 nLens = sdfNormal(lp, lb, lr, 0.75);

  // 只有很窄的一圈做折射：边框越窄越像玻璃边，不会变成一圈软光晕
  float edgeLens = clamp(min(uLensSize.x, uLensSize.y) * 0.105, 3.6, 6.2);
  float depthLens = clamp(-dLens / edgeLens, 0.0, 1.0);
  float rimLens = pow(1.0 - depthLens, 2.35);
  float energy = clamp(uEnergy, 0.0, 1.0);

  // 镜片在底栏上的轻投影（只在镜片外侧）
  float dSh = sdRoundBox(lp - vec2(0.0, 2.6), lb, lr);
  float lensShadow = (1.0 - smoothstep(-1.0, 10.0, dSh)) * smoothstep(-0.5, 1.0, dLens);
  if (uHasVideo > 0.5) {
    barOut.rgb *= 1.0 - 0.18 * lensShadow;
  } else {
    barOut = overlayOn(barOut, vec3(0.0), lensShadow * 0.14);
  }

  vec2 lensLight = normalize(vec2(-0.38 + (uGlint - 0.5) * 0.55, -0.92));
  vec2 lensBounce = normalize(vec2(0.40, 0.90));
  float fresLens = pow(1.0 - depthLens, 4.5);
  float rimSpec = pow(max(dot(nLens, lensLight), 0.0), 3.1) * fresLens;
  float bounceSpec = pow(max(dot(nLens, lensBounce), 0.0), 4.0) * fresLens;

  // 随拖动偏移的细长高光，幅度克制
  vec2 gj = (lp - vec2((uGlint - 0.5) * lb.x * 1.35, -lb.y * 0.50)) / vec2(lb.x * 0.44, lb.y * 0.15);
  float glintSpec = exp(-dot(gj, gj) * 2.6) * (0.10 + 0.10 * energy);
  float topHair = smoothstep(0.72, 0.98, -nLens.y) * smoothstep(0.65, 0.98, 1.0 - depthLens);

  if (uHasVideo > 0.5) {
    // 凸透镜：边缘向外强折射 + 内部轻微朝中心收缩采样（内容被放大一点，出现厚度感）
    float bendStrength = mix(9.0, 13.5, energy);
    vec2 radial = lp / (length(lp) + 1e-4);
    vec2 magOff = -radial * min(lb.x, lb.y) * 0.06 * depthLens;
    vec2 shift = nLens * bendStrength * rimLens + magOff;
    // 色散只留在边缘一圈，幅度约 1px
    vec2 chroma = nLens * rimLens * mix(0.7, 1.35, energy);

    vec3 cR = sampleBackdrop(p + shift + chroma);
    vec3 cG = sampleBackdrop(p + shift);
    vec3 cB = sampleBackdrop(p + shift - chroma);
    vec3 refr = vec3(cR.r, cG.g, cB.b);

    // 镜片内部略透亮、略暖，体现玻璃厚度；但背景内容不能消失
    vec3 lensCol = refr * (1.02 + 0.045 * depthLens) + vec3(0.006, 0.007, 0.010) * depthLens;

    // 亮背景上给镜片加一点暗 tint，白字不飘；暗背景基本不加
    float lensLum = dot(lensCol, vec3(0.2126, 0.7152, 0.0722));
    float lensTint = mix(0.04, 0.38, smoothstep(0.50, 0.92, lensLum));
    lensCol = mix(lensCol, vec3(0.020, 0.022, 0.030), lensTint);

    vec3 rimColor = mix(vec3(1.0, 0.99, 0.98), avg * 1.15 + 0.18, 0.25);
    lensCol += rimColor * rimSpec * 0.30;
    lensCol += avg * bounceSpec * 0.11;
    lensCol += vec3(1.0) * glintSpec;
    lensCol += vec3(0.98, 0.99, 1.0) * topHair * 0.22;

    vec3 col = mix(barOut.rgb, lensCol, lensInside);
    float a = mix(barOut.a, 0.95, lensInside);
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * barMask);
    return;
  }

  // 非视频页：镜片只叠柔和提亮 + 很细的边光，DOM 仍然透得出来
  float bubbleAlpha = clamp(
    0.030 + rimLens * 0.18 + rimSpec * 0.46 + topHair * 0.20 + glintSpec * 0.35,
    0.0,
    0.55
  ) * lensInside;
  vec3 bubbleCol = vec3(0.90, 0.93, 1.0);
  vec4 outCol = overlayOn(barOut, bubbleCol, bubbleAlpha);
  gl_FragColor = vec4(outCol.rgb, clamp(outCol.a, 0.0, 1.0) * barMask);
}
`

function compileShader(gl, type, source) {
  const sh = gl.createShader(type)
  if (!sh) return null
  gl.shaderSource(sh, source)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('[liquid-glass] shader compile failed:', gl.getShaderInfoLog(sh))
    gl.deleteShader(sh)
    return null
  }
  return sh
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG)
  if (!vs || !fs) return null
  const p = gl.createProgram()
  if (!p) return null
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.warn('[liquid-glass] program link failed:', gl.getProgramInfoLog(p))
    gl.deleteProgram(p)
    return null
  }
  return p
}

function intersectRect(a, b) {
  const x0 = Math.max(a.x, b.x)
  const y0 = Math.max(a.y, b.y)
  const x1 = Math.min(a.x + a.w, b.x + b.w)
  const y1 = Math.min(a.y + a.h, b.y + b.h)
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }
}

function videoContentRect(video, box) {
  const vw = video.videoWidth || 0
  const vh = video.videoHeight || 0
  if (!vw || !vh || box.width <= 0 || box.height <= 0) return null
  let fit = 'contain'
  try { fit = getComputedStyle(video).objectFit || 'contain' } catch (_) {}
  const scale = fit === 'cover'
    ? Math.max(box.width / vw, box.height / vh)
    : (fit === 'fill' ? null : Math.min(box.width / vw, box.height / vh))
  let dw
  let dh
  if (fit === 'fill' || scale == null) {
    dw = box.width
    dh = box.height
  } else {
    dw = vw * scale
    dh = vh * scale
  }
  return {
    x: box.x + (box.width - dw) / 2,
    y: box.y + (box.height - dh) / 2,
    w: dw,
    h: dh
  }
}

function clampNum(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

export class LiquidGlassRenderer {
  constructor(canvas) {
    this.canvas = canvas
    this.ok = false
    this.gl = null
    this.program = null
    this.buffer = null
    this.texture = null
    this.uniforms = {}
    this.cssW = 0
    this.cssH = 0
    this.pixelW = 0
    this.pixelH = 0
    this.dpr = 1
    this.video = null
    this.barRect = null
    this.crop = null
    this.hasVideo = false
    this.mirror = false
    this.lastVideoTime = -1
    this.lastUploadAt = 0
    this.texReady = false
    this.videoBlocked = false
    this.cropCanvas = null
    this.cropCtx = null

    try {
      const gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false
      })
      if (!gl) return
      this.gl = gl
      this.program = createProgram(gl)
      if (!this.program) return

      const buf = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
      this.buffer = buf

      const tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      this.texture = tex

      const names = [
        'uRes', 'uDpr', 'uLensCenter', 'uLensSize', 'uGlint', 'uEnergy',
        'uHasVideo', 'uMirror', 'uBackdrop'
      ]
      const locs = {}
      for (const n of names) locs[n] = gl.getUniformLocation(this.program, n)
      this.uniforms = locs

      this.cropCanvas = document.createElement('canvas')
      this.cropCtx = this.cropCanvas.getContext('2d')
      this.ok = true
    } catch (err) {
      console.warn('[liquid-glass] WebGL init failed:', err)
      this.ok = false
    }
  }

  resize(cssW, cssH, dpr = window.devicePixelRatio || 1) {
    if (!this.ok) return false
    const w = Math.max(1, Math.round(cssW))
    const h = Math.max(1, Math.round(cssH))
    const d = Math.min(2, Math.max(1, Number(dpr) || 1))
    if (this.cssW === w && this.cssH === h && this.dpr === d) return true
    this.cssW = w
    this.cssH = h
    this.dpr = d
    this.pixelW = Math.max(1, Math.round(w * d))
    this.pixelH = Math.max(1, Math.round(h * d))
    this.canvas.width = this.pixelW
    this.canvas.height = this.pixelH
    if (this.cropCanvas) {
      // 视频纹理只按 CSS 尺寸降采样上传，避免每帧上传整块 DPR2 大图
      this.cropCanvas.width = clampNum(Math.round(w), 64, 512)
      this.cropCanvas.height = clampNum(Math.round(h), 32, 192)
    }
    this.texReady = false
    this.lastVideoTime = -1
    return true
  }

  clearVideo() {
    this.video = null
    this.crop = null
    this.hasVideo = false
    this.mirror = false
    this.lastVideoTime = -1
    this.texReady = false
  }

  /**
   * 指定底栏的实时视频背景：
   *  - 视频和底栏有重叠（平板 FULL 模式）：直接裁底栏背后的真实区域，mirror=false；
   *  - 视频在底栏上方结束（手机 TOP/SAFE 占位模式）：裁视频底部一条画面，
   *    由 shader 沿底边镜像延伸到玻璃后面，mirror=true，不改动视频布局。
   */
  setBackdrop(video, barRect, opts = {}) {
    if (!this.ok) return false
    this.barRect = barRect || null
    if (!video || this.videoBlocked || !barRect || video.readyState < 2 || !video.videoWidth || !video.videoHeight || video.error) {
      this.clearVideo()
      return false
    }
    let rect
    try { rect = video.getBoundingClientRect() } catch (_) { rect = null }
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      this.clearVideo()
      return false
    }
    // 视频必须真的出现在视口里
    if (rect.right <= 0 || rect.left >= window.innerWidth || rect.bottom <= 0 || rect.top >= window.innerHeight) {
      this.clearVideo()
      return false
    }
    // 统一用 { x, y, w, h }，避免把 DOMRect 的 width/height 当成 w/h 导致后续裁剪得到 NaN
    const box = { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
    let clip = box
    try {
      const slideEl = video.closest('.video-slide')
      if (slideEl) {
        const sr = slideEl.getBoundingClientRect()
        if (sr.width > 0 && sr.height > 0) {
          const clipped = intersectRect(box, { x: sr.left, y: sr.top, w: sr.width, h: sr.height })
          if (clipped.w > 2 && clipped.h > 2) clip = clipped
        }
      }
    } catch (_) {}
    const content = videoContentRect(video, rect)
    if (!content) {
      this.clearVideo()
      return false
    }
    const visible = intersectRect(content, clip)
    if (visible.w <= 2 || visible.h <= 2) {
      this.clearVideo()
      return false
    }
    const viewport = { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }
    const vis = intersectRect(visible, viewport)
    if (vis.w <= 2 || vis.h <= 2) {
      this.clearVideo()
      return false
    }
    const vw = video.videoWidth
    const vh = video.videoHeight
    const bar = { x: barRect.left, y: barRect.top, w: barRect.width, h: barRect.height }
    const inter = intersectRect(vis, bar)

    let mirror = false
    let sx, sy, sw, sh, dx, dy, dw, dh
    if (inter.w > 2 && inter.h > 2) {
      // 直接重叠：取底栏背后的真实画面
      mirror = false
      sx = ((inter.x - content.x) / content.w) * vw
      sy = ((inter.y - content.y) / content.h) * vh
      sw = (inter.w / content.w) * vw
      sh = (inter.h / content.h) * vh
      dx = inter.x - bar.x
      dy = inter.y - bar.y
      dw = inter.w
      dh = inter.h
    } else if (opts.mirror) {
      // 视频在底栏上方：取视频底部一条画面，shader 里做镜像延伸
      mirror = true
      const bandCssH = Math.max(8, Math.min(bar.h + 10, vis.h))
      const bandBottom = vis.y + vis.h
      const bandTop = bandBottom - bandCssH
      const x0 = Math.max(bar.x, vis.x)
      const x1 = Math.min(bar.x + bar.w, vis.x + vis.w)
      if (x1 - x0 <= 2) {
        this.clearVideo()
        return false
      }
      sx = ((x0 - content.x) / content.w) * vw
      sy = ((bandTop - content.y) / content.h) * vh
      sw = ((x1 - x0) / content.w) * vw
      sh = (bandCssH / content.h) * vh
      dx = 0
      dy = 0
      dw = bar.w
      dh = bar.h
    } else {
      this.clearVideo()
      return false
    }

    const nextCrop = {
      sx: clampNum(sx, 0, vw),
      sy: clampNum(sy, 0, vh),
      sw: clampNum(sw, 0, vw),
      sh: clampNum(sh, 0, vh),
      dx,
      dy,
      dw,
      dh
    }
    const prev = this.crop
    const cropChanged = !prev ||
      Math.abs(prev.sx - nextCrop.sx) > 0.5 ||
      Math.abs(prev.sy - nextCrop.sy) > 0.5 ||
      Math.abs(prev.sw - nextCrop.sw) > 0.5 ||
      Math.abs(prev.sh - nextCrop.sh) > 0.5 ||
      Math.abs(prev.dx - nextCrop.dx) > 0.5 ||
      Math.abs(prev.dy - nextCrop.dy) > 0.5 ||
      Math.abs(prev.dw - nextCrop.dw) > 0.5 ||
      Math.abs(prev.dh - nextCrop.dh) > 0.5 ||
      prev.mirror !== mirror
    if (this.video !== video || cropChanged) {
      this.lastVideoTime = -1
      this.texReady = false
    }
    this.crop = { ...nextCrop, mirror }
    this.video = video
    this.mirror = mirror
    this.hasVideo = true
    return true
  }

  uploadVideoCrop() {
    const gl = this.gl
    const v = this.video
    const crop = this.crop
    const ctx = this.cropCtx
    const cv = this.cropCanvas
    if (!gl || !v || !crop || !ctx || !cv || !this.cssW || !this.cssH) return false
    try {
      const sxScale = cv.width / this.cssW
      const syScale = cv.height / this.cssH
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = '#05060a'
      ctx.fillRect(0, 0, cv.width, cv.height)
      ctx.drawImage(
        v,
        crop.sx, crop.sy, crop.sw, crop.sh,
        crop.dx * sxScale, crop.dy * syScale, crop.dw * sxScale, crop.dh * syScale
      )
      gl.bindTexture(gl.TEXTURE_2D, this.texture)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv)
      this.lastVideoTime = v.currentTime
      this.texReady = true
      return true
    } catch (_) {
      // 跨域视频未放行 CORS 时降级到非视频玻璃，不抛错
      this.videoBlocked = true
      this.clearVideo()
      return false
    }
  }

  render(state) {
    if (!this.ok) return false
    const gl = this.gl
    if (!gl || gl.isContextLost()) return false
    if (!this.cssW || !this.cssH || !this.pixelW || !this.pixelH) return false

    gl.viewport(0, 0, this.pixelW, this.pixelH)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    let hasVideo = false
    if (this.hasVideo && this.video && this.video.readyState >= 2 && this.video.videoWidth > 0 && this.crop) {
      const t = this.video.currentTime
      const now = performance.now()
      if (!this.texReady || (t !== this.lastVideoTime && now - this.lastUploadAt >= 31)) {
        if (this.uploadVideoCrop()) this.lastUploadAt = now
      }
      hasVideo = this.hasVideo && this.texReady
    }

    gl.useProgram(this.program)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    const posLoc = gl.getAttribLocation(this.program, 'aPos')
    gl.enableVertexAttribArray(posLoc)
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.uniform1i(this.uniforms.uBackdrop, 0)
    gl.uniform2f(this.uniforms.uRes, this.cssW, this.cssH)
    gl.uniform1f(this.uniforms.uDpr, this.dpr)
    gl.uniform2f(this.uniforms.uLensCenter, Number(state?.center) || 0, this.cssH * 0.5)
    gl.uniform2f(this.uniforms.uLensSize, Math.max(1, Number(state?.width) || 54), Math.max(1, Number(state?.height) || 46))
    gl.uniform1f(this.uniforms.uGlint, Math.max(0, Math.min(1, (Number(state?.glintX) || 50) / 100)))
    gl.uniform1f(this.uniforms.uEnergy, Math.max(0, Math.min(1, Number(state?.energy) || 0)))
    gl.uniform1f(this.uniforms.uHasVideo, hasVideo ? 1 : 0)
    gl.uniform1f(this.uniforms.uMirror, this.mirror ? 1 : 0)

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return true
  }

  destroy() {
    if (this.gl) {
      try {
        if (this.texture) this.gl.deleteTexture(this.texture)
        if (this.buffer) this.gl.deleteBuffer(this.buffer)
        if (this.program) this.gl.deleteProgram(this.program)
      } catch (_) {}
    }
    this.ok = false
    this.gl = null
    this.program = null
    this.buffer = null
    this.texture = null
    this.video = null
    this.crop = null
    this.cropCanvas = null
    this.cropCtx = null
  }
}

export function dprForGlass() {
  return Math.min(2, Math.max(1, Number(window.devicePixelRatio) || 1))
}