'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../plan-model.js');

const plan = (id, extra = {}) => ({ id, date: '2026-12-29', period: 'unset', start: '', end: '', placeId: id, title: '', ...extra });

test('日期前进、后退、跨年都正确', () => {
  assert.equal(M.addDays('2026-12-28', 1), '2026-12-29');
  assert.equal(M.addDays('2026-12-28', -1), '2026-12-27');
  assert.equal(M.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(M.today(new Date(2026, 11, 28, 0, 5)), '2026-12-28');
  assert.equal(M.longDate('2026-12-29'), '12月29日 周二');
  assert.equal(M.shortDate('2026-01-05'), '1/5');
});

test('按时段排序，不定时的保持手动位置，定时的按时间先后', () => {
  const rows = [plan('a'), plan('b', { period: 'morning' }), plan('c', { start: '18:30' }),
    plan('d', { start: '09:00' }), plan('e', { period: 'morning' }), plan('f', { date: '2026-12-28' })];
  assert.equal(M.sortPlans(rows).map(p => p.id).join(''), 'fbdeca');
  const mixed = [plan('x', { start: '11:00' }), plan('y', { period: 'morning' }), plan('z', { start: '08:00' })];
  assert.equal(M.sortPlans(mixed).map(p => p.id).join(''), 'zyx');
  assert.equal(M.plansOn(rows, '2026-12-29').length, 5);
});

test('打开时选今天或最近的行程日', () => {
  const rows = [plan('a', { date: '2026-12-20' }), plan('b', { date: '2026-12-30' })];
  assert.equal(M.initialDate(rows, '2026-12-28'), '2026-12-30');
  assert.equal(M.initialDate(rows, '2027-01-05'), '2026-12-30');
  assert.equal(M.initialDate([], '2026-12-28'), '2026-12-28');
  assert.deepEqual(M.tripDates(rows, ['2026-12-30', '2026-12-25']), ['2026-12-20', '2026-12-25', '2026-12-30']);
});

test('地图编号跳过已删除地点和自定义活动，待定不编号', () => {
  const rows = [plan('p1', { placeId: 'x', period: 'morning' }), plan('p2', { placeId: '', title: '休息', start: '13:00' }),
    plan('p3', { placeId: 'gone', start: '14:00' }), plan('p4', { placeId: 'y', start: '15:00' }),
    plan('p5', { placeId: 'x', period: 'evening' }), plan('p6', { placeId: 'z' })];
  const { stops, labels, path } = M.dayStops(rows, '2026-12-29', [{ id: 'x' }, { id: 'y' }, { id: 'z' }]);
  assert.deepEqual([...stops], [['x', ['1', '3']], ['y', ['2']], ['z', ['待']]]);
  assert.equal(labels.get('p4'), '2');
  assert.deepEqual(path.map(p => p.id), ['x', 'y', 'x']);
});

test('时间文字和表单校验', () => {
  assert.equal(M.timeText(plan('a')), '时间不定');
  assert.equal(M.timeText(plan('a', { start: '18:30' })), '18:30 起');
  assert.equal(M.timeText(plan('a', { start: '09:00', end: '11:30' })), '09:00–11:30');
  assert.equal(M.planError(plan('a')), '');
  assert.equal(M.reservationText(plan('a')), '');
  assert.equal(M.reservationText(plan('a', { reservationTime: '09:00' })), '09:00');
  assert.equal(M.reservationText(plan('a', { reservationEnd: '10:00' })), '10:00 前');
  assert.equal(M.reservationText(plan('a', { reservationTime: '09:00', reservationEnd: '10:00' })), '09:00–10:00');
  assert.match(M.planError(plan('a', { reservationTime: '10:00', reservationEnd: '09:00' })), /截止/);
  assert.match(M.planError(plan('a', { placeId: '' })), /地点/);
  assert.match(M.planError(plan('a', { start: '10:00', end: '09:00' })), /晚于/);
  assert.match(M.planError(plan('a', { end: '09:00' })), /开始/);
  assert.match(M.planError(plan('a', { date: '' })), /日期/);
});
