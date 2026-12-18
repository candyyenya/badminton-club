import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { join, resolve, extname, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { chromium, devices } from 'playwright-core'
import { build } from 'vite'
import { sample } from '../app/demo.js'
import { exportBackup } from '../app/backup.js'

const directory = await mkdtemp(join(tmpdir(), 'badminton-browser-'))
const demoDir = join(directory, 'demo')
const appDir = join(directory, 'app')
let browser
let server
try {
  process.env.VITE_DEMO = 'true'
  await build({ build: { outDir: demoDir } })
  process.env.VITE_DEMO = 'false'
  process.env.VITE_SUPABASE_URL = 'https://test-project.supabase.co'
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_browser_test'
  await build({ build: { outDir: appDir } })
  const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png' }
  server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost')
    const folder = pathname.startsWith('/demo/') ? demoDir : appDir
    const file = resolve(folder, pathname.split('/').slice(2).join('/') || 'index.html')
    try {
      if (!file.startsWith(folder + sep)) throw new Error('path')
      response.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
      response.end(await readFile(file))
    } catch {
      response.writeHead(404).end()
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const browserOptions = {
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: process.env.CHROMIUM_SINGLE_PROCESS === 'true' ? ['--single-process', '--disable-crashpad-for-testing'] : []
  }
  browser = await chromium.launch(browserOptions)
  const context = await browser.newContext(devices['iPhone 13'])
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(base + '/demo/')
  await page.getByRole('heading', { name: '財務總覽' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await page.locator('.metric').filter({ hasText: '球場可用額度' }).getByText('NT$ 1,500').waitFor()
  await page.getByRole('button', { name: '球場與現金' }).click()
  await page.getByRole('button', { name: '新增金流' }).click()
  assert.equal(await page.locator('[name=type] option[value=venueTopup]').textContent(), '球場儲值')
  assert.equal(await page.locator('[name=type] option[value=venueBonus]').textContent(), '球場贈送')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  await page.getByText('剩 10 顆').waitFor()
  await page.getByRole('button', { name: '活動', exact: true }).click()
  const assertPairedFields = async (firstName, secondName) => {
    const [first, second] = await Promise.all([firstName, secondName].map(name =>
      page.locator('[name="' + name + '"]').boundingBox()
    ))
    assert.ok(first && second)
    assert.equal(first.y, second.y)
    assert.equal(first.height, second.height)
    assert.ok(first.x + first.width + 8 <= second.x)
  }
  await assertPairedFields('activityMonth', 'activityStatus')
  await page.locator('[name=activityMonth]').fill('2026-12')
  await assertPairedFields('activityMonth', 'activityStatus')
  await page.locator('[name=activityStatus]').selectOption('settled')
  await page.getByRole('button', { name: '編輯', exact: true }).click()
  await assertPairedFields('day', 'status')
  await page.setViewportSize({ width: 320, height: 640 })
  const [dateBox, statusBox] = await Promise.all(['day', 'status'].map(name =>
    page.locator('dialog [name="' + name + '"]').boundingBox()
  ))
  assert.ok(dateBox && statusBox)
  assert.equal(dateBox.x, statusBox.x)
  assert.ok(dateBox.y + dateBox.height + 8 <= statusBox.y)
  await page.setViewportSize(devices['iPhone 13'].viewport)
  await page.getByLabel('陳小風', { exact: false }).uncheck()
  await page.getByLabel('練習用羽球（2026-12-02）').fill('1')
  await page.getByText('3 人出席 ・ 耗球 NT$ 80 ・ 每人 NT$ 293').waitFor()
  await page.getByRole('button', { name: '儲存活動' }).click()
  await page.getByText('3 人出席 ・ 每人 NT$ 293').waitFor()
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  await page.getByText('剩 11 顆').waitFor()
  await page.getByRole('button', { name: '團員', exact: true }).click()
  await page.getByText('NT$ 2,414').waitFor()
  await page.getByRole('button', { name: '報表', exact: true }).click()
  const backup = page.waitForEvent('download')
  await page.getByRole('button', { name: '匯出完整備份' }).click()
  const file = await backup
  const backupPath = join(directory, 'backup.xlsx')
  await file.saveAs(backupPath)
  await page.locator('#workbook').setInputFiles(backupPath)
  await page.getByRole('heading', { name: '確認匯入 Excel' }).waitFor()
  await page.getByRole('button', { name: '確認取代' }).click()
  await page.getByText('已儲存', { exact: true }).waitFor()
  const oldBook = structuredClone(sample)
  oldBook.entries = [
    { id: 'opening-cash', day: '2026-12-07', type: 'opening', amount: 500, source: 'cash' },
    { id: 'opening-venue', day: '2026-12-07', type: 'opening', amount: 3000, source: 'venue' },
    { id: 'opening-bonus', day: '2026-12-07', type: 'opening', amount: 100, source: 'bonus' }
  ]
  oldBook.batches[0].opening = 7
  oldBook.batches[0].day = '2026-12-08'
  oldBook.events[0] = {
    ...oldBook.events[0], name: '示範舊活動', status: 'legacy', originalShare: 240,
    extraGuests: 2, payments: [{ person: 'person-1', visits: 2 }]
  }
  await page.locator('#workbook').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(exportBackup(oldBook))
  })
  await page.getByRole('heading', { name: '確認匯入 JSON' }).waitFor()
  await page.getByRole('button', { name: '確認取代' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '首頁', exact: true }).click()
  await page.getByText('NT$ 500', { exact: true }).waitFor()
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  await page.getByText('剩 7 顆').waitFor()
  await page.getByRole('button', { name: '活動', exact: true }).click()
  await page.locator('[name=activityStatus]').selectOption('legacy')
  await page.getByText(/4 人次/).waitFor()
  await page.getByRole('button', { name: '查看', exact: true }).click()
  await page.getByRole('dialog').getByText(/未記名臨打 2 人次/).waitFor()
  await page.getByRole('dialog').getByText('原表每人分攤 NT$ 240').waitFor()
  await page.getByRole('button', { name: '關閉', exact: true }).click()
  await page.getByRole('button', { name: '新增活動' }).click()
  await page.getByLabel('活動名稱').fill('補登測試球局')
  await page.getByLabel('活動日期').fill('2026-12-06')
  await page.locator('dialog [name=status]').selectOption('settled')
  await page.getByLabel('林小羽').check()
  await page.getByLabel('場地費（元）').fill('120')
  await page.locator('dialog [name=source]').selectOption('venueCombined')
  await page.getByLabel('練習用羽球（期初庫存） ・ 可用 7 顆').fill('2')
  await page.getByText('1 人出席 ・ 耗球 NT$ 160 ・ 每人 NT$ 280').waitFor()
  await page.getByRole('button', { name: '儲存活動' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  await page.getByText('剩 5 顆').waitFor()
  await page.getByRole('button', { name: '首頁', exact: true }).click()
  await page.locator('.metric').filter({ hasText: '球場可用額度' }).getByText('NT$ 2,980').waitFor()
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: '刪除', exact: true }).count(), 0)
  await page.getByRole('button', { name: '團員', exact: true }).click()
  await page.locator('.list-row').filter({ hasText: '林小羽' }).getByRole('button', { name: '隱藏', exact: true }).click()
  await page.getByText('已隱藏名單（1）').waitFor()
  await page.getByRole('button', { name: '活動', exact: true }).click()
  await page.getByRole('button', { name: '新增活動' }).click()
  assert.equal(await page.getByLabel('林小羽').count(), 0)
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.locator('[name=activityStatus]').selectOption('settled')
  await page.getByRole('button', { name: '編輯', exact: true }).click()
  assert.equal(await page.getByLabel('林小羽').isChecked(), true)
  await page.getByLabel('練習用羽球（期初庫存） ・ 可用 7 顆').fill('7')
  await page.getByRole('button', { name: '儲存活動' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  await page.getByText('剩 0 顆').waitFor()
  await page.getByRole('button', { name: '刪除', exact: true }).click()
  await page.getByRole('button', { name: '確認刪除' }).click()
  await page.getByText('目前沒有顯示中的羽球批次。').waitFor()
  await page.getByRole('button', { name: '活動', exact: true }).click()
  await page.getByRole('button', { name: '新增活動' }).click()
  assert.equal(await page.getByLabel('練習用羽球').count(), 0)
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('button', { name: '編輯', exact: true }).click()
  assert.equal(await page.getByLabel('練習用羽球').inputValue(), '7')
  await page.getByLabel('練習用羽球').fill('6')
  await page.getByRole('button', { name: '儲存活動' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '庫存', exact: true }).click()
  await page.getByText('剩 1 顆').waitFor()
  await page.getByRole('button', { name: '團員', exact: true }).click()
  await page.getByText('已隱藏名單（1）').click()
  await page.getByRole('button', { name: '恢復', exact: true }).click()
  await page.locator('.list-row').filter({ hasText: '林小羽' }).getByRole('button', { name: '隱藏', exact: true }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('heading', { name: '財務總覽' }).waitFor()
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('通過：手機結算、庫存、共享帳戶、Excel 往返及離線 App 外殼')

  browser = await chromium.launch(browserOptions)
  const live = await browser.newContext(devices['iPhone 13'])
  const adminPage = await live.newPage()
  adminPage.setDefaultTimeout(12000)
  let admin = false
  let writes = 0
  let storedDocument = sample
  let storedRevision = 0
  let username = 'test.admin'
  let password = 'example-password'
  const user = { id: '11111111-1111-1111-1111-111111111111', email: 'admin@example.test', aud: 'authenticated' }
  const token = [Buffer.from('{"alg":"HS256"}').toString('base64url'),
    Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'test'].join('.')
  await live.route('https://test-project.supabase.co/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = {
      'access-control-allow-origin': base,
      'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, OPTIONS'
    }
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })
    } else if (url.pathname === '/functions/v1/admin-login') {
      const credentials = request.postDataJSON()
      if (credentials.username === username && credentials.password === password) {
        await route.fulfill({ headers, json: { access_token: token, refresh_token: 'test' } })
      } else {
        await route.fulfill({ headers, status: 401, json: { error: 'invalid_credentials' } })
      }
    } else if (url.pathname === '/auth/v1/user') {
      assert.equal(request.headers().authorization, 'Bearer ' + token)
      if (request.method() === 'PUT') {
        const data = request.postDataJSON()
        assert.equal(data.current_password, password)
        password = data.password
      }
      await route.fulfill({ headers, json: user })
    } else if (url.pathname === '/rest/v1/club_admin_logins') {
      assert.equal(request.headers().authorization, 'Bearer ' + token)
      assert.equal(request.method(), 'PATCH')
      assert.equal(url.searchParams.get('user_id'), 'eq.' + user.id)
      username = request.postDataJSON().username
      await route.fulfill({ headers, json: [{ username }] })
    } else if (url.pathname === '/auth/v1/logout') {
      await route.fulfill({ status: 204, headers })
    } else if (url.pathname === '/rest/v1/club_ledger') {
      assert.equal(route.request().headers().authorization, 'Bearer ' + token)
      if (route.request().method() === 'PATCH') {
        writes++
        assert.equal(url.searchParams.get('revision'), 'eq.0')
        const next = route.request().postDataJSON()
        assert.equal(next.revision, 1)
        assert.equal(next.document.accounts.at(-1).name, '測試新帳戶')
        if (writes === 1) {
          // Simulate a competing update. The app must keep the dialog and draft open.
          await route.fulfill({ headers, json: [] })
        } else {
          storedDocument = next.document
          storedRevision = next.revision
          await route.fulfill({ headers, json: [{ document: storedDocument, revision: storedRevision }] })
        }
      } else {
        await route.fulfill({ headers, json: admin ? [{ document: storedDocument, revision: storedRevision }] : [] })
      }
    } else {
      await route.abort()
    }
  })
  await adminPage.goto(base + '/app/')
  const signIn = async (account = 'test.admin', secret = 'example-password') => {
    await adminPage.getByLabel('管理員帳號').fill(account)
    await adminPage.locator('#login').getByLabel('密碼', { exact: true }).fill(secret)
    await adminPage.getByRole('button', { name: '登入', exact: true }).click()
  }
  await signIn()
  await adminPage.getByText('此帳號未取得管理員權限。').waitFor()
  assert.equal(await adminPage.getByRole('heading', { name: '財務總覽' }).count(), 0)
  admin = true
  await signIn()
  await adminPage.getByRole('heading', { name: '財務總覽' }).waitFor()
  await adminPage.getByRole('button', { name: '團員', exact: true }).click()
  await adminPage.getByRole('button', { name: '新增帳戶' }).click()
  await adminPage.getByLabel('帳戶名稱').fill('測試新帳戶')
  await adminPage.getByRole('button', { name: '儲存', exact: true }).click()
  await adminPage.getByText(/帳務已更新或權限已變更/).waitFor()
  assert.equal(await adminPage.getByLabel('帳戶名稱').inputValue(), '測試新帳戶')
  assert.equal(writes, 1)
  await adminPage.getByRole('button', { name: '儲存', exact: true }).click()
  await adminPage.getByText('測試新帳戶', { exact: true }).waitFor()
  assert.equal(writes, 2)
  assert.equal(storedRevision, 1)
  await adminPage.getByRole('button', { name: '帳號設定' }).click()
  await adminPage.getByRole('button', { name: '變更帳號' }).click()
  await adminPage.getByLabel('管理員帳號').fill('New.Admin')
  await adminPage.getByRole('button', { name: '儲存', exact: true }).click()
  await adminPage.getByText('new.admin', { exact: true }).waitFor()
  await adminPage.getByRole('button', { name: '變更密碼' }).click()
  await adminPage.getByLabel('目前密碼').fill('example-password')
  await adminPage.getByLabel('新密碼', { exact: true }).fill('updated-password')
  await adminPage.getByLabel('確認新密碼').fill('wrong-confirmation')
  await adminPage.getByRole('button', { name: '儲存', exact: true }).click()
  await adminPage.getByText('兩次輸入的新密碼不一致。').waitFor()
  await adminPage.getByLabel('確認新密碼').fill('updated-password')
  await adminPage.getByRole('button', { name: '儲存', exact: true }).click()
  await adminPage.getByRole('dialog').waitFor({ state: 'hidden' })
  await adminPage.getByRole('button', { name: '登出' }).click()
  await adminPage.getByRole('heading', { name: '管理員登入' }).waitFor()
  assert.deepEqual(await adminPage.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0])
  await signIn()
  await adminPage.getByText('登入失敗，請確認管理員帳號和密碼。').waitFor()
  await signIn('new.admin', 'updated-password')
  await adminPage.getByRole('heading', { name: '財務總覽' }).waitFor()
  await adminPage.getByRole('button', { name: '團員', exact: true }).click()
  await adminPage.getByText('測試新帳戶', { exact: true }).waitFor()
  console.log('通過：帳號登入、修改帳號與密碼、管理員讀寫、修改衝突與登出')
} finally {
  await browser?.close()
  server?.close()
  await rm(directory, { recursive: true, force: true })
}
