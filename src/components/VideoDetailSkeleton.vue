<template>
  <div class="vd-sk" aria-hidden="true">
    <div class="vd-sk-player"></div>
    <div class="vd-sk-scroll">
      <div class="vd-sk-info">
        <span class="sv-sk-box vd-sk-title"></span>
        <span class="sv-sk-box vd-sk-title short"></span>
        <div class="vd-sk-meta">
          <span class="sv-sk-box" style="width: 92px; height: 11px;"></span>
          <span class="sv-sk-box" style="width: 62px; height: 10px; opacity: .65;"></span>
        </div>

        <span class="sv-sk-box vd-sk-label"></span>
        <span class="sv-sk-box vd-sk-line w100"></span>
        <span class="sv-sk-box vd-sk-line w92"></span>
        <span class="sv-sk-box vd-sk-line w64"></span>

        <span class="sv-sk-box vd-sk-heading"></span>
        <div class="vd-sk-guess">
          <div v-for="n in 3" :key="n" class="vd-sk-guess-card">
            <span class="sv-sk-box vd-sk-guess-cover"></span>
            <span class="sv-sk-box vd-sk-guess-title"></span>
            <span class="sv-sk-box vd-sk-guess-title short"></span>
          </div>
        </div>

        <span class="sv-sk-box vd-sk-heading"></span>
        <div v-for="n in 2" :key="n" class="vd-sk-related">
          <span class="sv-sk-box vd-sk-related-cover"></span>
          <div class="vd-sk-related-main">
            <span class="sv-sk-box vd-sk-line w86"></span>
            <span class="sv-sk-box vd-sk-line w36 small"></span>
            <span class="sv-sk-box vd-sk-line w24 small"></span>
          </div>
        </div>

        <span class="sv-sk-box vd-sk-heading"></span>
        <div class="vd-sk-comment-input">
          <span class="sv-sk-box vd-sk-input"></span>
          <span class="sv-sk-box vd-sk-send"></span>
        </div>
        <div v-for="n in 2" :key="n" class="vd-sk-comment">
          <span class="sv-sk-box vd-sk-cavatar"></span>
          <div class="vd-sk-cmain">
            <span class="sv-sk-box vd-sk-line w32" style="height: 10px;"></span>
            <span class="sv-sk-box vd-sk-line w96" style="height: 11px; margin-top: 8px;"></span>
            <span class="sv-sk-box vd-sk-line w58" style="height: 11px; margin-top: 6px;"></span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vd-sk { width: 100%; height: 100%; display: flex; flex-direction: column; overflow: hidden; background: #151724; }
.vd-sk-player { width: 100%; aspect-ratio: 16 / 9; flex-shrink: 0; background: #1B202A; }
.vd-sk-scroll { flex: 1; min-height: 0; overflow: hidden; }
.vd-sk-info { padding: 12px 12px 24px; }
.vd-sk-title { width: 76%; height: 17px; border-radius: 5px; }
.vd-sk-title.short { width: 46%; margin-top: 8px; }
.vd-sk-meta { display: flex; align-items: center; gap: 12px; margin-top: 10px; }
.vd-sk-label { width: 34px; height: 11px; border-radius: 5px; margin-top: 16px; }
.vd-sk-line { height: 12px; border-radius: 4px; margin-top: 8px; }
.vd-sk-line.small { height: 10px; margin-top: 6px; opacity: .65; }
.vd-sk-line.w100 { width: 100%; }
.vd-sk-line.w96 { width: 96%; }
.vd-sk-line.w92 { width: 92%; }
.vd-sk-line.w86 { width: 86%; }
.vd-sk-line.w64 { width: 64%; }
.vd-sk-line.w58 { width: 58%; }
.vd-sk-line.w36 { width: 36%; }
.vd-sk-line.w32 { width: 32%; }
.vd-sk-line.w24 { width: 24%; }
.vd-sk-heading { width: 72px; height: 15px; border-radius: 5px; margin-top: 20px; }
.vd-sk-guess { display: flex; gap: 8px; margin-top: 10px; overflow: hidden; }
.vd-sk-guess-card { flex: 0 0 144px; width: 144px; padding: 4px 4px 8px; box-sizing: border-box; }
.vd-sk-guess-cover { width: 100%; aspect-ratio: 16 / 9; border-radius: 8px; }
.vd-sk-guess-title { width: 86%; height: 11px; border-radius: 4px; margin-top: 8px; }
.vd-sk-guess-title.short { width: 58%; margin-top: 6px; opacity: .65; }
.vd-sk-related { display: flex; align-items: center; gap: 10px; padding: 8px 0; }
.vd-sk-related-cover { flex: 0 0 120px; width: 120px; aspect-ratio: 16 / 9; border-radius: 6px; }
.vd-sk-related-main { flex: 1; min-width: 0; }
.vd-sk-related-main .vd-sk-line:first-child { margin-top: 0; }
.vd-sk-comment-input { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.vd-sk-input { flex: 1; height: 38px; border-radius: 10px; }
.vd-sk-send { width: 58px; height: 38px; border-radius: 19px; flex: 0 0 auto; }
.vd-sk-comment { display: flex; align-items: flex-start; margin-top: 16px; }
.vd-sk-cavatar { width: 34px; height: 34px; border-radius: 50%; flex: 0 0 auto; margin-right: 10px; }
.vd-sk-cmain { flex: 1; min-width: 0; }
</style>
