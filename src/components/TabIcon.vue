<script setup>
defineProps({
  name: { type: String, default: 'home' }
})
</script>

<template>
  <svg
    class="tab-icon-svg"
    viewBox="0 0 24 24"
    width="22"
    height="22"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <!-- 首页：房子 -->
    <template v-if="name === 'home'">
      <path d="M3.2 10.6 12 3.2l8.8 7.4" />
      <path d="M5.4 9.3V20.4h13.2V9.3" />
      <path d="M9.5 20.4v-5.7h5v5.7" />
    </template>

    <!-- 资源：带播放键的片库 -->
    <template v-else-if="name === 'resource'">
      <rect x="3" y="4.2" width="18" height="15.6" rx="3.2" />
      <path d="m10.2 8.6 5.2 3.4-5.2 3.4z" fill="currentColor" stroke="none" />
    </template>

    <!-- 社区：双人 -->
    <template v-else-if="name === 'community'">
      <circle cx="9" cy="8" r="3.1" />
      <path d="M3.2 19.8c.6-3.1 2.8-4.8 5.8-4.8s5.2 1.7 5.8 4.8" />
      <path d="M16 5.3a3 3 0 0 1 0 5.7" />
      <path d="M17.5 15.6c1.9.7 3 2.1 3.3 4.2" />
    </template>

    <!-- 福利：礼盒 -->
    <template v-else-if="name === 'welfare'">
      <rect x="3.2" y="8.3" width="17.6" height="12.2" rx="2.2" />
      <path d="M12 8.3v12.2" />
      <path d="M3.2 12.2h17.6" />
      <path d="M12 8.3H8.4a2.4 2.4 0 1 1 0-4.8c2.3 0 3.6 2.2 3.6 4.8Z" />
      <path d="M12 8.3h3.6a2.4 2.4 0 1 0 0-4.8c-2.3 0-3.6 2.2-3.6 4.8Z" />
    </template>

    <!-- 我的：个人 -->
    <template v-else>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.2 20.1c.8-3.6 3.5-5.5 7.8-5.5s7 1.9 7.8 5.5" />
    </template>
  </svg>
</template>