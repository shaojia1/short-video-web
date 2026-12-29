<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 24 },
  color: { type: String, default: 'currentColor' },
  colorful: { type: Boolean, default: false }
})

const files = import.meta.glob('../assets/icons/app/*.svg', { eager: true, query: '?url', import: 'default' })
const src = computed(() => {
  const hit = Object.keys(files).find((k) => k.endsWith(`/${props.name}.svg`))
  return hit ? files[hit] : ''
})
const px = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size))
const iconStyle = computed(() => ({
  width: px.value,
  height: px.value,
  backgroundColor: props.color,
  '--icon': src.value ? `url("${src.value}")` : 'none'
}))
</script>

<template>
  <img v-if="colorful" class="app-icon-img" :src="src" :style="{ width: px, height: px }" alt="" />
  <span v-else class="app-icon" :style="iconStyle" aria-hidden="true" />
</template>

<style scoped>
.app-icon {
  display: inline-block;
  flex-shrink: 0;
  -webkit-mask: var(--icon) center / contain no-repeat;
  mask: var(--icon) center / contain no-repeat;
}
.app-icon-img {
  display: block;
  flex-shrink: 0;
  object-fit: contain;
}
</style>
