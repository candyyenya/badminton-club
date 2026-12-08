import ExcelJS from 'exceljs'
import { calculate, empty } from './ledger.js'

const sheets = {
  accounts: ['帳戶', ['id', 'name', 'kind']],
  people: ['名單', ['id', 'name', 'kind', 'account']],
  entries: ['金流', ['id', 'day', 'type', 'amount', 'account', 'source', 'note']],
  batches: ['羽球', ['id', 'day', 'name', 'quantity', 'paid']],
  events: ['活動', ['id', 'day', 'name', 'status', 'venue', 'source', 'prepaid', 'payments', 'usage']]
}
const extensions = { people: ['hidden'], batches: ['opening', 'hidden'], events: ['extraGuests', 'originalShare', 'note'] }
const nested = ['payments', 'usage']

export async function exportWorkbook(data) {
  calculate(data)
  const book = new ExcelJS.Workbook()
  for (const [key, [title, required]] of Object.entries(sheets)) {
    const columns = [...required, ...(extensions[key] ?? [])]
    const sheet = book.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] })
    sheet.columns = columns.map(header => ({ header, width: nested.includes(header) ? 50 : 22 }))
    sheet.getRow(1).font = { bold: true }
    for (const record of data[key]) {
      sheet.addRow(columns.map(column => nested.includes(column) ? JSON.stringify(record[column]) : record[column]))
    }
  }
  return book.xlsx.writeBuffer()
}

export async function importWorkbook(buffer) {
  if (buffer.byteLength > 5_000_000) throw new Error('Excel 檔案須小於 5 MB')
  const book = new ExcelJS.Workbook()
  try {
    await book.xlsx.load(buffer)
  } catch {
    throw new Error('無法讀取這份 Excel。請選擇 App 匯出的 .xlsx，或改用 .json 備份匯入。')
  }
  const data = empty()
  for (const [key, [title, required]] of Object.entries(sheets)) {
    const sheet = book.getWorksheet(title)
    const count = sheet?.getRow(1).actualCellCount
    const columns = [...required, ...(extensions[key] ?? [])].slice(0, count)
    if (!sheet || count < required.length || count !== columns.length
      || columns.some((column, index) => sheet.getRow(1).getCell(index + 1).value !== column)) {
      throw new Error('工作表或欄位不符：' + title)
    }
    if (sheet.rowCount > 20_001) throw new Error('工作表超過 20,000 筆：' + title)
    sheet.eachRow((row, index) => {
      if (index === 1) return
      const record = {}
      for (const [offset, column] of columns.entries()) {
        let value = row.getCell(offset + 1).value
        if (value === null || value === '') continue
        if (value instanceof Date && column === 'day') value = value.toISOString().slice(0, 10)
        if (column === 'hidden' && [true, false, 0, 1].includes(value)) {
          record.hidden = Boolean(value)
          continue
        }
        if (typeof value !== 'string' && typeof value !== 'number') throw new Error(title + '第 ' + index + ' 列含有公式或不支援的值')
        record[column] = nested.includes(column) ? JSON.parse(value) : value
      }
      data[key].push(record)
    })
  }
  calculate(data)
  return data
}
