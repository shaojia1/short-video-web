import { ref } from 'vue'

export const homeRefreshTick = ref(0)

export function triggerHomeRefresh() {
  homeRefreshTick.value += 1
}