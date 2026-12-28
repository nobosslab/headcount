// CHECK_URL=http://127.0.0.1:8080/ node script/quick-check.mjs
// This exercises the practice launch only. All writes stay in the local EVM.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const url = process.env.CHECK_URL || 'http://127.0.0.1:8080/';
const folder = process.env.OUT || '.';
try {
  for (const width of [390, 1280]) {
    const pg = await browser.newPage({ viewport: { width, height: width < 500 ? 844 : 920 } });
    const errors = [], external = new Set();
    pg.on("pageerror", e => errors.push(e.message));
    pg.on("request", r => { if (!r.url().startsWith(url) && r.url().startsWith("http")) external.add(new URL(r.url()).hostname); });
    pg.on("console", m => { if (m.type() === "error") console.log("Console", m.text().slice(0, 170)) });
    await pg.goto(url + (width > 500 ? "#receipt-check" : ""));
    assert.equal(await pg.locator('#receipt-check').evaluate(e => e.open), true);
    await pg.waitForFunction(() => document.getElementById('ticket-links').childElementCount === 5);
    assert.match(await pg.textContent('#ticket-proof'), /Portal.*2,000 test dollars/);
    assert.match(await pg.textContent('#ticket-result'), /Saved receipts.*5 distinct marks.*150,592,059/);
    assert.match(await pg.textContent('#direct'), /directly.*IP/);
    assert.ok(await pg.locator('#read-node').evaluate(e => e.getBoundingClientRect().bottom + scrollY <= innerHeight));
    assert.ok(await pg.locator('#receipt-check').evaluate(e => e.getBoundingClientRect().bottom < document.getElementById('practice').getBoundingClientRect().top));
    await pg.waitForFunction(() => document.getElementById('ticket-result').textContent);
    console.log("Saved", width, await pg.textContent('#ticket-result'));
    assert.equal(await pg.locator('#ticket-links a').count(), 5);
    assert.deepEqual([...external], []);
    await pg.locator('#read-node').click();
    await pg.waitForFunction(() => !document.getElementById('read-node').disabled);
    const reply = await pg.textContent('#ticket-result');
    console.log("Live", width, reply);
    await pg.locator('#receipt-check').screenshot({ path: folder + '/checked-' + width + '.png' });
    assert.match(reply, /Checked live.*5 distinct marks/);
    assert.deepEqual([...external], ["bsc-testnet.bnbchain.org"]);
    assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await pg.route('https://bsc-testnet.bnbchain.org/**', r => r.fulfill({ json: [] }));
    await pg.locator('#read-node').click();
    await pg.waitForFunction(() => !document.getElementById('read-node').disabled);
    assert.match(await pg.textContent('#ticket-result'), /Could not read/);
    await pg.unroute('https://bsc-testnet.bnbchain.org/**');
    await pg.locator('#receipt-check summary').click();
    if (width > 500) {
      const start = Date.now();
      for (const label of ['Start the practice launch', 'Join the list', 'Freeze the list', 'Take a seat', 'Take a second seat', 'Let the creator try', 'Let them in', 'Play again']) {
        const b = pg.getByRole('button', { name: label, exact: true });
        await Promise.race([b.waitFor({ timeout: 75000 }), pg.getByRole('button', { name: 'Try again', exact: true }).waitFor({ timeout: 75000 }).then(async () => { throw Error(await pg.textContent('#say')); })]);
        console.log(label, Math.round((Date.now() - start) / 100) / 10 + 's');
        assert.match(await pg.textContent('.mode'), /Flap practice.*Simulated.*Free/);
        if (label === 'Take a seat') assert.match(await pg.textContent('#say'), /0\.6 simulated BNB/);
        if (label === 'Take a second seat') assert.match(await pg.textContent('#say'), /shared funding/);
        if (label === 'Play again') assert.match(await pg.locator('#say a').getAttribute('href'), /^film\.mp4#t=38/);
        assert.equal(await pg.locator('#slow').isVisible(), false);
        assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        if (['Let the creator try', 'Play again'].includes(label)) await pg.locator('.game').screenshot({ path: folder + '/' + (label.startsWith('Let') ? 'refused' : 'complete') + '.png' });
        if (label !== 'Play again') await b.click();
      }
      assert.equal(await pg.locator('#public .no').count(), 2);
      const marks = await pg.locator('#public li').filter({ hasText: /mark/ }).evaluateAll(rows => rows.map(row => row.querySelector('code:last-child').textContent));
      assert.equal(marks.length, 4);
      assert.notEqual(marks[0], marks[1]);
      assert.deepEqual(marks.slice(2), [marks[1], marks[0]]);
      assert.match(await pg.textContent('#say'), /Five tickets/);
      assert.ok(![...external].some(h => h.includes('snark-artifacts')));
      console.log("Finished", [...external]);
    }
    assert.deepEqual(errors, []);
    await pg.close();
  }
} finally { await browser.close(); }
