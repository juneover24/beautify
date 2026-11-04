const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const source = fs.readFileSync(path.join(__dirname, '..', 'static', 'jump-mp.html'), 'utf8');
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
const APP_ID = 'wx547c3e01e5c36eae';
const PICKUP_PATH = 'pages/pickup/pickup';

function run(search) {
  const navigations = [];
  const elements = new Map([
    ['card', { className: 'box' }],
    ['msg', { textContent: '' }],
    ['btn', { style: {}, href: '', onclick: null }],
    ['tip', { textContent: '' }],
  ]);
  const context = {
    Blob: class { constructor(parts) { this.size = Buffer.byteLength(parts.join(''), 'utf8'); } },
    URLSearchParams,
    location: {
      search,
      pathname: '/jump-mp.html',
      set href(value) { navigations.push(value); },
      get href() { return navigations[navigations.length - 1] || ''; },
    },
    history: { replaceState() {} },
    document: { getElementById(id) { return elements.get(id); } },
  };
  vm.runInNewContext(script, context, { timeout: 1000 });
  return { elements, navigations };
}

function expected(token) {
  return `weixin://dl/business/?appid=${APP_ID}&path=${PICKUP_PATH}&query=${encodeURIComponent(`e=${token}`)}`;
}

function expectedPickup() {
  return `weixin://dl/business/?appid=${APP_ID}&path=${PICKUP_PATH}`;
}

const accepted = [
  'DLE1.dle1-k1.lz8abc.eyJ2IjoxLCJ4IjoiYWJjIn0',
  'DLE1.sender_key.1k9z.ABC_def-123',
  `DLE1.${'k'.repeat(32)}.${'z'.repeat(10)}.ABC_def-123`,
];
for (const token of accepted) {
  const result = run(`?e=${token}`);
  assert.deepStrictEqual(result.navigations, [expected(token)]);
  assert.strictEqual(result.elements.get('btn').href, expected(token));
}

const rejected = [
  '',
  '?',
  '?go=member',
  '?_path=pages/pickup/pickup',
  '?e=',
  '?e=DLE2.token',
  '?e=DLE1.',
  '?e=DLE1.dle1-k1.lz8abc.',
  `?e=DLE1.${'k'.repeat(33)}.lz8abc.eyJ2IjoxfQ`,
  `?e=DLE1.dle1-k1.${'a'.repeat(11)}.eyJ2IjoxfQ`,
  '?e=DLE1.dle1-k1.lz8abc.bad%20token',
  '?e=DLE1.token&extra=1',
  '?e=DLE1.a&e=DLE1.b',
  '?%65=DLE1.token',
  '?E=DLE1.token',
];
for (const search of rejected) {
  const result = run(search);
  assert.deepStrictEqual(result.navigations, [expectedPickup()], search);
  assert.strictEqual(result.elements.get('btn').href, expectedPickup(), search);
  assert.ok(!result.navigations[0].includes('query='), search);
  assert.ok(!result.navigations[0].includes('DLE1'), search);
}

const acceptedWithWechatParams = run(`?from=singlemessage&e=${accepted[0]}&isappinstalled=0&nsukey=tracking`);
assert.deepStrictEqual(acceptedWithWechatParams.navigations, [expected(accepted[0])]);
assert.strictEqual(acceptedWithWechatParams.elements.get('btn').href, expected(accepted[0]));

// 短卡密直传通道：?card=SC_xxx 原样转成取件页的 code 参数，不经过 DLE1。
function expectedCard(card) {
  return `weixin://dl/business/?appid=${APP_ID}&path=${PICKUP_PATH}&query=${encodeURIComponent(`code=${card}`)}`;
}
for (const card of ['SC_ibubXA94IXdrh6ap', 'SC_Abc12345', 'SC_a']) {
  const result = run(`?card=${card}`);
  assert.deepStrictEqual(result.navigations, [expectedCard(card)]);
  assert.strictEqual(result.elements.get('btn').href, expectedCard(card));
}
const acceptedCardWithWechatParams = run(`?from=singlemessage&card=SC_Abc12345&isappinstalled=0&nsukey=tracking`);
assert.deepStrictEqual(acceptedCardWithWechatParams.navigations, [expectedCard('SC_Abc12345')]);
assert.strictEqual(acceptedCardWithWechatParams.elements.get('btn').href, expectedCard('SC_Abc12345'));

for (const search of [
  '?card=',
  '?card=SC_',
  `?card=SC_${'a'.repeat(17)}`,
  '?card=gc_abc',
  '?card=SC_ab-c',
  '?card=SC_abc&unknown=1',
  '?%63ard=SC_abc',
  '?CARD=SC_abc',
  '?card=SC_abc&card=SC_def',
  `?card=SC_abc&e=${accepted[0]}`,
  `?e=${accepted[0]}&card=SC_abc`,
]) {
  const result = run(search);
  assert.deepStrictEqual(result.navigations, [expectedPickup()], search);
  assert.strictEqual(result.elements.get('btn').href, expectedPickup(), search);
  assert.ok(!result.navigations[0].includes('query='), search);
  assert.ok(!result.navigations[0].includes('SC_'), search);
}

for (const search of [
  `?e=${accepted[0]}&unknown=1`,
  `?e=${accepted[0]}&from=singlemessage&unknown=1`,
  `?e=${accepted[0]}&`,
]) {
  const result = run(search);
  assert.deepStrictEqual(result.navigations, [expectedPickup()], search);
  assert.ok(!result.navigations[0].includes('query='), search);
  assert.ok(!result.navigations[0].includes('DLE1'), search);
}

const exact800 = run(`?e=DLE1.k.0.${'a'.repeat(789)}`);
assert.strictEqual(exact800.navigations.length, 1);
assert.ok(exact800.navigations[0].includes('query='));
assert.ok(exact800.navigations[0].includes('DLE1.k.0.'));

const oversized = run(`?e=DLE1.k.0.${'a'.repeat(790)}`);
assert.deepStrictEqual(oversized.navigations, [expectedPickup()]);
assert.strictEqual(oversized.elements.get('btn').href, expectedPickup());
assert.ok(!oversized.navigations[0].includes('query='));
assert.ok(!oversized.navigations[0].includes('DLE1'));

assert.ok(!source.includes('crypto'));
assert.ok(!source.includes('privateKey'));
assert.ok(!source.includes('analytics'));
assert.match(source, /meta name="referrer" content="no-referrer"/);
assert.match(source, /new Blob\(\[q\]\)\.size>800/);

console.log('jump-mp DLE1 contract: ok');
