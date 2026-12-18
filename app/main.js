import './style.css'
import { calculate, empty, sourceNames, stateNames, today } from './ledger.js'
import { changePassword, client, demo, load, renameAdmin, save, signIn } from './store.js'
import { icon } from './icons.js'
import { exportBackup, importBackup, maxBackupBytes } from './backup.js'

const root = document.querySelector('#app')
const dialog = document.querySelector('#editor')
const notice = document.querySelector('#notice')
dialog.addEventListener('close', () => {
  if (!dialog.open) dialog.replaceChildren()
})
const paymentOptions = current => ({
  cash: sourceNames.cash, venueCombined: sourceNames.venueCombined,
  ...(['venue', 'bonus'].includes(current) ? { [current]: sourceNames[current] } : {})
})
const money = value => 'NT$ ' + new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 }).format(value)
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const uid = () => crypto.randomUUID()
const entryNames = {
  deposit: '帳戶儲值', venueTopup: '球場儲值', venueBonus: '球場贈送',
  venuePrepaid: '預扣場地費', cashIn: '其他現金收入', cashOut: '其他現金支出'
}
const activityOptions = Object.fromEntries(Object.entries(stateNames).filter(([status]) => status !== 'legacy'))
const kinds = { member: '團員', guest: '臨打朋友' }
const tabs = [
  ['home', '首頁'], ['calendar', '活動'], ['people', '團員'], ['box', '庫存'], ['chart', '報表']
]
let snapshot, result, adminProfile, page = 'home', month = today().slice(0, 7), filterMonth = '', filterStatus = ''
let timer
function message(text, error = false) {
  notice.textContent = text
  notice.className = error ? 'error' : ''
  clearTimeout(timer)
  if (text) timer = setTimeout(() => { notice.textContent = '' }, 7500)
}
const action = (label, name, id = '', cls = 'secondary') =>
  '<button type="button" class="' + cls + '" data-action="' + name + '" data-id="' + esc(id) + '">' + label + '</button>'
const nav = (label, name, cls = 'secondary') => action(label, 'navigate', name, cls)
const sorted = rows => [...rows].sort((a, b) => b.day.localeCompare(a.day))
const title = (name, sub, buttons = '') => '<div class="page-title"><div><h1>' + name + '</h1><p>' + sub + '</p></div>' + buttons + '</div>'
const heading = (name, button = '') => '<div class="section-head"><h2>' + name + '</h2>' + button + '</div>'
const blank = text => '<div class="empty">' + text + '</div>'
function row(name, sub, end, mark = '', emphasis = '') {
  return '<div class="list-row">' + (mark ? '<span class="row-icon">' + mark + '</span>' : '') +
    '<div class="row-info"><strong>' + name + '</strong><small>' + sub + '</small></div><div class="row-end ' + emphasis + '">' + end + '</div></div>'
}
function activityRows(events) {
  return events.map(event => {
    const settled = result.settlements.get(event.id)
    const label = esc(event.name) + ' <span class="pill ' + esc(event.status) + '">' + stateNames[event.status] + '</span>'
    const legacy = event.status === 'legacy'
    const visits = legacy ? event.payments.reduce((sum, payment) => sum + (payment.visits ?? 1), event.extraGuests ?? 0) : event.payments.length
    const sub = esc(event.day) + (event.status === 'rest' ? '' : ' ・ ' + visits + (legacy ? ' 人次' : ' 人出席') +
      (settled ? ' ・ 每人 ' + money(settled.share) : ''))
    return row(label, sub, action(legacy ? '查看' : '編輯', 'event', event.id, 'quiet'), icon('calendar'))
  }).join('') || blank('沒有符合條件的活動。')
}

function isRemovedBatch(batch) {
  return batch.hidden && result.inventory.get(batch.id) === 0
}

function lowAccounts() {
  return snapshot.document.accounts.filter(a => a.kind === 'member' && result.balances.get(a.id) < 200)
}
const tile = (name, value, detail, glyph) => '<div class="metric"><div class="metric-label">' +
  '<span class="row-icon">' + icon(glyph) + '</span>' + name + '</div><strong>' + value + '</strong><small>' + detail + '</small></div>'
