import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { sample } from '../app/demo.js'

test('PostgreSQL 執行 Supabase RLS，只有白名單管理員可讀寫，舊版本不會覆蓋', async () => {
  const db = new PGlite()
  const admin = '11111111-1111-1111-1111-111111111111'
  const outsider = '22222222-2222-2222-2222-222222222222'
  const anotherAdmin = '33333333-3333-3333-3333-333333333333'
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key, email text not null);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users values ('${admin}', 'first@example.test'), ('${outsider}', 'oust@example.test'),
        ('${anotherAdmin}', 'second@example.test');
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/20261207000000_ledger.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/20261208000000_admin_logins.sql', import.meta.url), 'utf8'))
    await db.query('insert into public.club_admins values ($1), ($2)', [admin, anotherAdmin])
    await db.query("insert into public.club_admin_logins values ($1, 'admin-first'), ($2, 'admin-second')", [admin, anotherAdmin])
    await db.exec('set role anon')
    await assert.rejects(db.query('select * from public.club_ledger'), { code: '42501' })
    await assert.rejects(db.query("select public.lookup_club_admin_email('admin-first')"), { code: '42501' })
    await assert.rejects(db.query('update public.club_ledger set revision = 1'), { code: '42501' })
    await db.exec('set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [outsider])
    assert.deepEqual((await db.query('select * from public.club_ledger')).rows, [])
    assert.deepEqual((await db.query('select * from public.club_admins')).rows, [])
    assert.deepEqual((await db.query('select * from public.club_admin_logins')).rows, [])
    assert.deepEqual((await db.query('update public.club_ledger set revision = 1 returning revision')).rows, [])
    await assert.rejects(db.query('insert into public.club_admins values ($1)', [outsider]), { code: '42501' })
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin])
    assert.equal((await db.query('select * from public.club_ledger')).rows[0].revision, 0)
    assert.deepEqual((await db.query('select username from public.club_admin_logins')).rows, [{ username: 'admin-first' }])
    await assert.rejects(db.query("select public.lookup_club_admin_email('admin-second')"), { code: '42501' })
    assert.deepEqual((await db.query("update public.club_admin_logins set username = 'test-other' where user_id = $1 returning username", [anotherAdmin])).rows, [])
    await assert.rejects(db.query("update public.club_admin_logins set username = 'admin-second'"), { code: '23505' })
    await db.query("update public.club_admin_logins set username = 'new-first'")
    await db.exec('set role service_role')
    assert.deepEqual((await db.query("select public.lookup_club_admin_email('new-first') as email")).rows, [{ email: 'first@example.test' }])
    assert.deepEqual((await db.query("select public.lookup_club_admin_email('admin-first') as email")).rows, [{ email: null }])
    await db.exec('set role authenticated')
    const saved = await db.query(
      'update public.club_ledger set document = $1, revision = 1 where id = 1 and revision = 0 returning document, revision',
      [JSON.stringify(sample)]
    )
    assert.deepEqual(saved.rows, [{ document: sample, revision: 1 }])
    assert.deepEqual((await db.query('update public.club_ledger set revision = 1 where id = 1 and revision = 0 returning revision')).rows, [])
    await assert.rejects(db.query("update public.club_ledger set document = '{}'"), { code: '23514' })
    await assert.rejects(db.query('delete from public.club_ledger'), { code: '42501' })
    await db.query('reset role')
    await db.query('delete from public.club_admins where user_id = $1', [admin])
    await db.exec('set role service_role')
    assert.deepEqual((await db.query("select public.lookup_club_admin_email('new-first') as email")).rows, [{ email: null }])
    await db.exec('set role authenticated')
    assert.deepEqual((await db.query('select * from public.club_ledger')).rows, [])
  } finally {
    await db.close()
  }
})
