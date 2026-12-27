'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const invite = 'a'.repeat(43);
const port = 20000 + Math.floor(Math.random() * 20000);
const plan = {
  id: 'plan_00000001', date: '2026-12-29', period: 'morning', start: '', end: '', placeId: 'beihai',
  title: '', reservationStatus: 'none', reservationTime: '', note: '', done: false
};

async function post(route, body, token = invite) {
  const response = await fetch(`http://127.0.0.1:${port}/api/travel/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body)
  });
  return { status: response.status, data: await response.json() };
}

test('服务读取旧数据并同步计划', async t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'travel-'));
  // 模拟线上已有的数据：没有时段字段。
  const { period, ...legacy } = { ...plan, id: 'plan_legacy001', start: '19:00' };
  const db = new DatabaseSync(directory + '/trip.sqlite');
  db.exec('CREATE TABLE trip(id INTEGER PRIMARY KEY CHECK(id=1), rev INTEGER, data TEXT)');
  db.prepare('INSERT INTO trip VALUES(1,7,?)').run(JSON.stringify({ custom: [], deleted: [], visited: [], plans: [legacy] }));
  db.close();
  const child = spawn(process.execPath, [path.join(__dirname, '../service.js')], {
    env: { ...process.env, TRIP_INVITE: invite, AMAP_KEY: 'test', STATE_DIRECTORY: directory, PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(() => { child.kill(); rmSync(directory, { recursive: true }); });
  for (let i = 0; i < 50; i++) {
    try { await post('state', {}); break; } catch { await new Promise(r => setTimeout(r, 100)); }
  }

  assert.equal((await post('state', {}, 'b'.repeat(43))).status, 401);
  const initial = await post('state', { rev: -1 });
  assert.equal(initial.data.plans[0].period, 'evening');

  // 新增不会覆盖别人的内容，因此不要求最新版本。
  const added = await post('change', { action: 'plan_add', rev: 1, plan });
  assert.equal(added.status, 200);
  assert.equal(added.data.rev, 8);
  assert.equal(added.data.plans[1].period, 'morning');

  assert.equal((await post('change', { action: 'plan_remove', rev: 7, planId: plan.id })).status, 409);
  const removed = await post('change', { action: 'plan_remove', rev: 8, planId: plan.id });
  assert.equal(removed.data.plans.length, 1);
  assert.equal((await post('change', { action: 'visit', id: 'beihai', done: true })).data.visited[0], 'beihai');
  assert.equal((await post('change', { action: 'constructor' })).status, 400);

  // 共用酒店：只能选现有地点；删除该地点时一并取消。
  const change = body => post('change', body);
  assert.equal(initial.data.hotel, '');
  assert.equal((await change({ action: 'hotel', id: 'nowhere' })).status, 409);
  const stay = { id: 'amap_hotel1', name: '测试酒店', category: '住宿酒店', icon: 'bed', lat: 39.92, lng: 116.42,
    address: '', subLabel: '宾馆酒店 · 住宿酒店', metro: '', hours: '', tip: '', mondayClosed: false };
  await change({ action: 'add', place: { ...stay, id: 'amap_first', name: '第一个' } });
  await change({ action: 'add', place: stay });
  assert.equal((await change({ action: 'hotel', id: stay.id })).data.hotel, stay.id);

  // 图标：可手动指定，旧页面不传时保留，传空则恢复自动。
  let { rev } = (await change({ action: 'visit', id: stay.id, done: true })).data;
  const edit = async (id, fields) => {
    const result = await change({ action: 'edit', rev, id, name: '新名字', note: '备注', ...fields });
    rev = result.data.rev ?? rev;
    return result;
  };
  assert.equal((await edit(stay.id, { icon: '<b>' })).status, 400);
  await edit(stay.id, { icon: 'park' });
  assert.equal((await edit(stay.id, {})).data.custom[1].iconChoice, 'park');
  assert.equal((await edit('beihai', { icon: 'boat', name: '北海' })).data.overrides.beihai.iconChoice, 'boat');
  assert.equal((await edit('beihai', { icon: '', name: '北海' })).data.overrides.beihai.iconChoice, '');

  // 删除后可完整撤销：位置、名称、打卡和酒店都恢复；回收记录不发给页面。
  const gone = await change({ action: 'remove', rev, id: 'amap_first' });
  assert.equal(gone.data.custom.length, 1);
  assert.equal('trash' in gone.data, false);
  const back = await change({ action: 'undo_remove', id: 'amap_first' });
  assert.deepEqual(back.data.custom.map(p => p.id), ['amap_first', stay.id]);
  assert.equal((await change({ action: 'undo_remove', id: 'amap_first' })).status, 409);

  const hotelGone = await change({ action: 'remove', rev: back.data.rev, id: stay.id });
  assert.equal(hotelGone.data.hotel, '');
  const hotelBack = (await change({ action: 'undo_remove', id: stay.id })).data;
  assert.equal(hotelBack.hotel, stay.id);
  assert.equal(hotelBack.custom[1].name, '新名字');
  assert.ok(hotelBack.visited.includes(stay.id));

  await change({ action: 'remove', rev: hotelBack.rev, id: 'beihai' });
  const beihai = (await change({ action: 'undo_remove', id: 'beihai' })).data;
  assert.equal(beihai.overrides.beihai.name, '北海');
  assert.deepEqual(beihai.deleted, []);
  assert.ok(beihai.visited.includes('beihai'));
  assert.equal('trash' in (await post('state', { rev: -1 })).data, false);
});
