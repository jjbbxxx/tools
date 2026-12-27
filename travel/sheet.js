// 手机端底部面板：收起（只露标签）、半屏、展开三档，可拖动。电脑上不生效。
function createSheet({ panel, header, onChange }) {
  const STATES = ['peek', 'half', 'full'];
  const mobile = matchMedia('(max-width: 1023px)');
  let state = 'peek';
  let drag = null;

  function heightOf(name) {
    if (name === 'peek') return header.offsetHeight + parseFloat(getComputedStyle(panel).paddingBottom);
    return Math.round(name === 'half' ? innerHeight * 0.45 : innerHeight - 64);
  }
  // 地图留白以面板停稳后的高度为准；展开时地图基本不可见，按半屏计算。
  const inset = () => mobile.matches ? heightOf(state === 'full' ? 'half' : state) : 0;

  function apply() {
    panel.dataset.sheet = mobile.matches ? state : 'desktop';
    panel.style.height = mobile.matches ? heightOf(state) + 'px' : '';
    document.documentElement.style.setProperty('--sheet-inset', inset() + 'px');
  }
  function set(next) {
    const changed = state !== next;
    state = next;
    apply();
    if (changed) onChange();
  }

  header.addEventListener('pointerdown', event => {
    if (!mobile.matches || drag || event.button !== 0) return;
    event.preventDefault(); // 避免拖动时选中文字
    drag = { id: event.pointerId, startY: event.clientY, height: panel.offsetHeight, moved: false, lastY: event.clientY, lastTime: event.timeStamp, speed: 0 };
  });
  addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const distance = drag.startY - event.clientY;
    if (!drag.moved && Math.abs(distance) < 6) return;
    drag.moved = true;
    const elapsed = event.timeStamp - drag.lastTime;
    if (elapsed > 0) drag.speed = (drag.lastY - event.clientY) / elapsed;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    panel.classList.add('is-moving');
    panel.style.height = Math.max(heightOf('peek'), Math.min(heightOf('full'), drag.height + distance)) + 'px';
  });
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    const { moved, speed } = drag;
    drag = null;
    if (!moved) return;
    panel.classList.remove('is-moving');
    // 松手后的点击不应再切换标签。
    const block = e => { e.preventDefault(); e.stopPropagation(); };
    addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', block, { capture: true }), 50);
    const height = panel.offsetHeight;
    const nearest = STATES.reduce((a, b) => Math.abs(heightOf(b) - height) < Math.abs(heightOf(a) - height) ? b : a);
    // 快速一划时，朝划动方向走一档。
    const flick = Math.abs(speed) > 0.5 && event.type === 'pointerup';
    const target = !flick ? nearest : speed > 0
      ? STATES.find(s => heightOf(s) > height) || 'full'
      : [...STATES].reverse().find(s => heightOf(s) < height) || 'peek';
    set(target);
  }
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('resize', apply);
  apply();

  return { set, inset, get: () => state, isMobile: () => mobile.matches, refresh: apply };
}
