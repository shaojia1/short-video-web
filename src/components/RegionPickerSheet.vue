<template>
  <Transition name="rp-fade">
    <div v-if="open" class="rp-mask" @click="emit('close')"></div>
  </Transition>

  <Transition name="rp-sheet">
    <section v-if="open" class="rp-sheet" role="dialog" aria-modal="true" aria-label="所在地">
      <div class="rp-handle" aria-hidden="true"></div>

      <div class="rp-head">
        <button class="rp-head-btn" type="button" aria-label="关闭" @click="emit('close')">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div class="rp-title">所在地</div>
        <span class="rp-head-spacer" aria-hidden="true"></span>
      </div>

      <div class="rp-tabs" role="tablist" aria-label="地区范围">
        <button
          class="rp-tab"
          :class="{ active: regionTab === 'cn' }"
          type="button"
          role="tab"
          :aria-selected="regionTab === 'cn'"
          @click="switchTab('cn')"
        >国内</button>
        <button
          class="rp-tab"
          :class="{ active: regionTab === 'intl' }"
          type="button"
          role="tab"
          :aria-selected="regionTab === 'intl'"
          @click="switchTab('intl')"
        >国际</button>
      </div>

      <template v-if="level === 'city'">
        <div class="rp-crumb">
          <button class="rp-back" type="button" aria-label="返回上一级" @click="goUp">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <span class="rp-crumb-name">{{ activeAreaName }}</span>
        </div>
        <div class="rp-search">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M15.5 15.5L21 21" />
          </svg>
          <input
            v-model="query"
            class="rp-search-input"
            type="text"
            placeholder="搜索城市"
            enterkeyhint="search"
            autocomplete="off"
            aria-label="搜索城市"
          />
          <button v-if="query" class="rp-search-clear" type="button" aria-label="清空搜索" @click="query = ''">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </template>

      <div ref="listEl" class="rp-list">
        <template v-if="level === 'area'">
          <button
            v-for="area in areaList"
            :key="area.code"
            class="rp-row"
            :class="{ selected: isAreaSelected(area) }"
            type="button"
            @click="enterArea(area)"
          >
            <span class="rp-row-name">{{ area.name }}</span>
            <span v-if="isAreaSelected(area)" class="rp-check" aria-label="已选中">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4.8 12.4l4.8 4.8L19.2 7.6" />
              </svg>
            </span>
            <svg class="rp-arrow" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </template>

        <template v-else>
          <template v-if="cityList.length">
            <button
              v-for="city in cityList"
              :key="city.code"
              class="rp-row"
              :class="{ selected: isCitySelected(city) }"
              type="button"
              @click="pickCity(city)"
            >
              <span class="rp-row-name">{{ city.name }}</span>
              <span v-if="isCitySelected(city)" class="rp-check" aria-label="已选中">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4.8 12.4l4.8 4.8L19.2 7.6" />
                </svg>
              </span>
            </button>
          </template>
          <div v-else class="rp-empty">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="M15.5 15.5L21 21" />
            </svg>
            <div class="rp-empty-title">没有找到相关城市</div>
            <div class="rp-empty-desc">试试只输入城市名，如「杭州」</div>
          </div>
        </template>
      </div>

      <div class="rp-foot">
        <button class="rp-clear" type="button" @click="clearRegion">暂不设置</button>
      </div>
    </section>
  </Transition>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import regionData from '@/assets/region.json'

const props = defineProps({
  open: { type: Boolean, default: false },
  currentCode: { type: String, default: '' }
})
const emit = defineEmits(['close', 'select'])

const cnAreas = Array.isArray(regionData?.cn) ? regionData.cn : []
const intlAreas = Array.isArray(regionData?.intl) ? regionData.intl : []

const regionTab = ref('cn')
const level = ref('area')
const activeAreaCode = ref('')
const activeAreaName = ref('')
const query = ref('')
const listEl = ref(null)

function normalize(value) {
  return String(value || '').trim()
}

