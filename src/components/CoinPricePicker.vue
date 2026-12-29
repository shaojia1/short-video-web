<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number], default: 0 },
  coinPerYuan: { type: Number, default: 100 },
  max: { type: Number, default: 100000 },
  disabled: { type: Boolean, default: false },
  title: { type: String, default: '观看金币' },
  note: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])

const presets = [0, 10, 20, 30, 50]
const raw = computed(() => String(props.modelValue ?? '').trim())
const parsed = computed(() => (/^\d+$/.test(raw.value) ? Number(raw.value) : null))
const rate = computed(() => Math.max(1, Number(props.coinPerYuan) || 100))
const isFree = computed(() => parsed.value !== null && parsed.value <= 0)

const currentLabel = computed(() => {
  if (parsed.value === null) return '请输入金币数'
  return parsed.value <= 0 ? '免费观看' : `${parsed.value} 金币`
})
const yuanText = computed(() => {
  if (parsed.value === null) return '--'
  if (parsed.value <= 0) return '免费'
  const yuan = Math.max(0.01, Math.round((parsed.value / rate.value) * 100) / 100)
  return `¥${yuan.toFixed(2)}`
})
const summary = computed(() => {
  if (parsed.value === null) return '待填写'
  return parsed.value <= 0 ? '当前：免费' : `当前：${parsed.value} 金币 · 约 ¥${yuanText.value.replace('¥', '')}`
})

function selectValue(value) {
  if (props.disabled) return
  emit('update:modelValue', String(value))
}
function onInput(event) {
  emit('update:modelValue', String(event.target.value))
}
function isActive(value) {
  return parsed.value !== null && parsed.value === value
}
</script>

<template>
  <div class="coin-picker" :class="{ disabled }">
    <div class="cp-head">
      <div class="cp-title">{{ title }}</div>
      <div class="cp-summary" :class="{ free: isFree }">{{ summary }}</div>
    </div>

    <div class="cp-presets" role="group" :aria-label="`${title}快捷选择`">
      <button
        v-for="v in presets"
        :key="v"
        type="button"
        class="cp-preset"
        :class="{ active: isActive(v), free: v === 0 }"
        :aria-pressed="isActive(v)"
        :disabled="disabled"
        @click="selectValue(v)"
      >
        <span class="cp-preset-value">{{ v === 0 ? '免费' : v }}</span>
        <span class="cp-preset-unit">{{ v === 0 ? '0 金币' : '金币' }}</span>
      </button>
    </div>

    <div class="cp-custom" :class="{ active: !isActive(parsed ?? -1) }">
      <div class="cp-input-wrap">
        <input
          class="cp-input"
          type="number"
          min="0"
          :max="max"
          step="1"
          inputmode="numeric"
          :value="modelValue"
          :disabled="disabled"
          aria-label="自定义观看金币"
          placeholder="自定义"
          @input="onInput"
        />
        <span class="cp-input-unit">金币</span>
      </div>
      <div class="cp-equiv" :class="{ free: isFree }">
        <span class="cp-equiv-label">{{ isFree ? '当前价格' : '作者每次到账' }}</span>
        <strong>{{ yuanText }}</strong>
      </div>
    </div>

    <div class="cp-foot">
      <span>0 为免费，最高 {{ max }} 金币</span>
      <span>{{ rate }} 金币 = 1 元</span>
    </div>
    <div v-if="note" class="cp-note">{{ note }}</div>
  </div>
</template>

<style scoped>
.coin-picker {
  padding: 12px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, .075);
  background: linear-gradient(180deg, rgba(255, 255, 255, .045) 0%, rgba(255, 255, 255, .02) 100%);
}
.coin-picker.disabled { opacity: .62; }

