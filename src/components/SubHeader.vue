<script setup>
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  title: { type: String, default: '' },
  variant: { type: String, default: 'settings' },
  fallback: { type: String, default: '/profile' }
})
const router = useRouter()
function back() {
  if (window.history.length > 1) router.back()
  else router.replace(props.fallback)
}
</script>

<template>
  <header class="sub-header" :class="`is-${variant}`">
    <button class="sub-back" type="button" aria-label="返回" @click="back">
      <AppIcon name="ic_back_chevron" :size="18" color="#F5F5F7" />
    </button>
    <h1 class="sub-title">{{ title }}</h1>
    <div class="sub-right"><slot name="right" /></div>
  </header>
</template>

<style scoped>
.sub-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  background: #202530;
  border-bottom: 0.5px solid #2C3444;
  min-height: 52px;
  padding: 0 14px 0 8px;
}
.sub-back {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 8px;
}
.sub-title {
  flex: 1;
  min-width: 0;
  margin: 0 0 0 3px;
  font-size: 17px;
  font-weight: 700;
  color: #F5F5F7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sub-right { flex-shrink: 0; }
.sub-header.is-plain {
  background: transparent;
  border-bottom: 0;
  min-height: 56px;
  padding: 8px 12px 8px 8px;
}
.is-plain .sub-back { width: 40px; height: 40px; }
.is-plain .sub-title { margin-left: 10px; }
</style>
