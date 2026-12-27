'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { majority } = require('../map-focus.js');

const view = { width: 300, height: 500 };
const at = (x, y) => ({ x, y });
const cluster = Array.from({ length: 10 }, (_, i) => at((i % 5) * 60, Math.floor(i / 5) * 200));

test('偏远的少数地点不会把地图拉远', () => {
  const far = [at(9000, 0), at(9000, 40)];
  assert.deepEqual(majority([...cluster, ...far], view), cluster);
});

test('地点集中时全部显示', () => {
  assert.deepEqual(majority(cluster, view), cluster);
});

test('只差一级缩放时，不会为此丢掉太多地点', () => {
  const near = [at(500, 0), at(500, 100), at(500, 200), at(500, 300)];
  assert.equal(majority([...cluster, ...near], view).length, 14);
});

test('至少包含七成；分成两片且都不够七成时都显示', () => {
  const other = cluster.map(p => at(p.x + 20000, p.y));
  assert.equal(majority([...cluster, ...other], view).length >= 14, true);
});

test('地点很少时不舍弃，空列表和重合地点也正常', () => {
  const three = [at(0, 0), at(10, 0), at(9000, 0)];
  assert.deepEqual(majority(three, view), three);
  assert.deepEqual(majority([], view), []);
  assert.equal(majority([at(1, 1), at(1, 1)], view).length, 2);
});

test('五百个地点也很快', () => {
  const many = Array.from({ length: 500 }, (_, i) => at((i * 7919) % 5000, (i * 104729) % 5000));
  const start = performance.now();
  majority(many, view);
  assert.ok(performance.now() - start < 1000);
});
