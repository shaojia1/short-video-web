import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { setUnauthorizedHandler } from './utils/request'
import { useAuthStore } from './stores/auth'
import { useAppStateStore } from './stores/appState'
import './style.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)

setUnauthorizedHandler((payload = {}) => {
  const auth = useAuthStore(pinia)
  const appState = useAppStateStore(pinia)
  auth.clearLocalSession()
  const handled = appState.handleUnauthorized(payload)
  if (handled) return
  const current = router.currentRoute.value
  if (current.name !== 'login') {
    router.replace({ name: 'login', query: { redirect: current.fullPath } })
  }
})

app.mount('#app')