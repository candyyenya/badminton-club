import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdminLogin } from '../supabase/functions/admin-login/index.ts'

const url = 'https://auth.example.test'
const submit = payload => new Request(url + '/functions/v1/admin-login', {
  method: 'POST', body: JSON.stringify(payload)
})

test('帳號登入只回傳工作階段，服務端以唯一帳號查詢管理員信箱', async () => {
  const handler = createAdminLogin({
    url, adminKey: 'mock-server-key', publicKey: 'mock-public-key',
    request: async (destination, request) => {
      const body = JSON.parse(request.body)
      if (destination.endsWith('/rest/v1/rpc/lookup_club_admin_email')) {
        assert.deepEqual(body, { login_name: 'test.admin' })
        assert.equal(request.headers.Authorization, 'Bearer mock-server-key')
        return Response.json('admin@example.test')
      }
      assert.ok(destination.endsWith('/auth/v1/token?grant_type=password'))
      assert.equal(request.headers.apikey, 'mock-public-key')
      assert.deepEqual(body, { email: 'admin@example.test', password: 'test-password' })
      return Response.json({ access_token: 'mock-session', refresh_token: 'mock-refresh', user: { email: body.email } })
    }
  })
  const response = await handler(submit({ username: ' Test.Admin ', password: 'test-password' }))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { access_token: 'mock-session', refresh_token: 'mock-refresh' })
})

test('未知帳號與錯誤密碼訊息一致，沿用 Auth 登入頻率限制', async () => {
  let email = null
  let authStatus = 400
  let calls = 0
  const handler = createAdminLogin({
    url, adminKey: 'mock-server-key', publicKey: 'mock-public-key',
    request: async (destination) => {
      calls++
      return destination.includes('/rpc/') ? Response.json(email) : Response.json({}, { status: authStatus })
    }
  })
  const credentials = submit.bind(null, { username: 'test.admin', password: 'wrong-password' })
  const unknown = await handler(credentials())
  email = 'admin@example.test'
  const incorrect = await handler(credentials())
  assert.equal(unknown.status, 401)
  assert.equal(incorrect.status, 401)
  assert.deepEqual(await unknown.json(), await incorrect.json())
  assert.equal(calls, 4)
  authStatus = 429
  assert.equal((await handler(credentials())).status, 429)
  assert.equal((await handler(submit({ username: 'admin@example.test', password: 'password' }))).status, 401)
})
