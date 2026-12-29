/**
 * 竖屏视频自适应布局规则（参考华为「全屏短视频缩放和沉浸」）
 *
 * 布局场景层：按 app-frame 窗口宽高比 x = 宽 / 高
 *  - x >= 9/18：FULL（全屏沉浸，底栏悬浮盖在视频上）
 *  - 9/20 <= x < 9/18：TOP（仅顶部沉浸，底栏在流内占位）
 *  - x < 9/20：SAFE（顶部、底部都不沉浸，顶栏与底栏均占位）
 *
 * 视频填充层：标准 9:16 视频按可用舞台宽高比 x = 舞台宽 / 舞台高（可用区宽 320~600）
 *  - x >= 9/14.4：CONTAIN（完整显示）
 *  - 9/18 <= x < 9/14.4：COVER（铺满舞台，左右裁剪不超过约 13%）
 *  - x < 9/18：OVERSCAN（等比放到 9:17.8 的可视比例，左右轻裁并居中）
 *  - 非标准 9:16 或可用区宽 <320 / >=600：CONTAIN
 */
import { reactive } from 'vue'

export const VIDEO_LAYOUT_MODES = {
  FULL: 'full',
  TOP: 'top',
  SAFE: 'safe'
}

export const VIDEO_FILL_MODES = {
  CONTAIN: 'contain',
  COVER: 'cover',
  OVERSCAN: 'overscan'
}

export const videoLayout = reactive({
  mode: VIDEO_LAYOUT_MODES.TOP,
  stageW: 0,
  stageH: 0,
  frameW: 0,
  frameH: 0,
  ready: false
})

export function resolveVideoLayoutMode(frameW, frameH) {
  const w = Number(frameW) || 0
  const h = Number(frameH) || 0
  if (w <= 0 || h <= 0) return VIDEO_LAYOUT_MODES.TOP
  const ratio = w / h
  if (ratio >= 9 / 18) return VIDEO_LAYOUT_MODES.FULL
  if (ratio >= 9 / 20) return VIDEO_LAYOUT_MODES.TOP
  return VIDEO_LAYOUT_MODES.SAFE
}

export function updateVideoLayout(frameW, frameH, footerH = 72, topH = 44) {
  const w = Number(frameW) || 0
  const h = Number(frameH) || 0
  if (w <= 0 || h <= 0) return
  const mode = resolveVideoLayoutMode(w, h)
  let stageH = h
  if (mode !== VIDEO_LAYOUT_MODES.FULL) stageH -= Math.max(0, Number(footerH) || 0)
  if (mode === VIDEO_LAYOUT_MODES.SAFE) stageH -= Math.max(0, Number(topH) || 0)
  videoLayout.mode = mode
  videoLayout.frameW = w
  videoLayout.frameH = h
  videoLayout.stageW = w
  videoLayout.stageH = Math.max(0, stageH)
  videoLayout.ready = true
}

export function getVideoFillMode(videoW, videoH, stageW, stageH) {
  const vw = Number(videoW) || 0
  const vh = Number(videoH) || 0
  const sw = Number(stageW) || 0
  const sh = Number(stageH) || 0
  if (vw <= 0 || vh <= 0) return VIDEO_FILL_MODES.CONTAIN
  const vr = vw / vh
  const standardPortrait = vr >= 9 / 16.1 && vr <= 9 / 15.9
  if (!standardPortrait) return VIDEO_FILL_MODES.CONTAIN
  if (sw < 320 || sw >= 600 || sh <= 0) return VIDEO_FILL_MODES.CONTAIN
  const sr = sw / sh
  if (sr >= 9 / 14.4) return VIDEO_FILL_MODES.CONTAIN
  if (sr >= 9 / 18) return VIDEO_FILL_MODES.COVER
  return VIDEO_FILL_MODES.OVERSCAN
}