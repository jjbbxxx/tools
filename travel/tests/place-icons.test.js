'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ICONS, LABELS, iconKey } = require('../place-icons.js');

const key = (category, type, name = '某处') => iconKey({ category, subLabel: `${type} · ${category}`, name, isCustom: true });

test('按高德返回的类型精确对照', () => {
  const cases = [['风景名胜', '公园', 'park'], ['风景名胜', '寺庙道观', 'palace'], ['风景名胜', '动物园', 'zoo'],
    ['餐饮美食', '火锅店', 'hotpot'], ['餐饮美食', '北京菜', 'restaurant'], ['餐饮美食', '咖啡厅', 'cafe'],
    ['科教文化', '美术馆', 'gallery'], ['科教文化', '博物馆', 'museum'], ['科教文化', '高等院校', 'college'],
    ['购物商圈', '购物中心', 'shop'], ['购物商圈', '超市', 'grocery'], ['住宿酒店', '五星级宾馆', 'bed'],
    ['休闲娱乐', '游乐场', 'amusement'], ['休闲娱乐', '电影院', 'cinema'], ['交通出行', '火车站', 'rail'],
    ['交通出行', '地铁站', 'metro'], ['交通出行', '飞机场', 'airport'], ['交通出行', '公共停车场', 'parking']];
  for (const [category, type, expected] of cases) assert.equal(key(category, type), expected, type);
});

test('不从名称里猜：名称带有其他地点的字眼也不受影响', () => {
  assert.equal(key('餐饮美食', '中餐厅', '故宫角楼咖啡火锅'), 'restaurant');
  assert.equal(key('住宿酒店', '宾馆酒店', '天坛公园酒店'), 'bed');
  assert.equal(key('风景名胜', '国家级景点', '上海路小宫殿'), 'camera');
  assert.equal(key('科教文化', '培训机构', '艺术大学辅导班'), 'library');
});

test('少数北京地标按开头名称识别，且只限景点', () => {
  assert.equal(key('风景名胜', '公园', '天坛公园'), 'altar');
  assert.equal(key('风景名胜', '世界遗产', '故宫博物院'), 'palace');
  assert.equal(key('风景名胜', '国家级景点', '八达岭长城'), 'great-wall');
  assert.equal(key('购物商圈', '商场', '天坛商场'), 'shop');
});

test('类型不认识时用分类的通用图标，多个类型取第一个认识的', () => {
  assert.equal(key('风景名胜', '全新类型'), 'camera');
  assert.equal(key('交通出行', '全新类型'), 'marker');
  assert.equal(key('风景名胜', '风景名胜|公园'), 'park');
  assert.equal(iconKey({ category: '不存在', name: 'x' }), 'marker');
});

test('自带的地点使用指定图标，且图标名符合服务端格式', () => {
  assert.equal(iconKey({ category: '风景名胜', subLabel: '广场 · 风景名胜', icon: 'gate' }), 'gate');
  assert.equal(key('风景名胜', '公园'), 'park');
  for (const [name, svg] of Object.entries(ICONS)) {
    assert.match(name, /^[a-z-]{1,24}$/);
    assert.match(svg, /^<svg viewBox="0 0 \d+ \d+" fill="currentColor"/);
  }
});

test('手动指定的图标优先，每个图标都有中文名', () => {
  const place = { category: '风景名胜', subLabel: '公园 · 风景名胜', name: '天坛公园', isCustom: true };
  assert.equal(iconKey({ ...place, iconChoice: 'zoo' }), 'zoo');
  assert.equal(iconKey({ ...place, iconChoice: '' }), 'altar');
  assert.equal(iconKey({ ...place, iconChoice: 'unknown' }), 'altar');
  assert.deepEqual(Object.keys(LABELS).sort(), Object.keys(ICONS).sort());
});
