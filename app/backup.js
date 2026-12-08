import { calculate, collections } from './ledger.js'

const format = 'badminton-club-backup'
const version = 1
export const maxBackupBytes = 5_000_000

export function exportBackup(document) {
  calculate(document)
  return JSON.stringify({ format, version, document }, null, 2)
}

export function importBackup(contents) {
  let backup
  try {
    backup = JSON.parse(contents.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('無法讀取 JSON 備份，請重新下載完整的 .json 檔案。')
  }
  if (backup?.format !== format || backup.version !== version) {
    throw new Error('備份格式不符，請選擇羽球團 App 的 JSON 備份檔。')
  }
  const { document } = backup
  if (!document || collections.some(key => !Array.isArray(document[key]) || document[key].length > 20_000)) {
    throw new Error('備份資料表不完整，或其中一表超過 20,000 筆。')
  }
  calculate(document)
  return document
}
