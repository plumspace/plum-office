'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { launch, entry } = require('./tests/browser.cjs');

// A simulated host. It has no files, network, client or tool server.
function host({ tools }) {
  if (window !== window.top) return;
  const events = new EventTarget();
  const emit = (data) => queueMicrotask(() => events.dispatchEvent(new MessageEvent('message', { data })));
  const perms = { design: { write: true } };
  window.sent = [];
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: events.addEventListener.bind(events),
    postMessage(message) {
      sent.push(message);
      const { op, id } = message;
      const models = ['gpt-6-luna'];
      const ready = {
        type: 'ready',
        providers: true,
        usageSources: true,
        models,
        available: true,
        parallel: 3,
      };
      if (tools) ready.tools = true;
      if (op === 'ping') emit(ready);
      if (op === 'enableProviders') emit({ ...ready, id, enabled: true });
      if (op === 'providers') emit({ type: op, id, codex: 'ready', claude: 'missing' });
      if (op === 'setTools') (perms[message.desk] ??= {})[message.name] = message.on;
      if (op === 'tools' || op === 'setTools')
        emit({
          type: 'tools',
          id,
          ready: true,
          perms,
          desks: ['design', 'office', 'other'],
          switches: ['web', 'browser', 'write', 'run'],
          tools: [
            { name: 'poster', teams: ['design'], about: '<img src=x onerror=window.bad=1>' },
            { name: 'ledger', teams: ['office'], about: 'Adds up a table' },
          ],
          recent: [{ team: 'design', tool: 'poster' }],
        });
    },
  };
}

async function open(browser, tools, size) {
  const page = await browser.newPage(size ? { viewport: size } : {});
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(host, { tools });
  await page.goto(entry);
  // First-run setup opens on its own. Close it once and show a connected status.
  await page.waitForFunction(() => document.getElementById('connections').open);
  await page.evaluate(() => {
    document.getElementById('connections').close();
    ui.live = Object.keys(Pipeline.models).slice(0, 1);
    statusLine();
  });
  return { page, errors };
}

for (const [language, off, on, title] of [
  ['ko', '텍스트 전용', '로컬 도구 사용', '디자인팀'],
  ['en', 'Text only', 'Local tools on', 'Design'],
])
  test(`Local tools stay hidden until the host reports a server (${language})`, async (t) => {
    const browser = await launch(language);
    t.after(() => browser.close());

    const plain = await open(browser, false);
    assert((await plain.page.locator('#status').innerText()).includes(off));
    assert.equal(await plain.page.locator('[data-do="localTools"]').count(), 0);
    assert.equal(await plain.page.evaluate(() => LocalTools.on), false);
    await plain.page.evaluate(() => LocalTools.open());
    assert.equal(await plain.page.locator('#local-tools').evaluate((d) => d.open), false);
    assert.equal(await plain.page.evaluate(() => sent.some((m) => m.op === 'tools')), false);
    assert(!(await plain.page.locator('#status').innerText()).includes(on));
    assert.deepEqual(plain.errors, []);

    const { page, errors } = await open(browser, true);
    assert((await page.locator('#status').innerText()).includes(on));
    await page.locator('[data-do="localTools"]').click();
    const panel = page.locator('#local-tools');
    await panel.locator('.lt-list li').first().waitFor();
    assert.equal(await panel.locator('[data-desk="design"]').innerText(), title);
    assert.deepEqual(await panel.locator('.lt-list b').allInnerTexts(), ['poster']);
    assert.equal(await page.evaluate(() => window.bad), undefined);
    assert.equal(await panel.locator('[data-switch="write"]').isChecked(), true);
    assert.equal(await panel.locator('[data-switch="run"]').isChecked(), false);

    await panel.locator('[data-switch="run"]').focus();
    await page.keyboard.press('Space');
    await page.waitForFunction(() => sent.some((m) => m.op === 'setTools'));
    const saved = await page.evaluate(() => sent.find((m) => m.op === 'setTools'));
    assert.deepEqual(
      [saved.desk, saved.name, saved.on, Object.keys(saved).length],
      ['design', 'run', true, 5]
    );
    await page.waitForFunction(() => document.activeElement?.dataset.switch === 'run');
    await panel.locator('[data-desk="office"]').click();
    assert.deepEqual(await panel.locator('.lt-list b').allInnerTexts(), ['ledger']);
    assert.equal(await panel.locator('[data-switch="run"]').isChecked(), false);
    await panel.locator('input[type="search"]').fill('poster');
    assert.deepEqual(await panel.locator('.lt-list b').allInnerTexts(), ['poster']);
    await panel.locator('[data-lt="close"]').click();
    assert.equal(await panel.evaluate((d) => d.open), false);
    assert.deepEqual(errors, []);
  });

test('The tools panel fits a narrow window', async (t) => {
  const browser = await launch('ko');
  t.after(() => browser.close());
  const { page } = await open(browser, true, { width: 390, height: 780 });
  await page.evaluate(() => LocalTools.open());
  await page.locator('#local-tools .lt-list li').first().waitFor();
  const size = await page
    .locator('#local-tools')
    .evaluate((d) => [d.scrollWidth - d.clientWidth, d.getBoundingClientRect().right <= innerWidth]);
  assert.deepEqual(size, [0, true]);
});
