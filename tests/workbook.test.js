import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { exportWorkbook, importWorkbook } from '../app/workbook.js'
import { empty } from '../app/ledger.js'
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
