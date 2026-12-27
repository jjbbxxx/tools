// 像 App 一样固定页面：禁止网页缩放和下拉刷新，地图自己的手势不受影响。
// iOS Safari 会忽略 viewport 的 user-scalable=no，因此需要在这里拦截。
(() => {
  const options = { passive: false };
  const element = target => target instanceof Element ? target : target?.parentElement;
  const inMap = target => !!element(target)?.closest('#map');

  // 触摸点所在的、确实可以滚动的容器；没有的话，滑动只会拖动整个网页。
  function canScroll(target) {
    for (let el = element(target); el && el !== document.body; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (/auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight) return true;
      if (/auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth) return true;
      if (el.matches('textarea, input')) return true;
    }
    return false;
  }

  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, event => event.preventDefault(), options);
  }
  document.addEventListener('touchmove', event => {
    if (!event.cancelable || inMap(event.target)) return;
    if (event.touches.length > 1 || !canScroll(event.target)) event.preventDefault();
  }, options);
  // 电脑触控板双指缩放（Chrome 等）表现为按住 Ctrl 的滚轮。
  document.addEventListener('wheel', event => {
    if (event.ctrlKey && !inMap(event.target)) event.preventDefault();
  }, options);
})();
