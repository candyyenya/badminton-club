import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const demo = import.meta.env.VITE_DEMO === 'true'
export const client = !demo && url && key ? createClient(url, key, {
  auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true }
}) : null
let sampleData = demo ? structuredClone((await import('./demo.js')).sample) : null

export function normalizeUsername(value) {
  const username = value.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username)) {
    throw new Error('請輸入 3–32 個英文字母、數字、點、底線或連字號，開頭須為英文字母或數字。')
  }
  return username
}

export async function signIn(value, password) {
  const username = normalizeUsername(value)
  let response
  try {
    response = await fetch(url.replace(/\/$/, '') + '/functions/v1/admin-login', {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })
  } catch {
    throw new Error('目前無法連線到登入服務，請稍後再試。')
  }
  if (response.status === 429) throw new Error('登入嘗試過多，請稍後再試。')
  if (response.status === 401) throw new Error('登入失敗，請確認管理員帳號和密碼。')
  if (!response.ok) throw new Error('登入服務暫時無法使用，請確認 Supabase 登入函式已部署。')
  const { data, error } = await client.auth.setSession(await response.json())
  if (error || !data.user) throw new Error('登入階段無法建立，請重新登入。')
  return { id: data.user.id, username }
}

export async function renameAdmin(id, value) {
  const username = normalizeUsername(value)
  const { data, error } = await client.from('club_admin_logins').update({ username })
    .eq('user_id', id).select('username').maybeSingle()
  if (error?.code === '23505') throw new Error('這個帳號已有人使用。')
  if (error || !data) throw new Error('無法修改帳號，請確認你仍具有管理員權限。')
  return data.username
}

export async function changePassword(currentPassword, password) {
  const { error } = await client.auth.updateUser({ password, current_password: currentPassword })
  if (!error) return
  if (error.code === 'invalid_credentials') throw new Error('目前密碼不正確。')
  if (error.code === 'same_password') throw new Error('請選擇與目前不同的新密碼。')
  if (error.code === 'weak_password') throw new Error('新密碼未符合 Supabase 的強度要求。')
  if (error.code === 'reauthentication_needed') throw new Error('請重新登入，再修改密碼。')
  throw new Error('無法設定新密碼，請確認目前密碼和新密碼設定。')
}

export async function load() {
  if (demo) return { document: structuredClone(sampleData), revision: 0 }
  const { data, error } = await client.from('club_ledger').select('document,revision').eq('id', 1).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('此帳號未取得管理員權限。')
  return data
}

export async function save(document, revision) {
  if (demo) {
    sampleData = structuredClone(document)
    return { document, revision }
  }
  const { data, error } = await client.from('club_ledger')
    .update({ document, revision: revision + 1 }).eq('id', 1).eq('revision', revision)
    .select('document,revision').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('帳務已更新或權限已變更。請複製尚未儲存的內容，返回後重新整理再試。')
  return data
}
