import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const demo = import.meta.env.VITE_DEMO === 'true'
export const client = !demo && url && key ? createClient(url, key, {
  auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true }
}) : null
let sampleData = demo ? structuredClone((await import('./demo.js')).sample) : null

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