.cp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.cp-title {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: #C8C8D0;
}
.cp-summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  font-weight: 600;
  color: #FFC24B;
}
.cp-summary.free { color: #3DDC97; }

.cp-presets {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}
.cp-preset {
  position: relative;
  min-width: 0;
  height: 54px;
  padding: 6px 2px 5px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  appearance: none;
  -webkit-appearance: none;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, .09);
  background: rgba(255, 255, 255, .035);
  color: #D8D8DE;
  font-family: inherit;
  cursor: pointer;
  transition: border-color .18s ease, background .18s ease, color .18s ease, transform .12s ease;
  -webkit-tap-highlight-color: transparent;
}
.cp-preset:active:not(:disabled) { transform: scale(.97); }
.cp-preset:focus-visible {
  outline: 2px solid rgba(255, 194, 75, .75);
  outline-offset: 2px;
}
.cp-preset:disabled { cursor: not-allowed; }
.cp-preset-value {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}
.cp-preset-unit {
  font-size: 9px;
  line-height: 1.1;
  color: #8E8E98;
}
.cp-preset.free .cp-preset-value { font-size: 13px; }
.cp-preset.free .cp-preset-unit { color: #6F9C87; }
.cp-preset.active {
  border-color: rgba(255, 194, 75, .9);
  background: linear-gradient(180deg, rgba(255, 194, 75, .22) 0%, rgba(255, 194, 75, .08) 100%);
  color: #FFD16F;
  box-shadow: 0 0 0 1px rgba(255, 194, 75, .18), 0 4px 14px rgba(0, 0, 0, .18);
}
.cp-preset.active .cp-preset-unit { color: #D6AE68; }
.cp-preset.free.active {
  border-color: rgba(61, 220, 151, .85);
  background: linear-gradient(180deg, rgba(61, 220, 151, .19) 0%, rgba(61, 220, 151, .07) 100%);
  color: #65E6B0;
  box-shadow: 0 0 0 1px rgba(61, 220, 151, .14), 0 4px 14px rgba(0, 0, 0, .18);
}
.cp-preset.free.active .cp-preset-unit { color: #59B98F; }
.cp-preset.active::after {
  content: "";
  position: absolute;
  top: 5px;
  right: 5px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 2px rgba(0, 0, 0, .18);
}

.cp-custom {
  display: flex;
  align-items: stretch;
  gap: 8px;
  margin-top: 8px;
}
.cp-input-wrap {
  flex: 1;
  min-width: 0;
  height: 46px;
  display: flex;
  align-items: center;
  padding: 0 11px 0 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, .11);
  background: rgba(0, 0, 0, .16);
  transition: border-color .18s ease, background .18s ease;
}
.cp-input-wrap:focus-within {
  border-color: rgba(255, 194, 75, .72);
  background: rgba(0, 0, 0, .22);
}
.cp-input {
  flex: 1;
  min-width: 0;
  width: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #F5F5F7;
  font-family: inherit;
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  appearance: textfield;
  -moz-appearance: textfield;
}
.cp-input::-webkit-outer-spin-button,
.cp-input::-webkit-inner-spin-button { margin: 0; -webkit-appearance: none; }
.cp-input::placeholder { font-size: 12px; font-weight: 500; color: #6E6E78; }
.cp-input-unit {
  flex-shrink: 0;
  margin-left: 6px;
  font-size: 11.5px;
  color: #A0A0AA;
}
.cp-equiv {
  flex: 0 0 112px;
  min-width: 0;
  padding: 6px 10px;
  border-radius: 12px;
  border: 1px solid rgba(255, 194, 75, .16);
  background: rgba(255, 194, 75, .07);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-end;
}
.cp-equiv-label {
  font-size: 9px;
  color: #9E8A66;
  line-height: 1.2;
  white-space: nowrap;
}
.cp-equiv strong {
  margin-top: 3px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.1;
  color: #FFC24B;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cp-equiv.free {
  border-color: rgba(61, 220, 151, .16);
  background: rgba(61, 220, 151, .07);
}
.cp-equiv.free .cp-equiv-label { color: #6E9E86; }
.cp-equiv.free strong { font-size: 13px; color: #3DDC97; }

.cp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 9px;
  font-size: 10px;
  line-height: 1.4;
  color: #74747F;
}
.cp-note {
  margin-top: 4px;
  font-size: 10px;
  line-height: 1.5;
  color: #74747F;
}

@media (max-width: 340px) {
  .cp-presets { gap: 4px; }
  .cp-preset { height: 50px; }
  .cp-equiv { flex-basis: 96px; padding: 6px 8px; }
  .cp-foot { font-size: 9.5px; }
}
</style>