function venueBalanceTile() {
  return tile(sourceNames.venueCombined, money(result.funds.venue + result.funds.bonus), '含儲值與贈送額度', 'wallet')
}
function dashboard() {
  const data = snapshot.document
  const current = result.monthly.get(today().slice(0, 7))
  const low = lowAccounts()
  const units = [...result.inventory.values()].reduce((sum, count) => sum + count, 0)
  return title('財務總覽', '掌握團務收支、羽球庫存與近期活動。', action(icon('plus') + '新增活動', 'event', '', 'primary')) +
    '<section class="hero" aria-label="現金摘要"><div class="hero-main"><span class="hero-label">' + icon('wallet') + '現金可用餘額</span><strong>' +
    money(result.funds.cash) + '</strong><span class="hero-month">' + today().slice(0, 7).replace('-', ' 年 ') + ' 月</span></div>' +
    '<div class="hero-side"><div><span>本月收入</span><strong>' + money(current?.income ?? 0) + '</strong></div>' +
    '<div><span>本月支出</span><strong>' + money(current?.expense ?? 0) + '</strong></div></div></section>' +
    '<div class="metrics two">' + venueBalanceTile() +
    tile('羽球庫存', units + ' <em>顆</em>', data.batches.filter(batch => !isRemovedBatch(batch)).length + ' 個購入批次', 'box') + '</div>' +
    (low.length ? '<div class="low">' + icon('alert') + '<div><strong>' + low.length + ' 個公積金帳戶低於 NT$ 200</strong><small>' +
    low.slice(0, 3).map(a => esc(a.name)).join('、') + '</small></div>' + nav('查看帳戶', 'people', 'quiet') + '</div>' : '') +
    '<section>' + heading('近期活動', nav('所有活動 ' + icon('arrow'), 'calendar', 'quiet')) +
    '<div class="card">' + activityRows(sorted(data.events).slice(0, 4)) + '</div></section>' +
    '<section>' + heading('帳務操作') + '<div class="quick">' + action(icon('plus') + '登記儲值', 'entry', 'deposit') +
    action(icon('wallet') + '球場與現金', 'navigate', 'funds') + action(icon('box') + '登記購球', 'batch') + '</div></section>'
}
function activities() {
  const records = sorted(snapshot.document.events).filter(event => (!filterMonth || event.day.startsWith(filterMonth)) && (!filterStatus || event.status === filterStatus))
  return title('活動紀錄', '登記出席、耗球及場地費，查詢歷史結算。', action(icon('plus') + '新增活動', 'event', '', 'primary')) +
    '<div class="filters activity-filters">' + input('月份', 'activityMonth', filterMonth, 'month', false) +
    select('狀態', 'activityStatus', { '': '全部狀態', ...stateNames }, filterStatus) + '</div><div class="card">' + activityRows(records) + '</div>'
}
function people() {
  const { people, accounts } = snapshot.document
  const personRow = p => row(esc(p.name),
    esc(accounts.find(a => a.id === p.account).name) + ' ・ ' + result.attendance.get(p.id) + ' 次出席',
    p.hidden ? action('恢復', 'togglePerson', p.id, 'quiet')
      : action('編輯', 'person', p.id, 'quiet') + action('隱藏', 'togglePerson', p.id, 'quiet'), icon('people'))
  const roster = kind => people.filter(p => p.kind === kind && !p.hidden).map(personRow).join('')
  const hidden = people.filter(p => p.hidden)
  return title('團員與臨打', '管理出席名單、共用公積金與臨打預繳。', action(icon('plus') + '新增名單', 'person', '', 'primary')) +
    '<section>' + heading('帳戶', '<div class="quick">' + action('新增帳戶', 'account') + action('儲值', 'entry', 'deposit') + '</div>') +
    '<div class="card">' + (accounts.map(a => {
      const balance = result.balances.get(a.id)
      const low = a.kind === 'member' && balance < 200
      return row(esc(a.name), kinds[a.kind] + ' ・ ' + people.filter(p => p.account === a.id).length + ' 人使用' + (low ? ' ・ 餘額偏低' : ''),
        '<strong>' + money(balance) + '</strong>' + action('編輯', 'account', a.id, 'quiet'), icon('wallet'), low ? 'warning' : '')
    }).join('') || blank('新增帳戶後，即可建立團員或臨打名單。')) + '</div></section>' +
    '<section>' + heading('團員名單') + '<div class="card">' + (roster('member') || blank('尚未新增團員。')) + '</div></section>' +
    '<section>' + heading('臨打朋友') + '<div class="card">' + (roster('guest') || blank('尚未新增臨打朋友。')) + '</div></section>' +
    (hidden.length ? '<details class="hidden-roster"><summary>已隱藏名單（' + hidden.length + '）</summary>' +
      '<div class="card">' + hidden.map(personRow).join('') + '</div></details>' : '')
}
function stock() {
  const batches = sorted(snapshot.document.batches.filter(batch => !isRemovedBatch(batch)))
  return title('羽球庫存', '依購入批次管理數量與每顆成本。', action(icon('plus') + '登記購球', 'batch', '', 'primary')) +
    '<div class="card">' + (batches.map(b => {
      const remaining = result.inventory.get(b.id)
      const edit = b.opening == null ? action('編輯', 'batch', b.id, 'quiet') : ''
      const remove = remaining === 0 ? action('刪除', 'removeBatch', b.id, 'quiet danger') : ''
      return row(esc(b.name), esc(b.day) + ' ・ 每顆約 ' + money(b.paid / b.quantity) +
        (b.opening == null ? ' ・ 購入 ' + b.quantity + ' 顆' : ' ・ 期初 ' + b.opening + ' 顆'),
        '<strong>剩 ' + remaining + ' 顆</strong>' + edit + remove, icon('box'))
    }).join('') || blank('目前沒有顯示中的羽球批次。')) + '</div>'
}
function funds() {
  const { entries, accounts } = snapshot.document
  return title('球場與現金', '管理球場儲值、贈送額度及場地預扣。', action(icon('plus') + '新增金流', 'entry', '', 'primary')) +
    '<div class="metrics two">' + tile(sourceNames.cash, money(result.funds.cash), '目前餘額', 'wallet') + venueBalanceTile() + '</div>' +
    '<section>' + heading('金流紀錄') + '<div class="card">' + (sorted(entries).map(e => row(e.type === 'opening' ? '期初餘額' : entryNames[e.type],
      esc([e.day, accounts.find(a => a.id === e.account)?.name, sourceNames[e.source], e.note].filter(Boolean).join(' ・ ')),
      '<strong>' + money(e.amount) + '</strong>' + (e.type === 'opening' ? '' : action('編輯', 'entry', e.id, 'quiet')), icon('wallet'))).join('') || blank('尚未記錄金流。')) + '</div></section>'
}
function reports() {
  const stats = result.monthly.get(month)
  const roster = snapshot.document.people
  const venueIncome = (stats?.venueFlow.venue.income ?? 0) + (stats?.venueFlow.bonus.income ?? 0)
  const venueExpense = (stats?.venueFlow.venue.expense ?? 0) + (stats?.venueFlow.bonus.expense ?? 0)
  return title('月報與備份', '查看每月收支、出席人次並管理 Excel 備份。') +
    '<div class="filters">' + input('統計月份', 'reportMonth', month, 'month') + '</div>' +
    '<div class="metrics">' + tile('現金收入', money(stats?.income ?? 0), '本月實收現金', 'wallet') +
    tile('現金支出', money(stats?.expense ?? 0), '本月實付現金', 'wallet') +
    tile('出席', (stats?.visits ?? 0) + ' <em>人次</em>', '已結算 ' + (stats?.settled ?? 0) + ' 場' + (stats?.legacy ? ' ・ 舊表 ' + stats.legacy + ' 場' : ''), 'people') + '</div>' +
    '<section>' + heading('球場額度變動') + '<div class="card">' +
    row(sourceNames.venueCombined, '增加 ' + money(venueIncome) + ' ・ 使用 ' + money(venueExpense),
      '淨額 ' + money(venueIncome - venueExpense)) + '</div></section>' +
    '<section>' + heading('個人出席') + '<div class="card">' + (roster.map(p => row(esc(p.name), kinds[p.kind],
      (stats?.byPerson.get(p.id) ?? 0) + ' 次')).join('') || blank('尚未建立出席名單。')) + '</div></section>' +
    '<section>' + heading('匯入與備份') + '<div class="card backup"><p>支援 Excel 範本及 JSON 備份。匯入前會顯示筆數供你核對，確認後才會取代現有資料。</p><div class="quick">' +
    action('匯出完整備份', 'export') + action('匯出 JSON 備份', 'exportJson') + action('下載空白範本', 'template') +
    '<label class="secondary file-button">選擇匯入檔<input type="file" id="workbook" accept=".xlsx,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/json"></label></div></div></section>'
}
function adminSettings() {
  return title('帳號設定', '管理 App 的登入帳號和密碼。') + '<div class="card">' +
    row('管理員帳號', esc(adminProfile.username), action('變更帳號', 'renameAdmin', '', 'quiet'), icon('people')) +
    row('密碼', '更新下次登入使用的密碼。', action('變更密碼', 'changePassword', '', 'quiet')) + '</div>'
}

