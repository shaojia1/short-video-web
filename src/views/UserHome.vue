<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import UserHomePanel from '@/components/user/UserHomePanel.vue'

const route = useRoute()
const router = useRouter()
const uid = computed(() => route.params.id || '')

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/')
}
</script>

<template>
  <div class="uh-route">
    <UserHomePanel :user-id="uid" @back="goBack" />
  </div>
</template>

<style scoped>
.uh-route {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #171B24;
}
</style>