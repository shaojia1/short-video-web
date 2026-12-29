import { ref } from 'vue'

export const homeSidebarOpen = ref(false)
export const homeSidebarDragging = ref(false)
export const homeSidebarShift = ref(0)
export const homeSidebarCloseTick = ref(0)

export function requestCloseHomeSidebar() {
  homeSidebarCloseTick.value += 1
}