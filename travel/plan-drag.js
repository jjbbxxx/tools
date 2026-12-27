// 计划列表的拖动排序。鼠标可拖整张卡片；触屏只能拖手柄，避免和滚动冲突。
function createPlanDrag({ list, onDrop, onCancel }) {
  const THRESHOLD = 5;
  const EDGE = 48;
  let session = null;
  // 电脑上滚动列表本身，手机上滚动整个面板。
  const scroller = () => getComputedStyle(list).overflowY === 'auto' ? list : list.parentElement;

  function begin() {
    const { item, startY } = session;
    const rect = item.getBoundingClientRect();
    const ghost = item.cloneNode(true);
    ghost.classList.add('plan-ghost');
    ghost.style.width = rect.width + 'px';
    ghost.style.left = rect.left + 'px';
    document.body.append(ghost);
    const marker = document.createElement('li');
    marker.className = 'plan-drop';
    item.classList.add('is-dragging');
    document.documentElement.classList.add('plan-dragging');
    session = { ...session, ghost, marker, grab: startY - rect.top, frame: requestAnimationFrame(autoScroll) };
  }

  // 根据指针高度找到所在时段和插入位置，并把指示线放过去。
  function place(y) {
    const groups = [...list.querySelectorAll('ul[data-period]')];
    const group = groups.find(ul => y < ul.closest('section').getBoundingClientRect().bottom) || groups.at(-1);
    const next = [...group.querySelectorAll('.plan-item')].filter(el => el !== session.item).find(el => {
      const rect = el.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    });
    group.insertBefore(session.marker, next || null);
    session.period = group.dataset.period;
    session.beforeId = next?.dataset.plan ?? null;
  }

  function update() {
    session.ghost.style.top = session.y - session.grab + 'px';
    place(session.y);
  }

  function autoScroll() {
    if (!session?.ghost) return;
    const target = scroller();
    const rect = target.getBoundingClientRect();
    const speed = session.y < rect.top + EDGE ? -8 : session.y > rect.bottom - EDGE ? 8 : 0;
    if (speed) {
      target.scrollTop += speed;
      place(session.y);
    }
    session.frame = requestAnimationFrame(autoScroll);
  }

  function finish(commit) {
    const ended = session;
    session = null;
    if (!ended?.ghost) return;
    cancelAnimationFrame(ended.frame);
    document.documentElement.classList.remove('plan-dragging');
    ended.ghost.remove();
    ended.item.classList.remove('is-dragging');
    // 松手后可能还会触发一次点击，拦下来以免误打开地点。
    const block = event => { event.preventDefault(); event.stopPropagation(); };
    addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', block, { capture: true }), 0);
    if (!commit) {
      ended.marker.remove();
      return onCancel();
    }
    ended.marker.replaceWith(ended.item);
    onDrop(ended.item.dataset.plan, ended.period, ended.beforeId);
  }

  list.addEventListener('pointerdown', event => {
    if (session || event.button !== 0) return;
    const item = event.target.closest('.plan-item');
    const handle = event.target.closest('.plan-handle');
    if (!item || (!handle && (event.pointerType !== 'mouse' || event.target.closest('.plan-actions button')))) return;
    session = { item, id: event.pointerId, startY: event.clientY, y: event.clientY };
  });
  addEventListener('pointermove', event => {
    if (event.pointerId !== session?.id) return;
    session.y = event.clientY;
    if (!session.ghost) {
      if (Math.abs(event.clientY - session.startY) < THRESHOLD) return;
      begin();
    }
    event.preventDefault();
    update();
  });
  addEventListener('pointerup', event => { if (event.pointerId === session?.id) finish(true); });
  addEventListener('pointercancel', event => { if (event.pointerId === session?.id) finish(false); });
  addEventListener('keydown', event => { if (event.key === 'Escape') finish(false); });

  return { active: () => !!session?.ghost };
}
