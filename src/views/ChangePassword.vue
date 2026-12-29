<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { userApi } from '@/api'
import SubHeader from '@/components/SubHeader.vue'

const router = useRouter()
const form = reactive({ old_password: '', new_password: '', confirm_password: '' })
const show = reactive({ old: false, new: false, confirm: false })
const submitting = ref(false)
const errorText = ref('')
const toastMsg = ref('')
let toastTimer = null

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function validate() {
  if (!form.old_password) return '请输入原密码'
  if (!form.new_password) return '请输入新密码'
  if (form.new_password.length < 6 || form.new_password.length > 32) return '新密码需为 6-32 位'
  if (form.new_password !== form.confirm_password) return '两次输入的新密码不一致'
  if (form.new_password === form.old_password) return '新密码不能与原密码相同'
  return ''
}

async function submit() {
  if (submitting.value) return
  const err = validate()
  errorText.value = err
  if (err) return
  submitting.value = true
  try {
    await userApi.changePassword({
      old_password: form.old_password,
      new_password: form.new_password,
      confirm_password: form.confirm_password
    })
    toast('密码修改成功')
    form.old_password = ''
    form.new_password = ''
    form.confirm_password = ''
    setTimeout(() => router.replace('/settings'), 900)
  } catch (e) {
    errorText.value = e?.message || '修改失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="sub-page">
    <SubHeader title="修改密码" />
    <div class="scroll">
      <div class="inner">
        <div class="card">
          <div class="field-label">原密码</div>
          <div class="field">
            <input v-model="form.old_password" :type="show.old ? 'text' : 'password'" maxlength="32" placeholder="请输入当前密码" autocomplete="current-password" />
            <button type="button" class="toggle" @click="show.old = !show.old">{{ show.old ? '隐藏' : '显示' }}</button>
          </div>

          <div class="field-label">新密码</div>
          <div class="field">
            <input v-model="form.new_password" :type="show.new ? 'text' : 'password'" maxlength="32" placeholder="6-32 位，建议字母与数字组合" autocomplete="new-password" />
            <button type="button" class="toggle" @click="show.new = !show.new">{{ show.new ? '隐藏' : '显示' }}</button>
          </div>

          <div class="field-label">确认新密码</div>
          <div class="field">
            <input v-model="form.confirm_password" :type="show.confirm ? 'text' : 'password'" maxlength="32" placeholder="请再次输入新密码" autocomplete="new-password" />
            <button type="button" class="toggle" @click="show.confirm = !show.confirm">{{ show.confirm ? '隐藏' : '显示' }}</button>
          </div>

          <div v-if="errorText" class="error">{{ errorText }}</div>
          <button class="submit" type="button" :disabled="submitting" @click="submit">{{ submitting ? '提交中…' : '确认修改' }}</button>
        </div>
        <div class="tip">修改成功后，其他设备可能需要重新登录。</div>
      </div>
    </div>
    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.sub-page {
  position: relative; flex: 1; width: 100%; height: 100%; display: flex; flex-direction: column;
  background: linear-gradient(180deg, #141821 0%, #191E28 100%); overflow: hidden; color: #F5F5F7;
}
.scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.scroll::-webkit-scrollbar { display: none; }
.inner { padding: 12px 10px 30px; }
.card { padding: 18px; border-radius: 16px; border: 1px solid #2C3444; background: #202530; }
.field-label { font-size: 12px; color: #B8B8C0; line-height: 1.3; }
.field { position: relative; height: 46px; margin-top: 7px; margin-bottom: 16px; border-radius: 10px; border: 1px solid #2C3444; background: #202530; display: flex; align-items: center; }
.field-label:last-of-type + .field { margin-bottom: 0; }
.field input { flex: 1; min-width: 0; height: 100%; padding: 0 46px 0 14px; border: 0; outline: 0; background: transparent; color: #F5F5F7; font-size: 14px; }
.field input::placeholder { color: #7A7A85; }
.toggle { position: absolute; right: 0; top: 0; width: 46px; height: 100%; border: 0; background: transparent; color: #7A7A85; font-size: 12px; cursor: pointer; }
.error { margin-top: 12px; text-align: center; font-size: 12px; color: #FF4D6D; line-height: 1.4; }
.submit { width: 100%; height: 46px; margin-top: 20px; border: 0; border-radius: 23px; background: #FF2C55; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; }
.submit:disabled { opacity: .6; }
.tip { margin-top: 14px; text-align: center; font-size: 11px; color: #7A7A85; line-height: 1.5; }
.toast { position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%); max-width: 80%; padding: 10px 16px; border-radius: 10px; background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95; }
</style>
