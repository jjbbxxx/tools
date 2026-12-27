// “计划”模块：面板、添加和编辑弹窗。地图和同步由页面传入，这里不直接访问。
function createPlanPanel({ panel, dialog, esc, getPlaces, getActiveId, change, toast, focusPlace, onDayChange }) {
  const M = PlanModel;
  const form = dialog.querySelector('form');
  const field = form.elements;
  const errorEl = dialog.querySelector('.plan-error');
  let plans = [];
  let date = null;
  let extraDates = [];
  let editing = null;
  let saving = false;
  let drag = null;
  let activePlan = null;

  const placeOf = plan => getPlaces().find(p => p.id === plan.placeId);
  const nameOf = plan => plan.title || placeOf(plan)?.name || (plan.placeId ? '地点已删除' : '未命名活动');
  const day = () => M.dayStops(plans, date || M.today(), getPlaces());

  function reservationHtml(plan) {
    if (plan.reservationStatus === 'none') return '';
    const reserved = plan.reservationStatus === 'reserved';
    const label = `${reserved ? '已预约' : '待预约'} ${M.reservationText(plan)}`.trim();
    return `<span class="plan-tag ${reserved ? 'is-reserved' : ''}">${esc(label)}</span>`;
  }

  function itemHtml(plan, label) {
    const place = placeOf(plan);
    const subtitle = plan.title && place ? place.name : plan.title && plan.placeId ? '地点已删除' : '';
    const active = place ? place.id === getActiveId() : plan.id === activePlan;
    return `<li class="plan-item ${plan.done ? 'is-done' : ''} ${active ? 'is-active' : ''}" data-plan="${esc(plan.id)}">
      <button type="button" class="plan-main" data-act="open">
        <span class="plan-number ${label === '待' ? 'is-pending' : ''} ${label ? '' : 'is-empty'}">${label || ''}</span>
        <span class="plan-body">
          <span class="plan-time">${esc(M.timeText(plan))}${reservationHtml(plan)}</span>
          <strong>${esc(nameOf(plan))}</strong>
          ${subtitle ? `<span class="plan-sub">${esc(subtitle)}</span>` : ''}
          ${plan.note ? `<span class="plan-sub">${esc(plan.note)}</span>` : ''}
        </span>
      </button>
      <button type="button" class="plan-handle" aria-label="拖动排序，也可按上下方向键" title="拖动排序">⠿</button>
      <div class="plan-actions">
        <button type="button" data-act="toggle" aria-pressed="${plan.done}">${plan.done ? '✓ 已完成' : '完成'}</button>
        <span class="plan-spacer"></span>
        <button type="button" data-act="edit">编辑</button>
        <button type="button" data-act="remove">删除</button>
      </div>
    </li>`;
  }

  function render() {
    if (!date || drag?.active()) return;
    const { labels } = day();
    const rows = M.plansOn(plans, date);
    const dates = M.tripDates(plans, [...extraDates, date]);
    const strip = panel.querySelector('.plan-days');
    const scrollLeft = strip.scrollLeft;
    strip.innerHTML = dates.map(d => `
      <button type="button" data-date="${d}" aria-pressed="${d === date}">
        <strong>${M.shortDate(d)}</strong><span>${d === M.today() ? '今天' : M.weekday(d)} · ${plans.filter(p => p.date === d).length}项</span>
      </button>`).join('') + '<button type="button" class="plan-add-day" data-add-day>＋ 加一天</button>';
    strip.scrollLeft = scrollLeft;
    panel.querySelector('.plan-date-title').textContent = M.longDate(date);
    panel.querySelector('.plan-date-count').textContent = rows.length
      ? `${rows.length} 项${rows.some(p => p.done) ? `，完成 ${rows.filter(p => p.done).length}` : ''}` : '还没有安排';
    panel.querySelector('.plan-jump').value = date;
    panel.querySelector('.plan-remove-day').hidden = !rows.length && dates.length === 1;
    panel.querySelector('.plan-sections').innerHTML = M.PERIODS.map(({ id, name, empty }) => {
      const group = rows.filter(p => M.periodOf(p) === id);
      return `<section class="plan-section"><header><h3>${name}</h3>
        <button type="button" data-add="${id}" aria-label="在${name}添加计划">＋ 添加</button></header>
        <ul data-period="${id}">${group.map(p => itemHtml(p, labels.get(p.id))).join('')}</ul>
        ${group.length ? '' : `<p class="plan-empty">${empty}</p>`}
      </section>`;
    }).join('');
  }

  function selectDate(next) {
    if (!next) return;
    date = next;
    render();
    panel.querySelector('.plan-days [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    panel.scrollTop = panel.querySelector('.plan-sections').scrollTop = 0;
    onDayChange();
  }

  function update(next) {
    plans = next;
    date ??= M.initialDate(plans);
  }

  // --- 添加和编辑 ---
  function syncForm() {
    const timed = !!field.start.value;
    for (const input of form.querySelectorAll('[type="time"]')) input.classList.toggle('is-empty', !input.value);
    if (timed) field.period.value = M.periodOf({ start: field.start.value });
    for (const radio of field.period) radio.disabled = timed;
    dialog.querySelector('.plan-period-hint').hidden = !timed;
    dialog.querySelector('.plan-reservation-time').hidden = field.reservationStatus.value === 'none';
  }

  function openDialog(defaults = {}) {
    editing = defaults.id ? defaults : null;
    const plan = { date: date || M.today(), period: 'unset', start: '', end: '', placeId: '', title: '',
      reservationStatus: 'none', reservationTime: '', reservationEnd: '', note: '', ...defaults };
    const places = [...getPlaces()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    const missing = plan.placeId && !places.some(p => p.id === plan.placeId);
    field.placeId.innerHTML = '<option value="">不选地点，只写活动</option>' +
      (missing ? `<option value="${esc(plan.placeId)}">地点已删除</option>` : '') +
      places.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    for (const key of ['date', 'start', 'end', 'placeId', 'title', 'reservationStatus', 'reservationTime', 'reservationEnd', 'note']) {
      field[key].value = plan[key];
    }
    field.period.value = M.periodOf(plan);
    dialog.querySelector('h2').textContent = editing ? '编辑计划' : '添加计划';
    errorEl.textContent = '';
    syncForm();
    dialog.hidden = false;
    form.scrollTop = 0;
    if (!plan.placeId && !editing) field.placeId.focus();
  }

  function closeDialog() {
    dialog.hidden = true;
    editing = null;
  }

  function readForm() {
    const reservationStatus = field.reservationStatus.value;
    return {
      id: editing?.id || 'plan_' + crypto.randomUUID(),
      date: field.date.value, period: field.period.value, start: field.start.value, end: field.end.value,
      placeId: field.placeId.value, title: field.title.value.trim(), reservationStatus,
      reservationTime: reservationStatus === 'none' ? '' : field.reservationTime.value,
      reservationEnd: reservationStatus === 'none' ? '' : field.reservationEnd.value,
      note: field.note.value.trim(),
      done: !!(editing && plans.find(p => p.id === editing.id)?.done)
    };
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const plan = readForm();
    errorEl.textContent = M.planError(plan);
    if (errorEl.textContent) return;
    const button = form.querySelector('[type="submit"]');
    saving = button.disabled = true;
    const saved = await change(editing ? 'plan_edit' : 'plan_add', { plan });
    saving = button.disabled = false;
    if (!saved) return;
    const period = M.PERIODS.find(p => p.id === M.periodOf(plan)).name;
    closeDialog();
    selectDate(plan.date);
    toast(`已保存到 ${M.longDate(plan.date)} ${period}`);
  }

  async function remove(plan) {
    const index = plans.findIndex(p => p.id === plan.id);
    if (!await change('plan_remove', { planId: plan.id })) return;
    toast(`已删除「${nameOf(plan)}」`, {
      label: '撤销',
      run: async () => { if (await change('plan_add', { plan, index })) toast('已恢复'); }
    });
  }

  // 空的日期只存在于本机，直接移除；有计划的会从所有人的行程中删除。
  async function removeDay() {
    const target = date;
    const rows = M.plansOn(plans, target);
    if (rows.length) {
      if (!confirm(`删除 ${M.longDate(target)} 的全部 ${rows.length} 项计划？所有人的行程都会同步删除。`)) return;
      if (!await change('plan_remove_day', { date: target })) return;
    }
    extraDates = extraDates.filter(d => d !== target);
    const dates = M.tripDates(plans, extraDates);
    selectDate(dates.find(d => d > target) || dates.at(-1) || M.today());
    toast(`已删除 ${M.longDate(target)}`, rows.length ? {
      label: '撤销',
      run: async () => { if (await change('plan_restore_day', { plans: rows })) selectDate(target); }
    } : undefined);
  }

  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.date) return selectDate(button.dataset.date);
    if ('addDay' in button.dataset) {
      const next = M.addDays(M.tripDates(plans, [...extraDates, date]).at(-1), 1);
      extraDates = [...extraDates, date, next];
      return selectDate(next);
    }
    if ('removeDay' in button.dataset) return removeDay();
    if (button.dataset.add) return openDialog({ period: button.dataset.add });
    const plan = plans.find(p => p.id === button.closest('[data-plan]')?.dataset.plan);
    if (!plan) return;
    switch (button.dataset.act) {
      case 'open':
        activePlan = placeOf(plan) || activePlan === plan.id ? null : plan.id;
        return placeOf(plan) ? focusPlace(plan.placeId) : render();
      case 'toggle': return change('plan_toggle', { planId: plan.id, done: !plan.done });
      case 'edit': return openDialog(plan);
      case 'remove': return remove(plan);
    }
  });
  // --- 排序 ---
  async function movePlan(planId, period, beforeId) {
    const plan = plans.find(p => p.id === planId);
    if (!plan) return render();
    if (plan.start && period !== M.periodOf(plan)) {
      render();
      return toast('已有具体时间，请修改时间来更换时段');
    }
    const group = M.plansOn(plans, date).filter(p => M.periodOf(p) === period);
    const index = group.findIndex(p => p.id === planId);
    if (index >= 0 && (group[index + 1]?.id ?? null) === beforeId) return render();
    if (!await change('plan_move', { planId, period, beforeId })) return render();
    const after = M.plansOn(plans, date).filter(p => M.periodOf(p) === period);
    if (plan.start && after.map(p => p.id).join() === group.map(p => p.id).join()) toast('有具体时间的计划按时间先后排列');
  }

  // 键盘操作：焦点在拖动手柄上时，用上下方向键移动，可跨时段。
  async function moveByKey(event) {
    const handle = event.target.closest('.plan-handle');
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!handle || !step) return;
    event.preventDefault();
    const planId = handle.closest('[data-plan]').dataset.plan;
    const plan = plans.find(p => p.id === planId);
    const period = M.periodOf(plan);
    const group = M.plansOn(plans, date).filter(p => M.periodOf(p) === period);
    const target = group.findIndex(p => p.id === planId) + step;
    if (target >= 0 && target < group.length) {
      await movePlan(planId, period, group[step < 0 ? target : target + 1]?.id ?? null);
    } else {
      const next = M.PERIODS[M.PERIODS.findIndex(p => p.id === period) + step];
      if (!next) return;
      const first = M.plansOn(plans, date).find(p => M.periodOf(p) === next.id);
      await movePlan(planId, next.id, step > 0 ? first?.id ?? null : null);
    }
    panel.querySelector(`[data-plan="${planId}"] .plan-handle`)?.focus();
  }
  panel.addEventListener('keydown', moveByKey);
  drag = createPlanDrag({ list: panel.querySelector('.plan-sections'), onDrop: movePlan, onCancel: render });

  panel.querySelector('.plan-jump').addEventListener('change', event => selectDate(event.target.value));
  form.addEventListener('submit', submit);
  form.addEventListener('input', syncForm);
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-close]')) closeDialog();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !dialog.hidden) closeDialog();
  });

  return {
    update, render, day, openDialog,
    monthDay: () => (date || M.today()).split('-').slice(1).map(Number),
    dayLabel: (noun = '计划') => !date || date === M.today() ? `今日${noun}` : `${M.shortDate(date)} ${noun}`,
    // 地点排序和气泡用：按行程先后返回某个地点的安排。
    sorted: () => M.sortPlans(plans),
    describe: placeId => M.sortPlans(plans).filter(p => p.placeId === placeId).map(p =>
      `${M.shortDate(p.date)} ${p.start || M.PERIODS.find(x => x.id === M.periodOf(p)).name}`).join('、')
  };
}