const screens = { home: dashboard, calendar: activities, people, box: stock, chart: reports, funds, settings: adminSettings }
function render() {
  const logo = '<span class="brand"><img alt="" src="' + import.meta.env.BASE_URL + 'icon.svg"><span>羽球團管理</span></span>'
  if (!snapshot) {
    root.innerHTML = '<header><div class="shell">' + logo + '</div></header><main class="shell auth"><section class="card"><h1>管理員登入</h1>' +
      (client ? '<form id="login">' + usernameInput() + input('密碼', 'password', '', 'password', true, 'autocomplete="current-password" maxlength="1024"') +
      '<button class="primary">登入</button><p class="form-error" role="alert"></p></form>' : '<p>請先設定 Supabase 連線，再部署正式版本。</p>') + '</section></main>'
    return
  }
  root.innerHTML = '<header><div class="shell">' + logo + '<div class="header-end">' +
    (demo ? '<span class="demo">虛構資料 · 示範</span>' : nav('帳號設定', 'settings', 'header-button') +
      action('登出', 'logout', '', 'header-button')) +
    '</div></div></header><main class="shell">' + screens[page]() + '</main>' +
    '<nav aria-label="主要導覽"><div>' + tabs.map(([id, label]) => '<button data-action="navigate" data-id="' + id + '"' +
    (page === id ? ' aria-current="page"' : '') + '>' + icon(id) + '<span>' + label + '</span></button>').join('') + '</div></nav>'
}

