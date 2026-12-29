<script setup>
import { useRouter } from 'vue-router'
import SubHeader from '@/components/SubHeader.vue'

const router = useRouter()
</script>

<template>
  <div class="publish-page">
    <SubHeader title="发布作品" />
    <div class="pb-body">
      <div class="pb-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2.5" y="6.5" width="19" height="13" rx="3" />
          <circle cx="12" cy="13" r="3.2" />
          <path d="M8.5 6.5l1.2-2h4.6l1.2 2" />
        </svg>
      </div>
      <div class="pb-title">网页端暂不支持发布作品</div>
      <div class="pb-desc">拍摄、上传作品请前往 96 社区 App 完成</div>
      <button class="pb-btn" type="button" @click="router.replace('/')">返回首页</button>
    </div>
  </div>
</template>

<style scoped>
.publish-page {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: #0E1118;
  color: #F5F5F7;
}
.pb-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 28px 90px;
  text-align: center;
}
.pb-icon {
  width: 84px;
  height: 84px;
  border-radius: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FF2C55;
  background: rgba(255, 44, 85, 0.12);
}
.pb-title {
  margin-top: 22px;
  font-size: 17px;
  font-weight: 600;
}
.pb-desc {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: #8E93A3;
}
.pb-btn {
  margin-top: 26px;
  height: 42px;
  padding: 0 32px;
  border: 0;
  border-radius: 21px;
  background: #FF2C55;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
</style>