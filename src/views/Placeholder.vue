<script setup>
defineProps({
  title: { type: String, default: '' },
  desc: { type: String, default: '' }
})
</script>

<template>
  <div class="placeholder-page">
    <h2>{{ title }}</h2>
    <p class="muted">{{ desc }}</p>
  </div>
</template>