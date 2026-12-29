/**
 * 点赞按钮物理弹簧反馈（单自由度质量-弹簧-阻尼系统，mass = 1）
 * 刚度 k = 320，阻尼 c = 11 → 欠阻尼，先冲过头再回弹并自然收敛。
 * 使用 Web Animations API 直接写 compositor transform，按下瞬间即启动，不依赖接口返回。
 */
const STIFFNESS = 320
const DAMPING = 11
const AMPLITUDE = 0.34
const DURATION = 760

let cachedFrames = null

function buildFrames() {
  if (cachedFrames) return cachedFrames
  const w0 = Math.sqrt(STIFFNESS)
  const zeta = DAMPING / (2 * Math.sqrt(STIFFNESS))
  const wd = w0 * Math.sqrt(Math.max(0, 1 - zeta * zeta))
  const steps = 56
  const frames = []
  for (let i = 0; i <= steps; i++) {
    const t = (DURATION * i) / steps / 1000
    const decay = Math.exp(-zeta * w0 * t)
    const scale = 1 + AMPLITUDE * decay * Math.sin(wd * t)
    frames.push({ transform: `scale(${scale.toFixed(4)})` })
  }
  cachedFrames = frames
  return frames
}

export function playSpringPop(el) {
  if (!el || typeof el.animate !== 'function') return
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  try {
    if (typeof el.getAnimations === 'function') {
      el.getAnimations().forEach((a) => a.cancel())
    }
    const frames = buildFrames()
    const anim = el.animate(frames, {
      duration: DURATION,
      easing: 'linear',
      fill: 'none'
    })
    if (anim && anim.finished && anim.finished.catch) anim.finished.catch(() => {})
  } catch (_) {}
}

export const SPRING_POP = { stiffness: STIFFNESS, damping: DAMPING, duration: DURATION }