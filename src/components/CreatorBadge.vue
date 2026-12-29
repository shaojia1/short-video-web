<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  size: { type: Number, default: 18 },
  pill: { type: Boolean, default: true }
})
</script>

<template>
  <span class="creator-badge">
    <AppIcon name="ic_cc_v" :size="size" colorful />
    <span v-if="pill" class="creator-badge-text">创作者</span>
  </span>
</template>

<style scoped>
.creator-badge {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  margin-left: 6px;
  vertical-align: middle;
}
.creator-badge-text {
  margin-left: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #FFC24B33;
  color: #FFC24B;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
}
</style>