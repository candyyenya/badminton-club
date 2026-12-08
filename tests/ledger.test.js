import test from 'node:test'
import assert from 'node:assert/strict'
import { calculate, empty } from '../app/ledger.js'
import { sample } from '../app/demo.js'

const scenario = () => structuredClone(sample)
const day = '2026-12-03'
test('團員共用餘額但分開計算出席，臨打計入分母並可另訂實收', () => {
  const result = calculate(scenario())
  assert.deepEqual(result.settlements.get('event-1'), { share: 240, shuttleCents: 16000, collected: 980, headcount: 4 })
  assert.equal(result.balances.get('acct-1'), 2520)
  assert.equal(result.balances.get('acct-2'), 60)
  assert.equal(result.balances.get('acct-3'), 500)
  for (const id of ['person-1', 'person-2', 'person-3', 'person-4']) assert.equal(result.attendance.get(id), 1)
  assert.deepEqual(result.funds, { cash: 1100, venue: 1200, bonus: 300 })
  assert.equal(result.inventory.get('batch-1'), 10)
  const month = result.monthly.get('2026-12')
  assert.deepEqual([month.income, month.expense, month.visits, month.settled], [4060, 2960, 4, 1])
})
test('更正儲值只套用新金額，現金及球場額度維持獨立', () => {
  const data = scenario()
  data.entries[0].amount = 3100
  data.entries[3].amount = 1800
  data.entries[4].amount = 500
  const result = calculate(data)
  assert.equal(result.balances.get('acct-1'), 2620)
  assert.deepEqual(result.funds, { cash: 1400, venue: 1000, bonus: 500 })
})
test('臨打預繳扣款、公積金負數與現金分開計算', () => {
  const data = scenario()
  data.events[0].venue = 1800
  Object.assign(data.events[0].payments[3], { method: 'balance', amount: 550 })
  const result = calculate(data)
  assert.equal(result.balances.get('acct-3'), -50)
  assert.equal(result.balances.get('acct-2'), -190)
  assert.equal(result.funds.cash, 840)
  assert.equal(result.funds.venue, 200)
})
test('不同批次按原購入單價分攤，精確四捨五入至整數', () => {
  const data = scenario()
  data.batches.push({ id: 'batch-2', day, name: '新批次', quantity: 3, paid: 242 })
  Object.assign(data.events[0], { venue: 802, usage: [{ batch: 'batch-1', quantity: 1 }, { batch: 'batch-2', quantity: 3 }] })
  const result = calculate(data)
  assert.equal(result.settlements.get('event-1').share, 281)
  assert.equal(result.inventory.get('batch-1'), 11)
  assert.equal(result.inventory.get('batch-2'), 0)
  data.batches = [{ id: 'b1', day, name: '三顆', quantity: 3, paid: 1 }, { id: 'b2', day, name: '六顆', quantity: 6, paid: 1 }]
  Object.assign(data.events[0], { venue: 0, usage: [{ batch: 'b1', quantity: 1 }, { batch: 'b2', quantity: 1 }], payments: [{ person: 'person-1' }] })
  assert.equal(calculate(data).settlements.get('event-1').share, 1)
})
test('改同一場歷史活動只保留重算後的扣款、出席及庫存', () => {
  const data = scenario()
  calculate(data)
  data.events[0].payments.pop()
  data.events[0].usage[0].quantity = 1
  const result = calculate(data)
  assert.equal(result.inventory.get('batch-1'), 11)
  assert.equal(result.balances.get('acct-1'), 2414)
  assert.equal(result.attendance.get('person-4'), 0)
  assert.equal(result.funds.venue, 1200)
  assert.equal(calculate(data).balances.get('acct-1'), 2414)
  data.events[0].status = 'pending'
  const pending = calculate(data)
  assert.equal(pending.balances.get('acct-1'), 3000)
  assert.equal(pending.inventory.get('batch-1'), 12)
  assert.equal(pending.attendance.get('person-1'), 1)
  Object.assign(data.events[0], { status: 'rest', venue: 0, payments: [], usage: [] })
  assert.equal(calculate(data).attendance.get('person-1'), 0)
})
test('場地預扣只扣一次，得從贈送額度扣除', () => {
  const data = scenario()
  data.entries.push({ id: 'advance', day: '2026-11-01', type: 'venuePrepaid', source: 'bonus', amount: 200 })
  Object.assign(data.events[0], { venue: 200, source: 'bonus', prepaid: 'advance' })
  const result = calculate(data)
  assert.equal(result.funds.bonus, 100)
  assert.equal(result.monthly.get('2026-11').bonus, -200)
  assert.equal(result.monthly.get('2026-12').bonus, 300)
  assert.deepEqual(result.monthly.get('2026-11').venueFlow.bonus, { income: 0, expense: 200 })
  assert.deepEqual(result.monthly.get('2026-12').venueFlow.bonus, { income: 300, expense: 0 })
  assert.equal(result.settlements.get('event-1').share, 90)
  Object.assign(data.events[1], { venue: 200, source: 'bonus', prepaid: 'advance' })
  assert.throws(() => calculate(data), /只能連結一次/)
  delete data.events[1].prepaid
  data.events[0].venue = 201
  assert.throws(() => calculate(data), /符合金額/)
})
test('拒絕重複出席、重複批次、超賣、早於購入日期、無人結算及無效欄位', () => {
  const edits = [
    [d => d.events[0].payments.push({ person: 'person-1' }), /出席識別碼/],
    [d => d.events[0].usage.push({ batch: 'batch-1', quantity: 1 }), /批次識別碼/],
    [d => d.events.push({ ...d.events[0], id: 'third', usage: [{ batch: 'batch-1', quantity: 11 }] }), /庫存不足/],
    [d => { d.batches[0].day = '2026-12-04' }, /活動日期早於購入日/],
    [d => { d.events[0].payments = [] }, /至少需要/],
    [d => { d.events[0].day = '2026-02-30' }, /活動資料/],
    [d => { d.entries[0].amount = -1 }, /金流日期或金額/]
  ]
  for (const [edit, pattern] of edits) {
    const data = scenario()
    edit(data)
    assert.throws(() => calculate(data), pattern)
  }
  assert.deepEqual(calculate(empty()).funds, { cash: 0, venue: 0, bonus: 0 })
})


test('合併球場扣款先用當天贈送額度，再扣本金，未來的贈送額度保留', () => {
  const data = scenario()
  data.events[0].source = 'venueCombined'
  data.entries.push({ id: 'future-bonus', day: '2026-12-12', type: 'venueBonus', amount: 90 })
  const result = calculate(data)
  assert.deepEqual(result.funds, { cash: 1100, venue: 1500, bonus: 90 })
  assert.deepEqual(result.monthly.get('2026-12').venueFlow, {
    venue: { income: 2000, expense: 500 },
    bonus: { income: 390, expense: 300 }
  })
  assert.equal(result.settlements.get('event-1').share, 240)
})

test('球場合併預扣只在付款日扣款，連結活動後不重複扣除', () => {
  const data = scenario()
  data.entries.push({ id: 'combined', day: '2026-12-02', type: 'venuePrepaid', source: 'venueCombined', amount: 800 })
  Object.assign(data.events[0], { source: 'venueCombined', prepaid: 'combined' })
  const result = calculate(data)
  assert.equal(result.funds.venue, 1500)
  assert.equal(result.funds.bonus, 0)
  assert.equal(result.settlements.get('event-1').share, 240)
  data.events[0].status = 'pending'
  assert.deepEqual(calculate(data).funds, { cash: 840, venue: 1500, bonus: 0 })
})