function input(label, name, value = '', type = 'text', required = true, extra = '') {
  return '<label>' + label + '<input name="' + esc(name) + '" type="' + type + '" value="' + esc(value) + '"' +
    (required ? ' required' : '') + ' ' + extra + '></label>'
}
const usernameInput = (value = '') => input('管理員帳號', 'username', value, 'text', true,
  'autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32"')
const number = (label, name, value, min = 0) => input(label, name, value, 'number', true, 'min="' + min + '" max="100000000" step="1" inputmode="numeric"')
const shortText = (label, name, value) => input(label, name, value, 'text', true, 'maxlength="100"')
function select(label, name, choices, value, attributes = '') {
  return '<label>' + label + '<select name="' + esc(name) + '" ' + attributes + '>' + Object.entries(choices).map(([id, text]) =>
    '<option value="' + esc(id) + '"' + (id === value ? ' selected' : '') + '>' + esc(text) + '</option>').join('') + '</select></label>'
}
const options = rows => Object.fromEntries(rows.map(item => [item.id, item.name]))
function editor(label, fields, onSubmit, afterRender, submitLabel = '儲存') {
  dialog.innerHTML = '<form><div class="dialog-title"><h2>' + label + '</h2>' +
    '<button type="button" data-close aria-label="關閉" class="quiet">✕</button></div><div class="dialog-body">' + fields +
    '<p class="form-error" role="alert"></p></div><div class="dialog-actions"><button type="button" class="secondary" data-close>取消</button>' +
    '<button class="primary">' + submitLabel + '</button></div></form>'
  const form = dialog.querySelector('form')
  form.querySelectorAll('[data-close]').forEach(button => button.onclick = () => dialog.close())
  let busy = false
  dialog.oncancel = event => { if (busy) event.preventDefault() }
  form.onsubmit = async event => {
    event.preventDefault()
    if (busy) return
    const controls = [...form.querySelectorAll('button')]
    busy = true
    controls.forEach(button => { button.disabled = true })
    form.querySelector('.form-error').textContent = ''
    try {
      await onSubmit(new FormData(form))
      dialog.close()
      message('已儲存')
    } catch (error) {
      form.querySelector('.form-error').textContent = error.message
      form.querySelector('.form-error').scrollIntoView({ block: 'nearest' })
    } finally {
      busy = false
      controls.forEach(button => { button.disabled = false })
    }
  }
  afterRender?.(form)
  if (!dialog.open) dialog.showModal()
}
async function commit(data) {
  const next = calculate(data)
  for (const batch of data.batches) {
    if (batch.hidden && next.inventory.get(batch.id) > 0) delete batch.hidden
  }
  const active = snapshot
  const updated = await save(data, active.revision)
  if (snapshot !== active) return
  snapshot = updated
  result = next
  render()
}
function write(collection, record) {
  const data = structuredClone(snapshot.document)
  const position = data[collection].findIndex(item => item.id === record.id)
  if (position === -1) data[collection].push(record)
  else data[collection][position] = record
  return commit(data)
}
function editAccount(id) {
  const record = snapshot.document.accounts.find(a => a.id === id)
  const kind = record?.kind || 'member'
  editor(record ? '編輯帳戶' : '新增帳戶', shortText('帳戶名稱', 'name', record?.name) +
    select('帳戶類型', 'kind', kinds, kind, record ? 'disabled' : ''), form =>
    write('accounts', { id: id || uid(), name: form.get('name').trim(), kind: record ? kind : form.get('kind') }))
}
function editPerson(id) {
  const data = snapshot.document
  if (!data.accounts.length) { editAccount(''); return }
  const record = data.people.find(p => p.id === id)
  const fixed = record && data.events.some(event => event.status === 'settled' && event.payments.some(p => p.person === id))
  const choices = Object.fromEntries(data.accounts.map(a => [a.id, kinds[a.kind] + ' · ' + a.name]))
  editor(record ? '編輯名單' : '新增名單', shortText('姓名或暱稱', 'name', record?.name) +
    select('使用帳戶', 'account', choices, record?.account, fixed ? 'disabled' : '') +
    (fixed ? '<p class="hint">此人已有結算紀錄，帳戶已鎖定以保留歷史扣款。</p>' : ''), form => {
    const account = data.accounts.find(a => a.id === (fixed ? record.account : form.get('account')))
    return write('people', { ...record, id: id || uid(), name: form.get('name').trim(), kind: account.kind, account: account.id })
  })
}
async function togglePerson(id) {
  const person = snapshot.document.people.find(p => p.id === id)
  if (!person) return
  await write('people', { ...person, hidden: !person.hidden })
  message(person.hidden ? '已恢復到名單' : '已隱藏')
}

