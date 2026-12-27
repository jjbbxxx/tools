'use strict';
// 每日计划的校验和修改规则。纯函数，不读写数据库，也不修改传入的数组。
const PERIODS = ['morning', 'afternoon', 'evening', 'unset'];
const STATUSES = ['reserved', 'pending', 'none'];
const MAX_PLANS = 1000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function check(valid, message = '计划格式错误', status = 400) {
  if (!valid) throw Object.assign(new Error(message), { status });
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function periodOf(start) {
  if (start < '12:00') return 'morning';
  return start < '18:00' ? 'afternoon' : 'evening';
}

// 有开始时间时，时段总是由时间决定，避免两者互相矛盾。
function resolvePeriod(start, period) {
  if (start) return periodOf(start);
  return PERIODS.includes(period) ? period : 'unset';
}

// 同一时段内以数组顺序为准，但有具体时间的计划之间始终按时间先后。
// 与 travel/plan-model.js 中的 orderGroup 保持一致。
function orderGroup(group) {
  const timed = group.filter(p => p.start).sort((a, b) => a.start.localeCompare(b.start));
  return group.map(p => p.start ? timed.shift() : p);
}

// 让数组顺序与页面显示一致，这样删除或移走一项时，其余各项的位置不会变。
function arrange(plans) {
  const key = p => p.date + p.period;
  const groups = Map.groupBy(plans, key);
  for (const [name, group] of groups) groups.set(name, orderGroup(group));
  return plans.map(p => groups.get(key(p)).shift());
}

function normalizePlans(plans) {
  if (!Array.isArray(plans)) return [];
  return arrange(plans.map(p => ({ ...p, period: resolvePeriod(p.start, p.period) })));
}

function parsePlan(p, previous) {
  check(p && typeof p === 'object');
  check(typeof p.id === 'string' && /^plan_[a-zA-Z0-9_-]{8,80}$/.test(p.id), '计划编号无效');
  check(validDate(p.date), '日期无效');
  for (const key of ['start', 'end', 'reservationTime']) {
    check(p[key] === '' || (typeof p[key] === 'string' && TIME.test(p[key])), '时间格式无效');
  }
  // 旧页面不会发送预约截止时间，编辑时保留原值。
  const reservationEnd = p.reservationEnd ?? previous?.reservationEnd ?? '';
  check(reservationEnd === '' || (typeof reservationEnd === 'string' && TIME.test(reservationEnd)), '时间格式无效');
  check(p.reservationStatus === 'none' || !p.reservationTime || !reservationEnd || reservationEnd > p.reservationTime,
    '预约截止时间需要晚于开始时间');
  check(!p.end || p.start, '请先填写开始时间');
  check(!p.end || p.end > p.start, '结束时间需要晚于开始时间');
  check(p.period === undefined || PERIODS.includes(p.period), '时段无效');
  check(typeof p.placeId === 'string' && p.placeId.length <= 80, '地点格式无效');
  check(typeof p.title === 'string' && typeof p.note === 'string');
  const title = p.title.trim().slice(0, 140);
  check(title || p.placeId, '请选择地点或填写活动名称');
  check(STATUSES.includes(p.reservationStatus), '预约状态无效');
  return {
    id: p.id,
    date: p.date,
    // 尚未刷新的旧页面不会发送时段，此时保留原来的安排。
    period: resolvePeriod(p.start, p.period ?? previous?.period),
    start: p.start,
    end: p.end,
    placeId: p.placeId,
    title,
    reservationStatus: p.reservationStatus,
    reservationTime: p.reservationStatus === 'none' ? '' : p.reservationTime,
    reservationEnd: p.reservationStatus === 'none' ? '' : reservationEnd,
    note: p.note.trim().slice(0, 300),
    done: !!p.done
  };
}

function findIndex(plans, id) {
  check(typeof id === 'string', '计划编号无效');
  const index = plans.findIndex(p => p.id === id);
  check(index >= 0, '计划不存在', 409);
  return index;
}

function addPlan(plans, body) {
  check(plans.length < MAX_PLANS, '每日计划数量已达上限');
  const added = parsePlan(body.plan);
  check(!plans.some(p => p.id === added.id), '计划编号重复', 409);
  // 撤销删除时会带上原来的位置。
  const index = Number.isInteger(body.index) && body.index >= 0
    ? Math.min(body.index, plans.length) : plans.length;
  return [...plans.slice(0, index), added, ...plans.slice(index)];
}

// 把计划放到某个时段中的 beforeId 之前；beforeId 为空或已不存在时放到末尾。
function movePlan(plans, body) {
  check(PERIODS.includes(body.period), '时段无效');
  check(body.beforeId === null || typeof body.beforeId === 'string');
  const current = plans[findIndex(plans, body.planId)];
  check(!current.start || current.period === body.period, '已有具体时间，请修改时间来更换时段');
  const moved = { ...current, period: body.period };
  const rest = plans.filter(p => p !== current);
  const inGroup = p => p.date === moved.date && p.period === moved.period;
  const group = rest.filter(inGroup);
  const found = group.findIndex(p => p.id === body.beforeId);
  const at = found < 0 ? group.length : found;
  return [...rest.filter(p => !inGroup(p)), ...group.slice(0, at), moved, ...group.slice(at)];
}

function applyChange(plans, body) {
  switch (body.action) {
    case 'plan_add': return addPlan(plans, body);
    case 'plan_edit': {
      const index = findIndex(plans, body.plan?.id);
      const edited = parsePlan(body.plan, plans[index]);
      return plans.map((p, i) => i === index ? edited : p);
    }
    case 'plan_remove': {
      const index = findIndex(plans, body.planId);
      return plans.filter((_, i) => i !== index);
    }
    case 'plan_toggle': {
      check(typeof body.done === 'boolean');
      const index = findIndex(plans, body.planId);
      return plans.map((p, i) => i === index ? { ...p, done: body.done } : p);
    }
    case 'plan_remove_day': {
      check(validDate(body.date), '日期无效');
      return plans.filter(p => p.date !== body.date);
    }
    // 撤销删除整天：一次放回，要么全部成功，要么都不改。
    case 'plan_restore_day':
      check(Array.isArray(body.plans) && body.plans.length > 0);
      return body.plans.reduce((all, plan) => addPlan(all, { plan }), plans);
    case 'plan_move': return movePlan(plans, body);
    default: return check(false);
  }
}

const changePlans = (plans, body) => arrange(applyChange(normalizePlans(plans), body));

module.exports = { changePlans, normalizePlans };
