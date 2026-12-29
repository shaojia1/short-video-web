<script setup>
import iconRefresh from '@/assets/icons/refresh1.png'

defineProps({
  tabs: { type: Array, required: true },
  activeKey: { type: String, default: '' },
  badges: { type: Object, default: () => ({}) },
  refreshHome: { type: Boolean, default: false },
  videoFeed: { type: Boolean, default: false },
  light: { type: Boolean, default: false }
})
const emit = defineEmits(['select'])

function onTap(t) {
  emit('select', t)
}
</script>

<template>
  <div class="footer-bar" :class="{ 'is-light': light }" role="tablist" aria-label="主导航">
    <div class="footer-inner">
      <button
        v-for="t in tabs"
        :key="t.key"
        class="footer-btn"
        :class="{ active: activeKey === t.key, 'is-refreshing': t.key === 'home' && refreshHome }"
        type="button"
        role="tab"
        :aria-label="t.label"
        :aria-selected="activeKey === t.key"
        :aria-current="activeKey === t.key ? 'page' : undefined"
        @click="onTap(t)"
      >
        <span class="footer-label-wrap">
          <img v-if="t.key === 'home' && refreshHome" class="footer-refresh" :src="iconRefresh" alt="" />
          <span class="footer-label">{{ t.label }}</span>
          <span v-if="badges[t.key]" class="footer-badge">{{ badges[t.key] }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* 底部 Tab · 抖音风实底通栏
   改版前玻璃浮岛设计已存档：备份\底部Tab_抖音风改版前_20261227 */
.footer-bar {
  --tabbar-h: 51px;
  pointer-events: auto;
  position: relative;
  width: 100%;
  height: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: #1B1E2A;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 -6px 20px rgba(0, 0, 0, 0.22);
  box-sizing: border-box;
  user-select: none;
  -webkit-user-select: none;
  touch-action: manipulation;
}

.footer-inner {
  width: 100%;
  max-width: 560px;
  height: var(--tabbar-h);
  margin: 0 auto;
  padding: 0 6px;
  display: flex;
  align-items: stretch;
  box-sizing: border-box;
}

.footer-btn {
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: #8E93A0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.02em;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: color 0.18s ease;
}

.footer-btn.active {
  color: #FFFFFF;
}

.footer-label-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.footer-label {
  display: block;
  line-height: 1.2;
  transition: color 0.18s ease, transform 0.15s ease;
}

.footer-btn.active .footer-label {
  font-weight: 600;
}

.footer-btn:active .footer-label {
  transform: scale(0.92);
}

.footer-btn:focus-visible {
  outline: none;
}

.footer-btn:focus-visible .footer-label-wrap {
  outline: 2px solid #FF2442;
  outline-offset: 4px;
  border-radius: 6px;
}

.footer-refresh {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  display: block;
  object-fit: contain;
  animation: footerRefreshSpin 0.5s linear infinite;
}

@keyframes footerRefreshSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(-360deg); }
}

.footer-badge {
  position: absolute;
  z-index: 2;
  top: -12px;
  right: -20px;
  min-width: 20px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  background: #FF2442;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  letter-spacing: -0.02em;
  box-shadow: 0 0 0 2px #1B1E2A, 0 2px 5px rgba(0, 0, 0, 0.28);
  box-sizing: border-box;
  white-space: nowrap;
  pointer-events: none;
}

/* 浅色页面（社区白色版）：白底通栏 + 深色选中态 */
.footer-bar.is-light {
  background: #FFFFFF;
  border-top-color: #E7E9EC;
  box-shadow: 0 -1px 0 rgba(24, 25, 28, 0.03);
}

.footer-bar.is-light .footer-btn {
  color: #8E8E93;
}

.footer-bar.is-light .footer-btn.active {
  color: #18191C;
}

.footer-bar.is-light .footer-badge {
  box-shadow: 0 0 0 2px #FFFFFF, 0 2px 5px rgba(24, 25, 28, 0.18);
}

@media (prefers-reduced-motion: reduce) {
  .footer-label {
    transition: none;
  }
  .footer-btn:active .footer-label {
    transform: none;
  }
  .footer-refresh {
    animation: none;
  }
}
</style>