function editBatch(id) {
  const record = snapshot.document.batches.find(b => b.id === id)
  editor(record ? '編輯購入批次' : '登記購球', shortText('批次名稱', 'name', record?.name) +
    input('購入日期', 'day', record?.day ?? today(), 'date') + number('購入總顆數', 'quantity', record?.quantity ?? 12, 1) +
    number('實付總金額（元）', 'paid', record?.paid ?? ''), form =>
    write('batches', { ...record, id: id || uid(), name: form.get('name').trim(), day: form.get('day'), quantity: +form.get('quantity'), paid: +form.get('paid') }))
}
function removeBatch(id) {
  const batch = snapshot.document.batches.find(b => b.id === id)
  if (!batch || result.inventory.get(id) !== 0) throw new Error('只有零庫存批次可以刪除。')
  editor('刪除零庫存批次', '<p>' + esc(batch.name) + '</p>' +
    '<p>刪除後會從庫存清單及新活動的耗球選項移除，歷史耗球和購球支出仍可核對。</p>',
  () => write('batches', { ...batch, hidden: true }), undefined, '確認刪除')
}
function editEntry(id) {
  const data = snapshot.document
  const record = data.entries.find(e => e.id === id)
  const linked = record && data.events.some(e => e.prepaid === id)
  const type = record?.type ?? (Object.hasOwn(entryNames, id) ? id : 'venueTopup')
  if (type === 'deposit' && !data.accounts.length) { editAccount(''); return }
  editor(record ? '編輯金流' : '新增金流',
    select('類型', 'type', entryNames, type, linked ? 'disabled' : '') +
    input('日期', 'day', record?.day ?? today(), 'date') +
    number('金額（元）', 'amount', record?.amount ?? '', 1) +
    '<div data-deposit>' + select('儲值帳戶', 'account', { '': '選擇帳戶', ...options(data.accounts) }, record?.account) + '</div>' +
    '<div data-prepaid>' + select('付款來源', 'source', paymentOptions(record?.source), record?.source, linked ? 'disabled' : '') + '</div>' +
    input('備註', 'note', record?.note, 'text', false, 'maxlength="100"') +
    (linked ? '<p class="hint">已有活動連結。若需更改預扣金額或來源，請先解除活動的預扣連結。</p>' : ''),
    form => {
      const entryType = linked ? type : form.get('type')
      return write('entries', {
        id: record?.id || uid(), type: entryType, day: form.get('day'), amount: +form.get('amount'),
        note: form.get('note').trim(),
        ...(entryType === 'deposit' ? { account: form.get('account') } : {}),
        ...(entryType === 'venuePrepaid' ? { source: linked ? record.source : form.get('source') } : {})
      })
    },
    form => {
      const update = () => {
        form.querySelector('[data-deposit]').hidden = form.elements.type.value !== 'deposit'
        form.querySelector('[data-prepaid]').hidden = form.elements.type.value !== 'venuePrepaid'
      }
      form.elements.type.onchange = update
      if (linked) form.elements.amount.readOnly = true
      update()
    })
}
function editEvent(id) {
  const newId = id || uid()
  const data = snapshot.document
  const record = data.events.find(e => e.id === id)
  if (record?.status === 'legacy') {
    const roster = record.payments.map(payment => {
      const person = data.people.find(p => p.id === payment.person)
      return esc(person.name) + ((payment.visits ?? 1) > 1 ? ' × ' + payment.visits : '')
    })
    if (record.extraGuests) roster.push('未記名臨打 ' + record.extraGuests + ' 人次')
    const usage = record.usage.map(item => esc(data.batches.find(batch => batch.id === item.batch).name) + ' × ' + item.quantity)
    dialog.innerHTML = '<div class="dialog-title"><h2>' + esc(record.name) + '</h2><form method="dialog">' +
      '<button class="quiet" aria-label="關閉">✕</button></form></div><div class="dialog-body">' +
      '<p>' + esc(record.day) + ' ・ 舊表紀錄</p><p>場地費 ' + money(record.venue) + '</p>' +
      (record.originalShare != null ? '<p>原表每人分攤 ' + money(record.originalShare) + '</p>' : '') +
      '<p>出席名單　' + (roster.join('、') || '未登記') + '</p>' +
      (usage.length ? '<p>耗球　' + usage.join('、') + '</p>' : '') +
      (record.note ? '<p>' + esc(record.note) + '</p>' : '') +
      '<p class="hint">已納入舊表結餘核對，僅供查閱。</p></div>'
    dialog.oncancel = null
    if (!dialog.open) dialog.showModal()
    return
  }
  const selected = new Map(record?.payments.map(p => [p.person, p]))
  const used = new Map(record?.usage.map(u => [u.batch, u.quantity]))
  const linkedElsewhere = new Set(data.events.filter(e => e.id !== id).map(e => e.prepaid))
  const advance = data.entries.filter(e => e.type === 'venuePrepaid' && !linkedElsewhere.has(e.id))
  const attendees = data.people.filter(person => !person.hidden || selected.has(person.id)).map(person => {
    const id = esc(person.id)
    const payment = selected.get(person.id)
    return '<div class="attendance"><label class="check"><input type="checkbox" name="attendee" value="' + id + '"' +
      (payment ? ' checked' : '') + '>' + esc(person.name) + ' <small>' + kinds[person.kind] + (person.hidden ? '・已隱藏' : '') + '</small></label>' +
      (person.kind === 'guest' ? '<div class="guest-payment" data-guest="' + id + '"' + (payment ? '' : ' hidden') + '>' +
      number('實收金額（元）', 'amount-' + id, payment?.amount ?? 0) +
      select('收款方式', 'method-' + id, { cash: '現金', balance: '扣預繳款' }, payment?.method) + '</div>' : '') + '</div>'
  }).join('')
  const loads = sorted(data.batches.filter(batch => !isRemovedBatch(batch) || used.has(batch.id))).map(batch => {
    const previous = used.get(batch.id) ?? 0
    const remaining = result.inventory.get(batch.id) + (record?.status === 'settled' ? previous : 0)
    const label = esc(batch.name) + '（' + (batch.opening == null ? esc(batch.day) : '期初庫存') + '）'
    return number(label + ' ・ 可用 ' + remaining + ' 顆', 'batch-' + batch.id, previous)
  }).join('')
  editor(record ? '編輯活動' : '新增活動', shortText('活動名稱', 'name', record?.name) +
    '<div class="fields activity-date-fields">' + input('活動日期', 'day', record?.day ?? today(), 'date') +
    select('活動狀態', 'status', activityOptions, record?.status ?? 'pending') + '</div>' +
    '<div data-active><div class="fields">' + number('場地費（元）', 'venue', record?.venue ?? 0) +
    select('場地費來源', 'source', paymentOptions(record?.source), record?.source ?? 'cash') + '</div>' +
    select('關聯場地預扣', 'prepaid', { '': '沒有預扣', ...Object.fromEntries(advance.map(e =>
      [e.id, [e.day, sourceNames[e.source], money(e.amount), e.note].filter(Boolean).join(' ・ ')])) }, record?.prepaid ?? '') +
    '<fieldset><legend>出席名單</legend>' + (attendees || '<p class="hint">請先建立團員或臨打名單。</p>') + '</fieldset>' +
    '<fieldset><legend>各批次耗球顆數</legend>' + (loads || '<p class="hint">目前沒有購入批次。</p>') + '</fieldset>' +
    '<div class="calculation" aria-live="polite"></div></div>',
    form => write('events', makeEvent(form)),
    form => {
      const refresh = () => {
        const rest = form.elements.status.value === 'rest'
        const activeFields = form.querySelector('[data-active]')
        activeFields.hidden = rest
        activeFields.querySelectorAll('input, select').forEach(control => { control.disabled = rest })
        for (const section of form.querySelectorAll('[data-guest]')) {
          const box = [...form.querySelectorAll('[name=attendee]')].find(el => el.value === section.dataset.guest)
          section.hidden = !box.checked
          section.querySelector('input').disabled = !box.checked || rest
        }
        if (rest) return
        const preview = form.querySelector('.calculation')
        try {
          const draft = makeEvent(new FormData(form))
          if (!draft.payments.length) { preview.textContent = '勾選出席者後可試算每人分攤。'; return }
          if (!draft.name) draft.name = '試算'
          const copy = { ...data, events: [...data.events.filter(e => e.id !== id), { ...draft, status: 'settled' }] }
          const outcome = calculate(copy).settlements.get(draft.id)
          preview.textContent = outcome.headcount + ' 人出席 ・ 耗球 ' + money(outcome.shuttleCents / 100) + ' ・ 每人 ' + money(outcome.share)
        } catch (error) {
          preview.textContent = error.message
        }
      }
      form.oninput = refresh
      form.elements.prepaid.onchange = () => {
        const entry = advance.find(e => e.id === form.elements.prepaid.value)
        if (entry) {
          form.elements.venue.value = entry.amount
          const source = form.elements.source
          source.replaceChildren(...Object.entries(paymentOptions(entry.source)).map(([key, label]) => new Option(label, key)))
          source.value = entry.source
        }
        refresh()
      }
      refresh()
    }, '儲存活動')
  function makeEvent(form) {
    const status = form.get('status')
    const common = { id: id || newId, name: form.get('name').trim(), day: form.get('day'), status }
    if (status === 'rest') return { ...common, venue: 0, source: 'cash', payments: [], usage: [] }
    return {
      ...common, venue: +form.get('venue'), source: form.get('source'),
      ...(form.get('prepaid') ? { prepaid: form.get('prepaid') } : {}),
      payments: form.getAll('attendee').map(person => data.people.find(p => p.id === person).kind === 'guest'
        ? { person, method: form.get('method-' + person), amount: +form.get('amount-' + person) } : { person }),
      usage: data.batches.map(b => ({ batch: b.id, quantity: +form.get('batch-' + b.id) })).filter(row => row.quantity > 0)
    }
  }
}

