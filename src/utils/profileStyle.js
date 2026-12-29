/**
 * 网页端「我的」页风格定义与解析。
 *
 * 后台字段（SiteConfigService）：
 *   profile_style_default: classic | luxury | minimal
 *   profile_style_force:   '1' 强制全员使用默认风格 / '0' 个人选择优先
 *
 * 服务端 /user/profile 会返回解析后的：
 *   profile_style            用户原始偏好（''=未选择）
 *   profile_style_effective  最终生效风格
 *   profile_style_forced     是否处于强制模式（0/1）
 */
export const PROFILE_STYLES = [
  {
    key: 'classic',
    label: '经典布局',
    desc: '红黑卡片 · 原版',
    preview: 'classic'
  },
  {
    key: 'luxury',
    label: '轻奢风',
    desc: '暖白珊瑚 · 卡片',
    preview: 'luxury'
  },
  {
    key: 'minimal',
    label: '极简风',
    desc: '深蓝霓虹 · 玻璃',
    preview: 'minimal'
  }
]

const STYLE_KEYS = new Set(PROFILE_STYLES.map((s) => s.key))

export function isValidProfileStyle(style) {
  return STYLE_KEYS.has(String(style || ''))
}

export function profileStyleLabel(style) {
  return PROFILE_STYLES.find((s) => s.key === style)?.label || '经典布局'
}

/** 后台默认风格（脏值回落 classic） */
export function profileStyleDefault(site) {
  const raw = String(site?.profile_style_default || '')
  return isValidProfileStyle(raw) ? raw : 'classic'
}

/** 是否强制模式：优先使用 /user/profile 返回的实时值，其次站点配置 */
export function isProfileStyleForced(user, site) {
  if (user && user.profile_style_forced !== undefined && user.profile_style_forced !== null && user.profile_style_forced !== '') {
    return Number(user.profile_style_forced) === 1
  }
  return String(site?.profile_style_force ?? '0') === '1'
}

/**
 * 解析最终生效风格：
 * 1) 强制模式 → 默认风格；
 * 2) 否则个人已选择 → 个人选择；
 * 3) 否则 → 默认风格（兜底 classic）。
 * 优先使用服务端算好的 profile_style_effective，避免站点配置缓存期间前后端口径不一致。
 */
export function resolveProfileStyle(user, site) {
  const effective = String(user?.profile_style_effective || '')
  if (isValidProfileStyle(effective)) return effective
  const forced = isProfileStyleForced(user, site)
  const def = profileStyleDefault(site)
  if (forced) return def
  const own = String(user?.profile_style || '')
  return isValidProfileStyle(own) ? own : def
}