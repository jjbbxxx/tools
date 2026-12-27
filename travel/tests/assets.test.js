'use strict';
// 页面引用的脚本和样式带内容指纹，避免手机把新页面和缓存里的旧样式混用。
// 改过文件后运行 UPDATE=1 node --test travel/tests/assets.test.js 更新指纹。
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');

const root = path.join(__dirname, '..');
const page = path.join(root, 'index.html');
const digest = file => createHash('sha256')
  .update(readFileSync(path.join(root, file), 'utf8').replaceAll('\r', '')).digest('hex').slice(0, 10);

test('页面引用的文件指纹是最新的', () => {
  const html = readFileSync(page, 'utf8');
  const updated = html.replace(/((?:src|href)="\.\/([\w.-]+\.(?:js|css)))(?:\?v=\w*)?"/g,
    (_, link, file) => `${link}?v=${digest(file)}"`);
  if (process.env.UPDATE) writeFileSync(page, updated);
  else assert.equal(html === updated, true, '请运行 UPDATE=1 更新指纹');
});