async function download(template, json = false) {
  const documentData = template ? empty() : snapshot.document
  const buffer = json ? exportBackup(documentData) : await (await import('./workbook.js')).exportWorkbook(documentData)
  const type = json ? 'application/json' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const url = URL.createObjectURL(new Blob([buffer], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = template ? '羽球團匯入範本.xlsx' : '羽球團備份-' + today() + (json ? '.json' : '.xlsx')
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
function clearSession() {
  snapshot = undefined
  result = undefined
  adminProfile = undefined
  page = 'home'
  if (dialog.open) dialog.close()
  message('')
  render()
}
function editUsername() {
  editor('變更帳號', usernameInput(adminProfile.username) +
    '<p class="hint">可用英文字母、數字、點、底線和連字號，長度 3–32 個字元。</p>', async form => {
    const profile = adminProfile
    const username = await renameAdmin(profile.id, form.get('username'))
    if (adminProfile !== profile) return
    adminProfile = { ...profile, username }
    render()
  })
}

function editPassword() {
  editor('變更密碼', input('目前密碼', 'current', '', 'password', true, 'autocomplete="current-password" maxlength="1024"') +
    input('新密碼', 'password', '', 'password', true, 'autocomplete="new-password" maxlength="1024"') +
    input('確認新密碼', 'confirmation', '', 'password', true, 'autocomplete="new-password" maxlength="1024"'), form => {
    const password = form.get('password')
    if (password !== form.get('confirmation')) throw new Error('兩次輸入的新密碼不一致。')
    return changePassword(form.get('current'), password)
  })
}

const handlers = {
  navigate: name => { page = name; render(); window.scrollTo(0, 0) },
  renameAdmin: editUsername, changePassword: editPassword,
  account: editAccount, person: editPerson, togglePerson, batch: editBatch, removeBatch, entry: editEntry, event: editEvent,
  export: () => download(false), exportJson: () => download(false, true), template: () => download(true),
  logout: async () => {
    clearSession()
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) throw error
  }
}
root.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]')
  if (!button) return
  try {
    await handlers[button.dataset.action](button.dataset.id)
  } catch (error) {
    message(error.message, true)
  }
})
root.addEventListener('change', async event => {
  const input = event.target
  if (input.name === 'activityMonth') { filterMonth = input.value; render() }
  if (input.name === 'activityStatus') { filterStatus = input.value; render() }
  if (input.name === 'reportMonth' && input.value) { month = input.value; render() }
  if (input.id !== 'workbook' || !input.files[0]) return
  const file = input.files[0]
  input.value = ''
  const original = snapshot
  input.disabled = true
  try {
    if (file.size > maxBackupBytes) throw new Error('匯入檔案須小於 5 MB')
    const json = /\.json$/i.test(file.name) || file.type === 'application/json'
    const data = json
      ? importBackup(await file.text())
      : await (await import('./workbook.js')).importWorkbook(await file.arrayBuffer())
    if (snapshot !== original) throw new Error('帳務已更新，請重新選擇檔案。')
    editor(json ? '確認匯入 JSON' : '確認匯入 Excel', '<p>已驗證 ' + data.accounts.length + ' 個帳戶、' + data.people.length + ' 位出席名單、' +
      data.entries.length + ' 筆金流、' + data.batches.length + ' 個購入批次、' + data.events.length +
      ' 場活動。</p><p>匯入將取代目前所有帳務，請先保留備份。</p>', async () => {
      if (snapshot !== original) throw new Error('帳務已更新，請重新選擇檔案。')
      await commit(data)
    }, undefined, '確認取代')
  } catch (error) {
    message(error.message, true)
  } finally {
    input.disabled = false
  }
})
root.addEventListener('submit', async event => {
  if (event.target.id !== 'login') return
  event.preventDefault()
  const form = event.target
  const info = new FormData(form)
  const button = form.querySelector('button')
  if (button.disabled) return
  const errorLine = form.querySelector('.form-error')
  button.disabled = true
  errorLine.textContent = ''
  try {
    const profile = await signIn(info.get('username'), info.get('password'))
    const loaded = await load()
    result = calculate(loaded.document)
    adminProfile = profile
    snapshot = loaded
    render()
  } catch (error) {
    await client.auth.signOut({ scope: 'local' })
    root.querySelector('.form-error').textContent = error.message
  } finally {
    form.elements.password.value = ''
    button.disabled = false
  }
})
client?.auth.onAuthStateChange(event => {
  if (event === 'SIGNED_OUT' && snapshot) clearSession()
})
window.addEventListener('pagehide', () => { if (!demo && snapshot) { clearSession(); void client.auth.signOut({ scope: 'local' }) } })
if (demo) {
  snapshot = await load()
  result = calculate(snapshot.document)
}
render()
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(console.warn)
}
