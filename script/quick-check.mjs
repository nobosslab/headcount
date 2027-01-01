// CHECK_URL=http://127.0.0.1:8080/ node script/quick-check.mjs      VIEW=phone or VIEW=desktop for one size
// This exercises the front page only: every button of the practice launch and both receipt readers. All writes stay in the local EVM.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const url = process.env.CHECK_URL || 'http://127.0.0.1:8080/';
const folder = process.env.OUT || '.';
const views = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const NODES = ['bsc-testnet-rpc.publicnode.com', 'bsc-testnet.bnbchain.org', 'bsc-testnet.drpc.org'];
const seconds = (start) => Math.round((Date.now() - start) / 100) / 10;
const quote = 'Can you prove you’re on the allowlist without revealing your address?';

for (const [name, viewport] of Object.entries(views)) if (!process.env.VIEW || process.env.VIEW === name) {
  const errors = [], external = new Set(), wide = viewport.width > 900;
  let missed = 0;
  const open = async (options = {}, hash = '') => {
    const context = await browser.newContext({ viewport, ...(wide ? {} : { hasTouch: true, isMobile: true }), ...options });
    const pg = await context.newPage();
    pg.on('pageerror', e => errors.push(e.message));
    // Some name servers do not know the first node. The page then asks the next one, and the browser logs the miss.
    pg.on('console', m => { if (m.type() !== 'error') return; if (m.location().url.startsWith(`https://${NODES[0]}`) && /ERR_NAME_NOT_RESOLVED/.test(m.text())) missed++; else errors.push(m.text().slice(0, 170)); });
    pg.on('request', r => { if (!r.url().startsWith(url) && r.url().startsWith('http')) external.add(new URL(r.url()).hostname); });
    await pg.goto(url + hash, { waitUntil: 'networkidle' });
    return pg;
  };
  const button = (pg, label) => pg.getByRole('button', { name: label, exact: true });
  const fits = async (pg) => assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'sideways scrolling');
  const reach = async (pg, label, time = 90000) => {
    const b = button(pg, label);
    await Promise.race([b.waitFor({ timeout: time }), button(pg, 'Try again').waitFor({ timeout: time + 1000 }).then(async () => { throw Error(await pg.textContent('#say')); })]);
    return b;
  };
  const visible = (pg, selector) => pg.locator(selector).evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width > 0; });

  // The first screen, before anything is pressed. Nothing is asked of a node yet.
  let pg = await open();
  assert.match(await pg.textContent('h1'), /fifth ticket launched our token on Flap/);
  assert.match(await pg.textContent('.name'), /testnet only/);
  assert.match(await pg.textContent('.lead'), /Token creators.*one ticket per card/);
  assert.match(await pg.textContent('#receipt-check'), /We bought all five tickets/);
  assert.match(await pg.textContent('#say'), /One person can use all five wallets/);
  assert.ok((await pg.textContent('.asked a')).includes(quote));
  assert.equal(await pg.getAttribute('.asked a', 'href'), 'https://x.com/OpenFour_dev/status/2134277912346186153');
  for (const s of ['h1', '.limit', '.lead', '#read-node', '#direct', '#ticket-result', '.mode']) assert.ok(await visible(pg, s), s + ' is not on the first screen');
  assert.deepEqual(await pg.locator('.seat span').allTextContents(), [1, 2, 3, 4, 5].map(n => 'wallet ' + n));
  for (const s of wide ? ['.honest', '.doors', '#start', '#slowly', '#practice'] : ['#start', '#slowly']) assert.ok(await visible(pg, s), s + ' is not on the first screen');
  console.log('First screen', name, JSON.stringify(await pg.evaluate(() => Object.fromEntries(['h1', '#read-node', '.lead', '#practice', '#start', '.honest'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [s, [Math.round(r.top), Math.round(r.bottom)]]; })))));
  await pg.screenshot({ path: `${folder}/first-${viewport.width}.png` });
  await pg.screenshot({ path: `${folder}/whole-${viewport.width}.png`, fullPage: true });
  assert.equal(await pg.locator('#judges tr').count(), 5);
  assert.deepEqual(await pg.locator('#judges th span').allTextContents(), ['30%', '25%', '20%', '15%', '10%']);
  for (const row of await pg.locator('#judges tr').all()) assert.equal(await row.locator('a').count(), 1);
  assert.ok(await pg.evaluate(() => document.getElementById('read-node').getBoundingClientRect().bottom < document.getElementById('practice').getBoundingClientRect().top));
  assert.ok(await pg.evaluate(() => document.getElementById('refunds').getBoundingClientRect().top < document.getElementById('judges').getBoundingClientRect().top));
  await fits(pg);
  assert.deepEqual([...external], []);
  for (const width of wide ? [1920, 1024, 981, 980] : [320, 360, 640, 768]) {
    await pg.setViewportSize({ width, height: viewport.height });
    await fits(pg);
    assert.ok(await visible(pg, '#read-node'));
    assert.ok(await visible(pg, '#direct'));
    if (width === 1024 || width === 320 || width === 768) await pg.screenshot({ path: `${folder}/first-${width}.png` });
  }
  await pg.setViewportSize(viewport);

  // One press, by keyboard, up to the refused second purchase.
  for (let i = 0; i < 12 && await pg.evaluate(() => document.activeElement?.id) !== 'start'; i++) await pg.keyboard.press('Tab');
  assert.equal(await pg.evaluate(() => document.activeElement?.id), 'start');
  let start = Date.now();
  await pg.keyboard.press('Enter');
  for (let n = 1; n <= 5; n++) {
    await pg.getByRole('button', { name: `Step ${n} of 5…` }).waitFor({ timeout: 60000 });
    console.log(name, 'step', n, seconds(start) + 's');
    if (n === 4) { await pg.waitForTimeout(600); await pg.screenshot({ path: `${folder}/step4-${viewport.width}.png` }); }
  }
  await reach(pg, 'Fill the other seats');
  const refused = seconds(start);
  console.log(name, 'REFUSED after one press', refused + 's');
  assert.ok(refused < 60);
  assert.match(await pg.textContent('#say'), /Your second purchase was refused.*new.*same mark.*did not say which card/);
  assert.deepEqual(await pg.locator('.seat span').allTextContents(), ['creator', 'you', 'refused', 'empty', 'empty']);
  await pg.waitForTimeout(900);
  for (const s of ['#say', '#buttons']) assert.ok(await visible(pg, s), s + ' is off the screen after the refusal');
  await pg.screenshot({ path: `${folder}/refused-${viewport.width}.png` });
  await fits(pg);
  await button(pg, 'Fill the other seats').click();
  await reach(pg, 'Play again');
  assert.match(await pg.textContent('#say'), /Five tickets, five equal shares/);
  assert.equal(await pg.locator('#public .no').count(), 1);
  await pg.locator('#practice').screenshot({ path: `${folder}/complete-${viewport.width}.png` });
  await fits(pg);
  await button(pg, 'Play again').click();
  await button(pg, 'Try buying twice').waitFor();
  await pg.context().close();

  // The other way after the refusal: the creator is refused too. With reduced motion, nothing moves.
  pg = await open({ reducedMotion: 'reduce' });
  await button(pg, 'Try buying twice').click();
  await (await reach(pg, 'Let the creator try twice')).click();

  await reach(pg, 'Let them in');
  assert.equal(await pg.locator('.seat.in svg').first().evaluate(e => getComputedStyle(e).animationName), 'none');
  assert.equal(await pg.locator('.turned').count(), 2);
  let marks = await pg.locator('#public li').filter({ hasText: /mark/ }).evaluateAll(rows => rows.map(row => row.querySelector('code:last-child').textContent));
  assert.equal(marks.length, 4);
  assert.notEqual(marks[0], marks[1]);
  assert.deepEqual(marks.slice(2), [marks[1], marks[0]]);
  await pg.locator('#practice').screenshot({ path: `${folder}/creator-refused-${viewport.width}.png` });
  await button(pg, 'Let them in').click();
  await reach(pg, 'Play again');
  await pg.context().close();

  // The same launch step by step, as before.
  for (const labels of [['Take a second seat', 'Let the creator try', 'Let them in', 'Play again'], ['Skip both retry examples', 'Let them in', 'Play again']]) {
    pg = await open();
    start = Date.now();
    for (const label of ['Step by step', 'Join the list', 'Freeze the list', 'Take a seat', ...labels]) {
      const b = await reach(pg, label);
      assert.match(await pg.textContent('.mode'), /Free Flap practice.*Simulated/);
      if (label === 'Take a seat') assert.match(await pg.textContent('#say'), /0\.6 simulated BNB/);
      if (label === 'Take a second seat') { assert.match(await pg.textContent('#say'), /shared funding/); await pg.locator('#practice').screenshot({ path: `${folder}/slow-${viewport.width}.png` }); }
      if (label === 'Play again') assert.match(await pg.locator('#say a').first().getAttribute('href'), /^film\.mp4#t=50/);
      assert.equal(await pg.locator('#slow').isVisible(), false);
      await fits(pg);
      if (label !== 'Play again') await b.click();
    }
    console.log(name, 'step by step', labels[0], seconds(start) + 's');
    await pg.context().close();
  }
  assert.ok(![...external].some(h => !NODES.includes(h)), [...external].join());

  // The saved receipts, then the live readers.
  external.clear();
  pg = await open({}, '#receipt-check');
  assert.equal(await pg.locator('#receipt-check').evaluate(e => e.open), true);
  await pg.waitForFunction(() => document.getElementById('ticket-links').childElementCount === 5);
  await pg.waitForFunction(() => Math.abs(document.getElementById('receipt-check').getBoundingClientRect().top) < 40);
  await pg.locator('#payouts summary').click();
  assert.ok(await pg.locator('#ticket-proof').isVisible());
  assert.equal(await pg.locator('#ticket-paid a').count(), 2);
  assert.match(await pg.textContent('#ticket-proof'), /Portal.*2,000 test dollars/);
  assert.match(await pg.textContent('#ticket-result'), /Saved receipts.*5 distinct marks.*150,592,059/);
  assert.match(await pg.textContent('#direct'), /bsc-testnet.bnbchain.org sees your IP and five transaction IDs/);
  assert.equal(await pg.locator('#ticket-links a').count(), 5);
  assert.deepEqual([...external], []);
  await pg.locator('#read-node').click();
  await pg.waitForFunction(() => !document.getElementById('read-node').disabled);
  const reply = await pg.textContent('#ticket-result');
  console.log(name, 'live', reply);
  assert.match(reply, /Checked live.*5 distinct marks/);
  assert.deepEqual([...external], ['bsc-testnet.bnbchain.org']);
  await pg.locator('#receipt-check').screenshot({ path: `${folder}/checked-${viewport.width}.png` });
  await pg.evaluate(() => { location.hash = '#refunds'; });
  await pg.waitForFunction(() => document.getElementById('refunds').open);
  await pg.locator('#refund-go').click();
  await pg.waitForFunction(() => !document.getElementById('refund-go').disabled && document.getElementById('refund-result').dataset.state === 'match', null, { timeout: 40000 });
  console.log(name, 'refunds', await pg.textContent('#refund-result'));
  await pg.locator('#four-example summary').click();
  assert.ok(await pg.locator('#four-example table').isVisible());
  for (const id of ['practice', 'receipt-check', 'refunds', 'refund-result', 'four-example', 'real', 'pilot', 'flap-seats', 'judges', 'why', 'records']) assert.equal(await pg.locator('#' + id).count(), 1, id);
  await fits(pg);
  assert.deepEqual(errors, []);
  console.log(name, 'no console error,', missed, 'unknown names of the first node');

  // Without any node the page says so and offers a new try. These console errors are expected.
  await pg.route('https://bsc-testnet.bnbchain.org/**', r => r.fulfill({ json: [] }));
  await pg.locator('#read-node').click();
  await pg.waitForFunction(() => !document.getElementById('read-node').disabled);
  assert.match(await pg.textContent('#ticket-result'), /Could not read/);
  await pg.unroute('https://bsc-testnet.bnbchain.org/**');
  for (const n of NODES) await pg.route(`https://${n}/**`, r => r.abort('namenotresolved'));
  await button(pg, 'Try buying twice').click();
  await button(pg, 'Try again').waitFor({ timeout: 60000 });
  assert.match(await pg.textContent('#say'), /Practice stopped. No transaction was sent/);
  await button(pg, 'Try again').click();
  await button(pg, 'Try buying twice').waitFor();
  errors.length = 0;
  await pg.context().close();

  // One node gone: the next one answers. And how long it takes on a machine four times slower.
  pg = await open();
  await pg.route('https://bsc-testnet-rpc.publicnode.com/**', r => r.abort('namenotresolved'));
  await (await pg.context().newCDPSession(pg)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  start = Date.now();
  await button(pg, 'Try buying twice').click();
  await reach(pg, 'Fill the other seats', 150000);
  console.log(name, 'REFUSED with one node blocked and a processor four times slower', seconds(start) + 's');
  await pg.context().close();
  console.log('Finished', name);
}
await browser.close();