function parseCode(code) {
  const c = normalize(code)
  if (!c) return null
  const parts = c.split('-')
  if (parts.length !== 3 || !parts[1] || !parts[2]) return null
  if (parts[0] === 'CN') return { type: 'cn', areaCode: parts[1], cityCode: parts[2] }
  if (parts[0] === 'INTL') return { type: 'intl', areaCode: parts[1].toUpperCase(), cityCode: parts[2].toUpperCase() }
  return null
}

const parsedCurrent = computed(() => parseCode(props.currentCode))
const areaList = computed(() => (regionTab.value === 'cn' ? cnAreas : intlAreas))

const activeArea = computed(() => {
  const code = activeAreaCode.value
  if (!code) return null
  return areaList.value.find((area) => sameAreaCode(area.code, code)) || null
})

const cityList = computed(() => {
  const cities = Array.isArray(activeArea.value?.cities) ? activeArea.value.cities : []
  const q = normalize(query.value).toLowerCase()
  if (!q) return cities
  return cities.filter((city) => normalize(city?.name).toLowerCase().includes(q))
})

function sameAreaCode(a, b) {
  const x = normalize(a)
  const y = normalize(b)
  if (!x || !y) return false
  if (regionTab.value === 'intl') return x.toUpperCase() === y.toUpperCase()
  return x === y
}

function isAreaSelected(area) {
  const p = parsedCurrent.value
  if (!p || p.type !== regionTab.value) return false
  return sameAreaCode(area.code, p.areaCode)
}

function isCitySelected(city) {
  const p = parsedCurrent.value
  if (!p || p.type !== regionTab.value) return false
  if (!sameAreaCode(activeAreaCode.value, p.areaCode)) return false
  return normalize(city.code).toUpperCase() === p.cityCode.toUpperCase()
}

function scrollToSelected() {
  nextTick(() => {
    const row = listEl.value?.querySelector('.rp-row.selected')
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' })
    }
  })
}

function resetToAreaLevel() {
  level.value = 'area'
  activeAreaCode.value = ''
  activeAreaName.value = ''
  query.value = ''
}

function initFromCurrent() {
  const p = parsedCurrent.value
  regionTab.value = p?.type === 'intl' ? 'intl' : 'cn'
  resetToAreaLevel()
  scrollToSelected()
}

function switchTab(tab) {
  if (regionTab.value === tab) return
  regionTab.value = tab
  resetToAreaLevel()
  scrollToSelected()
}

function enterArea(area) {
  activeAreaCode.value = String(area.code || '')
  activeAreaName.value = String(area.name || '')
  level.value = 'city'
  query.value = ''
  scrollToSelected()
}

function goUp() {
  if (level.value !== 'city') return
  resetToAreaLevel()
  scrollToSelected()
}

function pickCity(city) {
  const area = activeArea.value
  if (!area || !city) return
  const areaCode = normalize(area.code)
  const cityCode = normalize(city.code)
  const code = regionTab.value === 'cn'
    ? `CN-${areaCode}-${cityCode}`
    : `INTL-${areaCode.toUpperCase()}-${cityCode}`
  const text = `${area.name} ${city.name}`
  emit('select', { code, text })
}

function clearRegion() {
  emit('select', { code: '', text: '' })
}

function onKeydown(e) {
  if (!props.open || e.key !== 'Escape') return
  if (level.value === 'city') goUp()
  else emit('close')
}

