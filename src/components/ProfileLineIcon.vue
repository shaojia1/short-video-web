<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 19 }
})
const px = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size))
</script>

<template>
  <svg
    class="pline"
    :style="{ width: px, height: px }"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'heart'">
      <path d="M12 20s-7-4.3-7-9.4A4.1 4.1 0 0 1 12 7.8a4.1 4.1 0 0 1 7 2.8C19 15.7 12 20 12 20Z" />
    </template>
    <template v-else-if="name === 'clock'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </template>
    <template v-else-if="name === 'download'">
      <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" />
    </template>
    <template v-else-if="name === 'follow'">
      <circle cx="10" cy="8.5" r="3.5" />
      <path d="M4 19a6 6 0 0 1 12 0M18 8v6M15 11h6" />
    </template>
    <template v-else-if="name === 'message'">
      <path d="M4 6.5h16v10H9l-5 3v-13Z" />
      <path d="M8 10.5h8M8 13.5h5" />
    </template>
    <template v-else-if="name === 'bag'">
      <path d="M5 8h14l-1 12H6L5 8Z" />
      <path d="M9 9V7a3 3 0 0 1 6 0v2" />
    </template>
    <template v-else-if="name === 'star'">
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />
    </template>
    <template v-else-if="name === 'share'">
      <circle cx="6" cy="12" r="2.2" />
      <circle cx="17.5" cy="6" r="2.2" />
      <circle cx="17.5" cy="18" r="2.2" />
      <path d="m8 11 7.5-4M8 13l7.5 4" />
    </template>
    <template v-else-if="name === 'gift'">
      <rect x="4" y="9" width="16" height="11" rx="2" />
      <path d="M3 9h18M12 9v11M12 9c-1.5-4.5-6-4-6-1.5S9.5 9 12 9Zm0 0c1.5-4.5 6-4 6-1.5S14.5 9 12 9Z" />
    </template>
    <template v-else-if="name === 'users'">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.4M17 14.2a5 5 0 0 1 3.5 4.8" />
    </template>
    <template v-else-if="name === 'grid'">
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </template>
    <template v-else-if="name === 'account'">
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <circle cx="9" cy="11" r="2" />
      <path d="M6.2 16a3 3 0 0 1 5.6 0M14.5 10h4M14.5 13.5h3" />
    </template>
    <template v-else-if="name === 'lock'">
      <rect x="5" y="10" width="14" height="10" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M12 14v2.5" />
    </template>
    <template v-else-if="name === 'flag'">
      <path d="M6 21V4M6 5h11l-2 4 2 4H6" />
    </template>
    <template v-else-if="name === 'service'">
      <path d="M5 13v-1a7 7 0 0 1 14 0v1" />
      <rect x="3.5" y="12.5" width="3.5" height="6" rx="1.5" />
      <rect x="17" y="12.5" width="3.5" height="6" rx="1.5" />
      <path d="M19 18.5a3 3 0 0 1-3 3h-2" />
    </template>
    <template v-else-if="name === 'qr'">
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M15 15h7v7h-7z" />
      <path d="M18 15v7M15 18h7" />
    </template>
    <template v-else-if="name === 'key'">
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8 2 2-2 2 2 2-4 4-2-2-1 1" />
    </template>
    <template v-else-if="name === 'spark'">
      <path d="M12 2.6c.55 4.9 2.85 7.2 7.75 7.75-4.9.55-7.2 2.85-7.75 7.75-.55-4.9-2.85-7.2-7.75-7.75 4.9-.55 7.2-2.85 7.75-7.75Z" fill="currentColor" stroke="none" />
      <path d="M19 15.2c.25 2.15 1.25 3.15 3.4 3.4-2.15.25-3.15 1.25-3.4 3.4-.25-2.15-1.25-3.15-3.4-3.4 2.15-.25 3.15-1.25 3.4-3.4Z" fill="currentColor" stroke="none" opacity=".72" />
    </template>
    <template v-else-if="name === 'chev'">
      <path d="m9 5 7 7-7 7" stroke-width="2.4" />
    </template>
  </svg>
</template>

<style scoped>
.pline { display: block; flex-shrink: 0; }
</style>