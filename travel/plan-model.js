// 每日计划的日期、时段和排序规则。不接触页面，可直接在 Node 中测试。
(root => {
  'use strict';
  const PERIODS = [
    { id: 'morning', name: '上午', empty: '暂时还没有计划哦～睡个懒觉也不错' },
    { id: 'afternoon', name: '下午', empty: '下午还空着呢～随便逛逛也很好' },
    { id: 'evening', name: '晚上', empty: '晚上还没安排～去吃顿好的吧' },
    { id: 'unset', name: '待定', empty: '没有纠结中的事，真棒～' }
  ];
  const rank = id => PERIODS.findIndex(p => p.id === id);

  // 日期一律按 UTC 计算，不受所在时区影响。
  const parse = date => new Date(date + 'T00:00:00Z');
  function addDays(date, days) {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
  }
  function today(now = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
  const weekday = date => '周' + '日一二三四五六'[parse(date).getUTCDay()];
  const shortDate = date => date.split('-').slice(1).map(Number).join('/');
  function longDate(date) {
    const [, month, day] = date.split('-').map(Number);
    return `${month}月${day}日 ${weekday(date)}`;
  }

  function periodOf(plan) {
    if (plan.start) return plan.start < '12:00' ? 'morning' : plan.start < '18:00' ? 'afternoon' : 'evening';
    return rank(plan.period) >= 0 ? plan.period : 'unset';
  }

  // 同一时段内以保存的顺序为准，但有具体时间的计划之间始终按时间先后。
  // 与 server/travel/plans.js 中的 orderGroup 保持一致。
  function orderGroup(group) {
    const timed = group.filter(p => p.start).sort((a, b) => a.start.localeCompare(b.start));
    return group.map(p => p.start ? timed.shift() : p);
  }
  function sortPlans(plans) {
    const groups = new Map();
    for (const plan of plans) {
      const key = `${plan.date} ${rank(periodOf(plan))}`;
      groups.set(key, [...(groups.get(key) || []), plan]);
    }
    return [...groups.keys()].sort().flatMap(key => orderGroup(groups.get(key)));
  }
  const plansOn = (plans, date) => sortPlans(plans.filter(p => p.date === date));

  function tripDates(plans, extra = []) {
    return [...new Set([...plans.map(p => p.date), ...extra])].sort();
  }
  function initialDate(plans, current = today()) {
    const dates = tripDates(plans);
    return dates.find(date => date >= current) || dates.at(-1) || current;
  }

  // 已定时段的地点按顺序编号，待定的不编号。同一地点可以出现多次。
  function dayStops(plans, date, places) {
    const byId = new Map(places.map(p => [p.id, p]));
    const stops = new Map();
    const labels = new Map();
    const path = [];
    let number = 0;
    for (const plan of plansOn(plans, date)) {
      const place = byId.get(plan.placeId);
      if (!place) continue;
      const pending = periodOf(plan) === 'unset';
      const label = pending ? '待' : String(++number);
      labels.set(plan.id, label);
      stops.set(place.id, [...(stops.get(place.id) || []), label]);
      if (!pending) path.push(place);
    }
    return { stops, labels, path };
  }

  function timeText(plan) {
    if (!plan.start) return '时间不定';
    return plan.end ? `${plan.start}–${plan.end}` : `${plan.start} 起`;
  }

  function reservationText(plan) {
    const { reservationTime: start, reservationEnd: end } = plan;
    if (start && end) return `${start}–${end}`;
    return start || (end ? `${end} 前` : '');
  }

  function planError(plan) {
    if (!plan.date) return '请选择日期';
    if (!plan.placeId && !plan.title) return '请选择地点或填写活动名称';
    if (plan.end && !plan.start) return '请先填写开始时间';
    if (plan.end && plan.end <= plan.start) return '结束时间需要晚于开始时间';
    if (plan.reservationTime && plan.reservationEnd && plan.reservationEnd <= plan.reservationTime) {
      return '预约截止时间需要晚于开始时间';
    }
    return '';
  }

  const api = { PERIODS, addDays, today, weekday, shortDate, longDate, periodOf, sortPlans, plansOn,
    tripDates, initialDate, dayStops, timeText, reservationText, planError };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlanModel = api;
})(globalThis);
