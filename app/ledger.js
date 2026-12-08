export const empty = () => ({ people: [], accounts: [], entries: [], batches: [], events: [] })
export const collections = Object.keys(empty())
const fundSources = ['cash', 'venue', 'bonus']
const paymentSources = [...fundSources, 'venueCombined']
export const sourceNames = { cash: '現金', venue: '球場儲值', bonus: '贈送額度', venueCombined: '球場可用額度' }
export const stateNames = { pending: '未結算', settled: '已結算', rest: '休息', legacy: '舊表紀錄' }
export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
}

function requireThat(condition, message) {
  if (!condition) throw new Error(message)
}
const integer = (value, minimum = 0) => Number.isSafeInteger(value) && value >= minimum && value <= 100_000_000
const named = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 100
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value)
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value
}
function gcd(left, right) {
  while (right !== 0n) [left, right] = [right, left % right]
  return left
}
const rounded = (numerator, denominator) => Number((2n * numerator + denominator) / (2n * denominator))

function index(rows, label) {
  const result = new Map()
  for (const row of rows) {
    requireThat(row && named(row.id) && !result.has(row.id), label + '識別碼重複或無效')
    result.set(row.id, row)
  }
  return result
}

export function calculate(data) {
  requireThat(data && collections.every(key => Array.isArray(data[key])), '資料表格式錯誤')
  const accounts = index(data.accounts, '帳戶')
  const people = index(data.people, '名單')
  const entries = index(data.entries, '金流')
  const batches = index(data.batches, '批次')
  index(data.events, '活動')
  const balances = new Map()
  const inventory = new Map()
  const attendance = new Map()
  const settlements = new Map()
  const monthly = new Map()
  const funds = { cash: 0, venue: 0, bonus: 0 }
  const prepaid = new Set()
  const venueMovements = []

  function month(day) {
    const key = day.slice(0, 7)
    if (!monthly.has(key)) monthly.set(key, {
      income: 0, expense: 0, venue: 0, bonus: 0, visits: 0, settled: 0, legacy: 0, byPerson: new Map(),
      venueFlow: { venue: { income: 0, expense: 0 }, bonus: { income: 0, expense: 0 } }
    })
    return monthly.get(key)
  }
  function post(day, source, amount) {
    if (source !== 'cash') {
      venueMovements.push({ day, source, amount })
      return
    }
    funds.cash += amount
    month(day)[amount >= 0 ? 'income' : 'expense'] += Math.abs(amount)
  }
  function postVenue(day, source, amount) {
    funds[source] += amount
    const summary = month(day)
    summary[source] += amount
    summary.venueFlow[source][amount >= 0 ? 'income' : 'expense'] += Math.abs(amount)
  }
  function credit(id, amount) {
    balances.set(id, balances.get(id) + amount)
  }
  for (const account of accounts.values()) {
    requireThat(named(account.name) && ['member', 'guest'].includes(account.kind), '帳戶名稱或類型無效')
    balances.set(account.id, 0)
  }
  for (const person of people.values()) {
    requireThat(named(person.name) && accounts.get(person.account)?.kind === person.kind, '名單與公積金帳戶類型不符')
    requireThat(person.hidden == null || typeof person.hidden === 'boolean', '名單隱藏值無效')
    attendance.set(person.id, 0)
  }

  for (const entry of entries.values()) {
    const { day, amount, type, account, source } = entry
    requireThat(date(day) && (type === 'opening' ? integer(amount, -100_000_000) : integer(amount, 1)), '金流日期或金額無效')
    requireThat(entry.note == null || (typeof entry.note === 'string' && entry.note.length <= 100), '金流備註格式無效')
    switch (type) {
      case 'opening':
        requireThat(account ? accounts.has(account) && !source : fundSources.includes(source), '期初餘額須對應單一帳戶或資金來源')
        if (account) credit(account, amount)
        else funds[source] += amount
        break
      case 'deposit':
        requireThat(accounts.has(account), '儲值帳戶不存在')
        credit(account, amount)
        post(day, 'cash', amount)
        break
      case 'venueTopup':
        post(day, 'cash', -amount)
        post(day, 'venue', amount)
        break
      case 'venueBonus':
        post(day, 'bonus', amount)
        break
      case 'venuePrepaid':
        requireThat(paymentSources.includes(source), '預扣付款來源無效')
        post(day, source, -amount)
        break
      case 'cashIn':
      case 'cashOut':
        post(day, 'cash', type === 'cashIn' ? amount : -amount)
        break
      default:
        throw new Error('不支援的金流類型')
    }
  }

  for (const batch of batches.values()) {
    requireThat(date(batch.day) && named(batch.name) && integer(batch.quantity, 1) && integer(batch.paid), '羽球批次資料無效')
    requireThat(batch.hidden == null || typeof batch.hidden === 'boolean', '批次隱藏值無效')
    if (batch.opening == null) {
      inventory.set(batch.id, batch.quantity)
      post(batch.day, 'cash', -batch.paid)
    } else {
      requireThat(integer(batch.opening) && batch.opening <= batch.quantity, '批次期初庫存無效')
      inventory.set(batch.id, batch.opening)
    }
  }

  const events = [...data.events].sort((a, b) => String(a.day).localeCompare(String(b.day)) || a.id.localeCompare(b.id))
  for (const event of events) {
    const { day, status, venue, source, payments, usage } = event
    requireThat(date(day) && named(event.name) && Object.hasOwn(stateNames, status) && integer(venue)
      && paymentSources.includes(source) && Array.isArray(payments) && Array.isArray(usage), '活動資料無效')
    if (status === 'rest') {
      requireThat(!payments.length && !usage.length && !venue && !event.prepaid, '休息活動不可登記出席、耗球或場地費')
      continue
    }
    const legacy = status === 'legacy'
    if (legacy) {
      requireThat(event.extraGuests == null || integer(event.extraGuests) && event.extraGuests <= 100, '舊表未記名出席人次無效')
      requireThat(event.originalShare == null || integer(event.originalShare), '舊表分攤無效')
      requireThat(event.note == null || (typeof event.note === 'string' && event.note.length <= 500), '舊表備註格式無效')
      requireThat(!event.prepaid, '舊表活動不需連結新的預扣紀錄')
      const summary = month(day)
      summary.visits += event.extraGuests ?? 0
      summary.legacy++
    }
    const roster = index(payments.map(row => ({ ...row, id: row.person })), '出席')
    for (const payment of roster.values()) {
      const person = people.get(payment.person)
      requireThat(person, '出席者不存在')
      if (!legacy && person.kind === 'guest') {
        requireThat(integer(payment.amount) && ['cash', 'balance'].includes(payment.method), '臨打收費無效')
      }
      const visits = legacy ? payment.visits ?? 1 : 1
      requireThat(integer(visits, 1) && visits <= 100, '出席人次無效')
      attendance.set(person.id, attendance.get(person.id) + visits)
      const summary = month(day)
      summary.visits += visits
      summary.byPerson.set(person.id, (summary.byPerson.get(person.id) || 0) + visits)
    }
    if (event.prepaid) {
      const record = entries.get(event.prepaid)
      requireThat(record?.type === 'venuePrepaid' && record.amount === venue && record.source === source
        && !prepaid.has(record.id), '預扣紀錄須符合金額及來源，且只能連結一次')
      prepaid.add(record.id)
    }
    const allocations = index(usage.map(row => ({ ...row, id: row.batch })), '耗球批次')
    for (const row of allocations.values()) {
      const batch = batches.get(row.batch)
      requireThat(batch, '找不到耗球批次')
      requireThat(legacy || batch.opening != null || batch.day <= day, '活動日期早於購入日：' + batch.name)
      requireThat(integer(row.quantity, 1) && row.quantity <= batch.quantity, '耗球顆數無效：' + batch.name)
    }
    if (status !== 'settled') continue
    requireThat(roster.size > 0, '結算至少需要一位出席者')

    // Keep fractional batch costs exact until the per-person amount is rounded.
    let numerator = 0n
    let denominator = 1n
    for (const { batch: id, quantity } of allocations.values()) {
      const batch = batches.get(id)
      const remaining = inventory.get(id)
      requireThat(remaining >= quantity, '羽球庫存不足：' + batch.name + '（可用 ' + remaining + ' 顆）')
      const size = BigInt(batch.quantity)
      numerator = numerator * size + denominator * BigInt(batch.paid) * BigInt(quantity)
      denominator *= size
      const divisor = gcd(numerator, denominator)
      numerator /= divisor
      denominator /= divisor
      inventory.set(id, remaining - quantity)
    }
    const shuttleCents = rounded(numerator * 100n, denominator)
    const share = rounded(BigInt(venue) * denominator + numerator, BigInt(roster.size) * denominator)
    let collected = 0
    for (const payment of roster.values()) {
      const person = people.get(payment.person)
      const charge = person.kind === 'member' ? share : payment.amount
      if (person.kind === 'guest' && payment.method === 'cash') post(day, 'cash', charge)
      else credit(person.account, -charge)
      collected += charge
    }
    if (!event.prepaid) post(day, source, -venue)
    month(day).settled++
    settlements.set(event.id, { share, shuttleCents, collected, headcount: roster.size })
  }
  // Combined payments use the bonus available on their payment date, after earlier
  // movements. Same-day deposits and prepayments precede activity settlement.
  for (const { day, source, amount } of venueMovements.sort((a, b) => a.day.localeCompare(b.day))) {
    if (source === 'venueCombined') {
      const bonusUsed = Math.min(Math.max(funds.bonus, 0), -amount)
      if (bonusUsed > 0) postVenue(day, 'bonus', -bonusUsed)
      if (amount + bonusUsed !== 0) postVenue(day, 'venue', amount + bonusUsed)
    } else postVenue(day, source, amount)
  }
  return { balances, inventory, attendance, settlements, monthly, funds }
}
