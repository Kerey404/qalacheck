import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('migrations, spatial queries, RLS, receipts and timeline', async (t) => {
  const db = new PGlite({ extensions: { postgis, pgcrypto } });
  t.after(() => db.close());
  // Only the Supabase-specific schemas and roles are stubbed.
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create schema storage; create table storage.objects(bucket_id text);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    grant usage on schema auth to authenticated;`);
  for (const file of ['001_init_qalacheck', '002_map_zones', '003_resident', '004_hoa']) {
    await db.exec(await readFile('supabase/migrations/' + file + '.sql', 'utf8'));
  }
  await db.exec(await readFile('supabase/migrations/005_hardening.sql', 'utf8'));
  const query = async (sql, args = []) => (await db.query(sql, args)).rows;
  const paths = await query(
    "select proname,proconfig from pg_proc where pronamespace='public'::regnamespace and proname in ('get_zone_card','get_issues_in_bbox','get_zones_in_bbox','get_nearby_open_issues','search_map_zones','hoa_board','hoa_apply','hoa_execute','submit_resident_report','record_issue_status','take_ip_slot')",
  );
  assert.equal(paths.length, 11);
  for (const fn of paths) assert.ok(fn.proconfig.includes('search_path=public, pg_temp'), fn.proname);
  const card = async (code) => (await query('select * from get_zone_card($1)', [code]))[0];
  const first = await card('ESIL-042');
  const second = await card('SARY-076');
  assert.equal(first.contract.warranty_months, 12);
  assert.equal(second.contract, null);
  assert.equal(first.issues[0].events[0].event_type, 'status_confirmed');
  assert.equal(
    (await query('select * from get_zones_in_bbox(71.4251,51.1162,71.4253,51.1164)')).length,
    1,
  );
  assert.equal((await query('select * from get_nearby_open_issues(71.4255,51.11663,15)')).length, 1);
  assert.equal((await query('select * from get_nearby_open_issues(71.4255,51.11664,15)')).length, 0);
  const row = second.issues[0];
  const payload = {
    requestId: crypto.randomUUID(),
    device: 'unit-test',
    code: 'SARY-076',
    target: null,
    description: 'test',
    seen: [],
    photos: [
      {
        photo_type: 'defect',
        url_full: 'full',
        url_thumb: 'thumb',
        captured_at: new Date().toISOString(),
        blur_score: 90,
      },
    ],
  };
  const submit = async (p) =>
    (await query('select submit_resident_report($1) as receipt', [JSON.stringify(p)]))[0].receipt;
  await db.exec('set role anon;');
  assert.equal((await query('select * from get_issues_in_bbox(-180,-90,180,90)')).length, 0);
  assert.equal((await query('select * from get_zones_in_bbox(-180,-90,180,90)')).length, 0);
  assert.equal((await query('select * from get_issues_in_bbox(71.42,51.11,71.43,51.12)')).length, 1);
  assert.equal((await card('ESIL-042')).contract.warranty_months, 12);
  for (const q of [
    'select document_url from warranty_contracts',
    'select * from resident_receipts',
    'select * from hoa_profiles',
    'select * from ip_windows',
    'select * from hoa_memberships',
  ])
    await assert.rejects(query(q), (e) => e.code === '42501');
  await assert.rejects(submit(payload), /permission denied/);
  await assert.rejects(
    query('insert into issues(location) values (ST_Point(71,51,4326))'),
    /permission denied|row-level security/,
  );
  await db.exec('reset role;set role service_role;');
  for (let i = 0; i < 6; i++)
    assert.equal((await query("select take_ip_slot(repeat('a',64),5,3600) ok"))[0].ok, i < 5);
  assert.deepEqual(await submit(payload), { error: 'review' });
  payload.seen = [row.human_id];
  const result = await submit(payload);
  assert.ok(result.number);
  assert.deepEqual(await submit(payload), result);
  assert.equal((await card('SARY-076')).issues.length, 2);
  await submit({ ...payload, requestId: crypto.randomUUID(), target: result.number });
  const ticket = (await card('SARY-076')).issues.find((x) => x.human_id === result.number);
  assert.equal(ticket.photos.length, 2);
  assert.ok(ticket.events.some((e) => e.event_type === 'photo_added'));
  await db.exec(`reset role;
    insert into auth.users values ('00000000-0000-4000-8000-000000000001');
    insert into hoa_memberships(user_id,courtyard_id,display_name)
    select '00000000-0000-4000-8000-000000000001',courtyard_id,'QA' from courtyard_zones where short_code='ESIL-042';
    set test.uid='00000000-0000-4000-8000-000000000001'; set role authenticated;`);
  await assert.rejects(
    query("update issues set status='in_progress' returning id"),
    (e) => e.code === '42501',
  );
  await assert.rejects(query("select hoa_apply(null,'{}')"), (e) => e.code === '42501');
  await assert.rejects(query("select hoa_execute(null,null,'{}')"), (e) => e.code === '42501');
  const mutate = async (p, c) => {
    await db.exec('reset role;set role service_role;');
    try {
      return await query("select hoa_execute('00000000-0000-4000-8000-000000000001',$1,$2)", [
        c,
        JSON.stringify(p),
      ]);
    } finally {
      await db.exec('reset role;set role authenticated;');
    }
  };
  const address = (
    await query("select courtyard_id from courtyard_zones where short_code='ESIL-042'")
  )[0].courtyard_id;
  await mutate({ kind: 'review', number: first.issues[0].human_id, action: 'start' }, address);
  assert.ok(
    (await card('ESIL-042')).issues[0].events.some(
      (e) => e.event_type === 'status_in_progress' && e.actor_name === 'QA',
    ),
  );
  const board = async () => (await query('select hoa_board() as b'))[0].b;
  const home = await board();
  assert.equal(home.tickets.length, 1);
  assert.equal(home.acts[0].clause, 'п. 4.2 договора');
  assert.equal(home.courts.length, 1);
  const update = (p, c = home.court.id) => mutate(p, c);
  const other = (await query("select courtyard_id from courtyard_zones where short_code='SARY-076'"))[0]
    .courtyard_id;
  await assert.rejects(query('select hoa_board($1)', [other]), (e) => e.code === '42501');
  await assert.rejects(
    update({ kind: 'review', number: row.human_id, action: 'confirm' }),
    (e) => e.code === '42501',
  );
  await assert.rejects(
    update({ kind: 'review', number: row.human_id, action: 'confirm' }, other),
    (e) => e.code === '42501',
  );
  const number = home.tickets[0].human_id;
  const repair = {
    kind: 'repair',
    number,
    photo: {
      url_full: 'full',
      url_thumb: 'thumb',
      captured_at: new Date().toISOString(),
      blur_score: 25,
    },
  };
  await assert.rejects(update({ ...repair, number: row.human_id }), (e) => e.code === '42501');
  await update(repair);
  assert.equal((await card('ESIL-042')).issues[0].photos.at(-1).photo_type, 'after_repair');
  await assert.rejects(update({ kind: 'act', code: 'SARY-076' }), (e) => e.code === '42501');
  await update({ kind: 'review', number, action: 'request' });
  await assert.rejects(
    update({ kind: 'review', number, action: 'merge', target: row.human_id }),
    (e) => e.code === '22023',
  );
  await update({ kind: 'review', number, action: 'resolve' });
  assert.equal((await board()).tickets[0].status, 'resolved');
  assert.ok((await board()).tickets[0].events.some((e) => e.event_type === 'overview_requested'));
  const zone = { ...home.zones[0], short_code: 'TEST-01', category: 'path' };
  await update({ kind: 'zone', zone, create: true });
  await update({ kind: 'zone', zone: { ...zone, name_ru: 'QA' }, create: false });
  await update({
    kind: 'act',
    code: 'TEST-01',
    contractor_name: 'QA',
    contract_number: '1',
    clause: '1',
    warranty_months: 24,
    acceptance_date: '2026-01-01',
  });
  await update({
    kind: 'profile',
    profile: { name: 'QA', bin: '123456789012', contact: 'QA', signer: 'QA' },
  });
  assert.equal((await board()).profile.name, 'QA');
  assert.equal((await card('TEST-01')).contract.warranty_months, 24);
  await db.exec(
    "reset role;insert into hoa_memberships(user_id,courtyard_id,display_name) select '00000000-0000-4000-8000-000000000001',courtyard_id,'QA' from courtyard_zones where short_code='SARY-076';set role authenticated;",
  );
  await update({ kind: 'review', number: result.number, action: 'merge', target: row.human_id }, other);
  const after = await card('SARY-076');
  assert.equal(after.issues.length, 1);
  assert.equal(after.issues[0].photos.length, 2);
  assert.ok(after.issues[0].events.some((e) => e.event_type === 'issues_merged'));
  await db.exec('reset role; set role anon;');
  await assert.rejects(query('select hoa_board()'), (e) => e.code === '42501');
  await assert.rejects(query("select hoa_execute(null,null,'{}')"), (e) => e.code === '42501');
});
