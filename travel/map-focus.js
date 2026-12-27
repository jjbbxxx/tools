// 从一组地点中挑出“大多数”，让地图能放大到刚好装下它们。不接触页面，可直接在 Node 中测试。
(root => {
  'use strict';
  const MIN_SHARE = 0.7;     // 至少包含七成地点
  const COST_PER_ZOOM = 0.25; // 每多缩小一级，至少要多装下四分之一的地点才划算

  // points 是最大缩放级别下的像素坐标，view 是地图可见区域的像素尺寸。
  // 依次以每个地点为中心，由近到远逐个纳入；在所有方案里取“装下的比例”减“缩小代价”最高的。
  function majority(points, view) {
    const total = points.length;
    const least = Math.ceil(total * MIN_SHARE);
    let best = { score: -Infinity, span: Infinity, chosen: points };
    for (const center of points) {
      const nearest = points.map((point, index) => ({ point, index,
        distance: Math.max(Math.abs(point.x - center.x) / view.width, Math.abs(point.y - center.y) / view.height)
      })).sort((a, b) => a.distance - b.distance);
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      nearest.forEach(({ point }, i) => {
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
        bottom = Math.max(bottom, point.y);
        if (i + 1 < least) return;
        const span = Math.max((right - left) / view.width, (bottom - top) / view.height);
        const levels = Math.max(0, Math.ceil(Math.log2(span)));
        const score = (i + 1) / total - COST_PER_ZOOM * levels;
        if (score < best.score || (score === best.score && span >= best.span)) return;
        best = { score, span, chosen: nearest.slice(0, i + 1) };
      });
    }
    return best.chosen === points ? points
      : [...best.chosen].sort((a, b) => a.index - b.index).map(({ point }) => point);
  }

  const api = { majority };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MapFocus = api;
})(globalThis);
