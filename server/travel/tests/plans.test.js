'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { changePlans, normalizePlans } = require('../plans.js');

const base = {
  id: 'plan_00000001', date: '2026-12-29', period: 'morning', start: '', end: '', placeId: 'beihai',
  title: '', reservationStatus: 'none', reservationTime: '', reservationEnd: '', note: '', done: false
};
const make = (n, extra = {}) => ({ ...base, id: 'plan_0000000' + n, ...extra });
const add = (extra, plans = []) => changePlans(plans, { action: 'plan_add', plan: { ...base, ...extra } });
const ids = plans => plans.map(p => p.id.slice(-1)).join('');

test('只选时段、不填时间也能保存', () => {
  assert.equal(add({ period: 'afternoon' })[0].period, 'afternoon');
  assert.equal(add({ period: undefined })[0].period, 'unset');
});

test('有开始时间时按时间归入时段', () => {
  for (const [start, period] of [['11:59', 'morning'], ['12:00', 'afternoon'], ['17:59', 'afternoon'], ['18:00', 'evening']]) {
    assert.equal(add({ start, period: 'unset' })[0].period, period);
  }
});

test('旧数据自动补上时段', () => {
  const { period, ...old } = base;
  assert.deepEqual(normalizePlans([old, { ...old, start: '19:00' }]).map(p => p.period), ['unset', 'evening']);
  assert.deepEqual(normalizePlans(undefined), []);
});

test('拒绝无效内容', () => {
  const cases = [
    [{ start: '10:00', end: '09:00' }, /晚于/], [{ start: '10:00', end: '10:00' }, /晚于/],
    [{ end: '09:00' }, /开始时间/], [{ start: '25:00' }, /时间格式/], [{ date: '2026-02-30' }, /日期/],
    [{ placeId: '', title: '  ' }, /地点或/], [{ period: 'noon' }, /时段/],
    [{ reservationStatus: 'x' }, /预约/], [{ id: 'x' }, /编号/]
  ];
  for (const [extra, message] of cases) assert.throws(() => add(extra), { status: 400, message });
  assert.throws(() => changePlans([], { action: 'plan_unknown' }), { status: 400 });
});

test('旧页面编辑时不会丢掉时段', () => {
  const { period, ...old } = base;
  assert.equal(changePlans([base], { action: 'plan_edit', plan: { ...old, note: '改' } })[0].period, 'morning');
});

test('拖动可以改变顺序和时段，且不改动原数组', () => {
  const plans = [make(1, { start: '09:00' }), make(2), make(3, { period: 'evening' }), make(4), make(5, { start: '08:00' })];
  const move = (id, period, before = null) => changePlans(plans, {
    action: 'plan_move', planId: 'plan_0000000' + id, period, beforeId: before && 'plan_0000000' + before
  });
  const morning = rows => ids(rows.filter(p => p.period === 'morning'));
  // 上午原本显示为 5(08:00) 2 4 1(09:00)
  assert.equal(morning(move(4, 'morning', 5)), '4521');
  assert.equal(morning(move(2, 'morning')), '5412');
  assert.equal(morning(move(3, 'morning', 1)), '52431');
  assert.equal(morning(move(2, 'morning', 9)), '5412');
  assert.equal(ids(move(2, 'evening', 3).filter(p => p.period === 'evening')), '23');
  // 定时的可以和不定时的换位，但彼此仍按时间排列。
  assert.equal(morning(move(1, 'morning', 5)), '5124');
  assert.throws(() => move(1, 'evening'), /修改时间/);
  assert.throws(() => move(2, 'noon'), /时段/);
  assert.equal(ids(plans), '12345');
});

test('删除后可以放回原位', () => {
  const plans = [make(1), make(2), make(3)];
  const removed = changePlans(plans, { action: 'plan_remove', planId: make(2).id });
  assert.equal(ids(removed), '13');
  assert.equal(ids(changePlans(removed, { action: 'plan_add', plan: make(2), index: 1 })), '123');
  assert.throws(() => changePlans(removed, { action: 'plan_remove', planId: make(2).id }), { status: 409 });
});

test('预约时间可以只填开始、只填截止或都不填', () => {
  const reserve = (reservationTime, reservationEnd, reservationStatus = 'reserved') =>
    add({ reservationStatus, reservationTime, reservationEnd })[0];
  for (const [start, end] of [['', ''], ['09:00', ''], ['', '10:00'], ['09:00', '10:00']]) {
    const saved = reserve(start, end);
    assert.deepEqual([saved.reservationTime, saved.reservationEnd], [start, end]);
  }
  assert.throws(() => reserve('10:00', '09:00'), /截止/);
  assert.throws(() => reserve('', '9点'), /时间格式/);
  assert.equal(reserve('10:00', '09:00', 'none').reservationEnd, '');
  const old = reserve('09:00', '10:00');
  const { reservationEnd, ...legacy } = old;
  assert.equal(changePlans([old], { action: 'plan_edit', plan: legacy })[0].reservationEnd, '10:00');
});

test('删除定时计划后其余顺序不变，撤销后完全复原', () => {
  const plans = normalizePlans([make(1, { start: '09:00' }), make(2), make(4), make(5, { start: '08:00' })]);
  assert.equal(ids(plans), '5241');
  const removed = changePlans(plans, { action: 'plan_remove', planId: make(1).id });
  assert.equal(ids(removed), '524');
  assert.deepEqual(changePlans(removed, { action: 'plan_add', plan: plans[3], index: 3 }), plans);
});

test('删除整天只影响当天，撤销后顺序不变', () => {
  const plans = normalizePlans([make(1), make(2, { date: '2026-12-30' }), make(3), make(4, { start: '09:00' })]);
  const removed = changePlans(plans, { action: 'plan_remove_day', date: base.date });
  assert.equal(ids(removed), '2');
  const day = plans.filter(p => p.date === base.date);
  const restore = { action: 'plan_restore_day', plans: day };
  assert.deepEqual(changePlans(removed, restore).filter(p => p.date === base.date), day);
  assert.throws(() => changePlans(plans, restore), { status: 409 });
  assert.throws(() => changePlans(plans, { action: 'plan_remove_day', date: 'x' }), /日期/);
  assert.throws(() => changePlans(plans, { action: 'plan_restore_day', plans: [] }), { status: 400 });
});

test('标记完成', () => {
  assert.equal(changePlans([base], { action: 'plan_toggle', planId: base.id, done: true })[0].done, true);
});
