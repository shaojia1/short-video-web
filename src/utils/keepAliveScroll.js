import { nextTick, onActivated, onBeforeUnmount, onMounted } from 'vue'

/**
 * 配合 keep-alive 记住页面内部滚动容器的位置。
 * 离开页面时 DOM 会被移到缓存容器，浏览器会把 scrollTop 重置为 0，回到页面时恢复。
 */
export function useKeepAliveScroll(rootRef) {
  const saved = new Map()

  const onScroll = (e) => {
    const el = e.target
    if (!el || el.nodeType !== 1 || !el.isConnected) return
    if (el.scrollTop || el.scrollLeft) saved.set(el, { top: el.scrollTop, left: el.scrollLeft })
    else saved.delete(el)
  }

  const restore = () => {
    saved.forEach((pos, el) => {
      if (!el.isConnected) return
      if (el.scrollTop !== pos.top) el.scrollTop = pos.top
      if (el.scrollLeft !== pos.left) el.scrollLeft = pos.left
    })
  }

  onMounted(() => rootRef.value?.addEventListener('scroll', onScroll, true))
  onActivated(() => {
    restore()
    nextTick(restore)
  })
  onBeforeUnmount(() => {
    rootRef.value?.removeEventListener('scroll', onScroll, true)
    saved.clear()
  })
}