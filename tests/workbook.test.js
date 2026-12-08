import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { exportWorkbook, importWorkbook } from '../app/workbook.js'
import { calculate, empty } from '../app/ledger.js'
import { sample } from '../app/demo.js'

test('Excel 可完整往返，空白範本可讀取', async () => {
  for (const document of [sample, empty()]) {
    assert.deepEqual(await importWorkbook(await exportWorkbook(document)), document)
  }
})
test('支援 Excel 日期儲存格，拒絕公式及錯誤欄位', async () => {
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await exportWorkbook(sample))
  const sheet = book.getWorksheet('活動')
  sheet.getCell('B2').value = new Date('2026-12-03T00:00:00Z')
  assert.deepEqual(await importWorkbook(await book.xlsx.writeBuffer()), sample)
  sheet.getCell('E2').value = { formula: '1+1', result: 2 }
  await assert.rejects(importWorkbook(await book.xlsx.writeBuffer()), /公式/)
  sheet.getCell('A1').value = 'changed'
  await assert.rejects(importWorkbook(await book.xlsx.writeBuffer()), /工作表或欄位不符/)
})

test('舊帳期初數與歷史人次可備份還原，舊版範本仍可匯入', async () => {
  const document = structuredClone(sample)
  document.entries = [
    { id: 'opening-account', day: '2026-12-07', type: 'opening', amount: -30, account: 'acct-1' },
    { id: 'opening-cash', day: '2026-12-07', type: 'opening', amount: 150, source: 'cash' },
    { id: 'opening-venue', day: '2026-12-07', type: 'opening', amount: 500, source: 'venue' }
  ]
  document.batches[0].opening = 3
  document.batches[0].day = '2026-12-07'
  Object.assign(document.events[0], {
    status: 'legacy', extraGuests: 2, originalShare: 100, note: '示範舊帳',
    payments: [{ person: 'person-1', visits: 2 }, { person: 'person-4' }]
  })
  const restored = await importWorkbook(await exportWorkbook(document))
  assert.deepEqual(restored, document)
  const totals = calculate(restored)
  assert.deepEqual(totals.funds, { cash: 150, venue: 500, bonus: 0 })
  assert.equal(totals.balances.get('acct-1'), -30)
  assert.equal(totals.inventory.get('batch-1'), 3)
  assert.equal(totals.monthly.get('2026-12').visits, 5)
  assert.equal(totals.monthly.get('2026-12').income, 0)
  assert.equal(totals.monthly.get('2026-12').expense, 0)
  assert.equal(totals.attendance.get('person-1'), 2)
  assert.equal(totals.monthly.get('2026-12').legacy, 1)

  Object.assign(restored.events[1], {
    day: '2026-12-06', status: 'settled', venue: 0, payments: [{ person: 'person-1' }],
    usage: [{ batch: 'batch-1', quantity: 2 }]
  })
  const current = calculate(restored)
  assert.equal(current.inventory.get('batch-1'), 1)
  assert.equal(current.balances.get('acct-1'), -190)
  assert.equal(current.settlements.get('event-2').share, 160)
  assert.equal(current.monthly.get('2026-12').settled, 1)
  restored.events[1].usage[0].quantity = 4
  assert.throws(() => calculate(restored), /羽球庫存不足.*可用 3 顆/)

  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await exportWorkbook(sample))
  book.getWorksheet('羽球').spliceColumns(6, 1)
  book.getWorksheet('活動').spliceColumns(10, 3)
  assert.deepEqual(await importWorkbook(await book.xlsx.writeBuffer()), sample)
})