watch(() => props.open, (open) => {
  if (open) initFromCurrent()
})

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.rp-mask {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, .58);
}
.rp-sheet {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 51;
  display: flex;
  flex-direction: column;
  padding: 0 0 calc(12px + env(safe-area-inset-bottom, 0px));
  border-radius: 20px 20px 0 0;
  background: #1B202A;
  color: #F5F5F7;
  box-shadow: 0 -12px 40px rgba(0, 0, 0, .38);
  overflow: hidden;
}
.rp-handle {
  width: 36px;
  height: 4px;
  margin: 10px auto 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, .22);
  flex: none;
}
.rp-head {
  height: 48px;
  padding: 0 8px;
  display: grid;
  grid-template-columns: 40px 1fr 40px;
  align-items: center;
  flex: none;
}
.rp-head-btn {
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #9AA0AD;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.rp-head-btn:active { background: rgba(255, 255, 255, .06); }
.rp-title {
  text-align: center;
  font-size: 16px;
  font-weight: 700;
  line-height: 22px;
  color: #F5F5F7;
}
.rp-tabs {
  display: flex;
  gap: 4px;
  margin: 0 16px;
  padding: 4px;
  border-radius: 13px;
  background: #202530;
  flex: none;
}
.rp-tab {
  flex: 1;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #9AA0AD;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background .18s ease, color .18s ease;
  -webkit-tap-highlight-color: transparent;
}
.rp-tab.active {
  background: linear-gradient(135deg, #FF6B8A, #FF2C55);
  color: #ffffff;
}
.rp-crumb {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 42px;
  margin-top: 4px;
  padding: 0 8px;
  flex: none;
}
.rp-back {
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #C5C7D0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.rp-back:active { background: rgba(255, 255, 255, .06); }
.rp-crumb-name {
  min-width: 0;
  color: #B8BAC2;
  font-size: 14px;
  line-height: 20px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rp-search {
  height: 42px;
  margin: 2px 16px 8px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(255, 255, 255, .07);
  border-radius: 12px;
  background: #202530;
  color: #7F8494;
  flex: none;
}
.rp-search:focus-within { border-color: #FF6B8A; }
.rp-search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: #F5F5F7;
  font-family: inherit;
  font-size: 14px;
}
.rp-search-input::placeholder { color: #6F7585; }
.rp-search-clear {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, .08);
  color: #B8BAC2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.rp-list {
  height: min(42vh, 360px);
  min-height: 190px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 2px 10px 4px;
  box-sizing: border-box;
  scrollbar-width: none;
  flex: none;
}
.rp-list::-webkit-scrollbar { display: none; }
.rp-row {
  width: 100%;
  min-height: 52px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #F5F5F7;
  font-family: inherit;
  font-size: 15px;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.rp-row:active { background: rgba(255, 255, 255, .045); }
.rp-row.selected { background: rgba(255, 44, 85, .12); }
.rp-row-name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rp-check {
  width: 22px;
  height: 22px;
  flex: none;
  color: #FF6B8A;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.rp-arrow {
  flex: none;
  color: #5F6575;
}
.rp-empty {
  height: 100%;
  min-height: 180px;
  padding: 30px 20px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #FF6B8A;
  text-align: center;
}
.rp-empty-title {
  margin-top: 10px;
  color: #B8BAC2;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}
.rp-empty-desc {
  margin-top: 5px;
  color: #6F7585;
  font-size: 12px;
  line-height: 17px;
}
.rp-foot {
  margin-top: 6px;
  padding: 10px 16px 0;
  border-top: 0.5px solid rgba(255, 255, 255, .08);
  flex: none;
}
.rp-clear {
  width: 100%;
  height: 46px;
  border: 0;
  border-radius: 23px;
  background: #202530;
  color: #F5F5F7;
  font-family: inherit;
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.rp-clear:active { background: #262C38; }

.rp-fade-enter-active, .rp-fade-leave-active { transition: opacity .22s ease; }
.rp-fade-enter-from, .rp-fade-leave-to { opacity: 0; }
.rp-sheet-enter-active, .rp-sheet-leave-active { transition: transform .28s cubic-bezier(.22, .8, .26, 1); }
.rp-sheet-enter-from, .rp-sheet-leave-to { transform: translateY(100%); }

@media (prefers-reduced-motion: reduce) {
  .rp-fade-enter-active, .rp-fade-leave-active,
  .rp-sheet-enter-active, .rp-sheet-leave-active {
    transition-duration: .01ms;
  }
}
</style>