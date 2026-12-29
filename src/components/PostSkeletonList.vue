<template>
  <div class="sk-root" aria-hidden="true">
    <div v-if="withTabs" class="sk-tabbar">
      <span class="sk-tab" style="width: 58px;"></span>
      <span class="sk-tab" style="width: 68px;"></span>
      <span class="sk-tab" style="width: 64px;"></span>
      <span class="sk-sort"></span>
    </div>
    <div class="sk-masonry">
      <div class="sk-col">
        <div class="sk-card">
          <div class="sk-cover tall"></div>
          <div class="sk-body">
            <span class="sk-line w82"></span>
            <span class="sk-line w54"></span>
            <div class="sk-meta">
              <span class="sk-dot"></span>
              <span class="sk-name"></span>
              <span class="sk-heart"></span>
              <span class="sk-count"></span>
            </div>
          </div>
        </div>
        <div class="sk-card">
          <div class="sk-cover wide"></div>
          <div class="sk-body">
            <span class="sk-line w74"></span>
            <div class="sk-meta">
              <span class="sk-dot"></span>
              <span class="sk-name"></span>
              <span class="sk-heart"></span>
              <span class="sk-count"></span>
            </div>
          </div>
        </div>
      </div>
      <div class="sk-col">
        <div class="sk-card">
          <div class="sk-cover wide"></div>
          <div class="sk-body">
            <span class="sk-line w78"></span>
            <span class="sk-line w46"></span>
            <div class="sk-meta">
              <span class="sk-dot"></span>
              <span class="sk-name"></span>
              <span class="sk-heart"></span>
              <span class="sk-count"></span>
            </div>
          </div>
        </div>
        <div class="sk-card">
          <div class="sk-cover tall"></div>
          <div class="sk-body">
            <span class="sk-line w70"></span>
            <div class="sk-meta">
              <span class="sk-dot"></span>
              <span class="sk-name"></span>
              <span class="sk-heart"></span>
              <span class="sk-count"></span>
            </div>
          </div>
        </div>
      </div>
      <div class="sk-col sk-col-3">
        <div class="sk-card">
          <div class="sk-cover tall"></div>
          <div class="sk-body">
            <span class="sk-line w72"></span>
            <div class="sk-meta">
              <span class="sk-dot"></span>
              <span class="sk-name"></span>
              <span class="sk-heart"></span>
              <span class="sk-count"></span>
            </div>
          </div>
        </div>
        <div class="sk-card">
          <div class="sk-cover wide"></div>
          <div class="sk-body">
            <span class="sk-line w84"></span>
            <span class="sk-line w50"></span>
            <div class="sk-meta">
              <span class="sk-dot"></span>
              <span class="sk-name"></span>
              <span class="sk-heart"></span>
              <span class="sk-count"></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  withTabs: { type: Boolean, default: false }
})
</script>

<style scoped>
.sk-root { display: block; width: 100%; }
.sk-tabbar {
  height: 38px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  box-sizing: border-box;
}
.sk-tab { height: 22px; border-radius: 11px; background: #202530; flex: 0 0 auto; }
.sk-sort { width: 48px; height: 12px; border-radius: 6px; background: #202530; margin-left: auto; opacity: .7; }
.sk-masonry {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  width: 100%;
}
.sk-col {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sk-col-3 { display: none; }
.sk-card { display: block; }
.sk-cover {
  width: 100%;
  border-radius: 4px 4px 0 0;
  background: #2A3147;
}
.sk-cover.tall { aspect-ratio: 9 / 16; }
.sk-cover.wide { aspect-ratio: 4 / 3; }
.sk-body {
  padding: 8px 11px 7px;
  border: 1px solid rgba(255, 255, 255, 0.065);
  border-top: 0;
  border-radius: 0 0 4px 4px;
  background: #1F2436;
  box-shadow: 0 6px 14px -4px rgba(0, 0, 0, 0.34);
  box-sizing: border-box;
}
.sk-line {
  display: block;
  height: 10px;
  border-radius: 5px;
  background: #2A3147;
  margin-top: 7px;
}
.sk-line:first-child { margin-top: 0; }
.sk-line + .sk-line { margin-top: 6px; }
.sk-line.w82 { width: 82%; }
.sk-line.w78 { width: 78%; }
.sk-line.w74 { width: 74%; }
.sk-line.w72 { width: 72%; }
.sk-line.w70 { width: 70%; }
.sk-line.w54 { width: 54%; }
.sk-line.w50 { width: 50%; }
.sk-line.w46 { width: 46%; }
.sk-line.w84 { width: 84%; }
.sk-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 18px;
  margin-top: 7px;
}
.sk-dot { width: 18px; height: 18px; border-radius: 50%; background: #2A3147; flex: 0 0 auto; }
.sk-name { width: 42%; height: 8px; border-radius: 4px; background: #2A3147; opacity: .85; }
.sk-heart { width: 12px; height: 12px; border-radius: 50%; background: #2A3147; margin-left: auto; opacity: .75; }
.sk-count { width: 22px; height: 8px; border-radius: 4px; background: #2A3147; opacity: .75; }

@media (min-width: 768px) {
  .sk-masonry { gap: 10px; }
  .sk-col { gap: 10px; }
  .sk-col-3 { display: flex; }
  .sk-cover { border-radius: 6px 6px 0 0; }
  .sk-body { padding: 10px 13px 9px; border-radius: 0 0 6px 6px; }
  .sk-line { height: 11px; }
  .sk-meta { height: 20px; }
  .sk-dot { width: 20px; height: 20px; }
}
</style>