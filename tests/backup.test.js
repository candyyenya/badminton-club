import test from 'node:test'
import assert from 'node:assert/strict'
import { exportBackup, importBackup } from '../app/backup.js'
import { calculate } from '../app/ledger.js'
import { sample } from '../app/demo.js'

test('JSON 期初備份保留帳戶、庫存及歷史人次', () => {
  const data = structuredClone(sample)
  data.entries = [{ id: 'start', type: 'opening', source: 'cash', day: '2026-12-07', amount: 150 }]
  data.batches[0].opening = 3
  Object.assign(data.events[0], { status: 'legacy', extraGuests: 2 })
  const restored = importBackup(exportBackup(data))
  assert.deepEqual(restored, data)
  const totals = calculate(restored)
  assert.equal(totals.funds.cash, 150)
  assert.equal(totals.inventory.get('batch-1'), 3)
  assert.equal(totals.monthly.get('2026-12').visits, 6)
})

test('JSON 拒絕截斷、版本不符、缺表及無效帳務', () => {
  const backup = JSON.parse(exportBackup(sample))
  assert.throws(() => importBackup('{'), /無法讀取 JSON/)
  assert.throws(() => importBackup(JSON.stringify({ ...backup, version: 2 })), /格式不符/)
  assert.throws(() => importBackup(JSON.stringify({ ...backup, document: null })), /不完整/)
  backup.document.batches[0].opening = -1
  assert.throws(() => importBackup(JSON.stringify(backup)), /期初庫存無效/)
})
