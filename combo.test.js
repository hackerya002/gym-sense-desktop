import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({channel:'chrome'});
const url = process.env.COURT_URL || 'http://127.0.0.1:5173/';
try {
  const game = await browser.newPage({viewport:{width:960,height:600}, reducedMotion:'reduce'});
  const errors = [];
  game.on('pageerror', error => errors.push(error.message));
  await game.addInitScript(() => localStorage.setItem('court.arc.v1','1'));
  await game.route('**/court.js?*', async route => {
    const response = await route.fetch();
    await route.fulfill({response, body:(await response.text()).replace('function view(pos, target)',
      'window.testView = view; window.testCombo = combo; function view(pos, target)').replace('function playSound(name, volume, delay = 0) {', 'function playSound(name, volume, delay = 0) { (window.soundCues ||= []).push(name);')});
  });
  await game.goto(url);
  await game.waitForFunction(() => performance.getEntriesByName('court-ready').length);
  const fire = ms => game.evaluate(ms => {
    window.testView([0,1.74,6.7],[0,2.03,0]);
    const down = new KeyboardEvent('keydown',{code:'KeyF'});
    const up = new KeyboardEvent('keyup',{code:'KeyF'});
    Object.defineProperty(up,'timeStamp',{value:down.timeStamp+ms});
    window.dispatchEvent(down);
    window.dispatchEvent(up);
  },ms);
  for (const hits of [1,2]) {
    await fire(1050);
    await game.waitForFunction(hits => JSON.parse(localStorage.getItem('court.score.v1'))?.hits === hits,hits);
    await game.locator('.callout-value').last().waitFor();
    assert.equal(await game.locator('.callout-value').last().textContent(),'+3');
    const label = await game.locator('.fx-callout').last().boundingBox();
    assert.ok(label.x + label.width/2 > 480 && label.y + label.height < 300);
    await game.getByRole('button',{name:/投篮/}).waitFor();
  }
  assert.equal(await game.locator('.combo-punch').textContent(),'2');
  assert.equal(await game.locator('#best-combo b').textContent(),'2');
  assert.equal(await game.evaluate(()=>JSON.parse(localStorage.getItem('court.score.v1')).bestCombo),2);
  await game.click('#share');
  await game.locator('#savePoster:enabled').waitFor();
  assert.match(await game.locator('#poster').getAttribute('aria-label'),/最高连击 2/);
  assert.match(await game.locator('#manual').inputValue(),/最高连击 2/);
  assert.match(await game.locator('#poster').getAttribute('aria-label'),/最远得分 6\.7 米/);
  assert.match(await game.locator('#manual').inputValue(),/最远得分 6\.7 米/);
  await game.evaluate(() => document.querySelector('dialog').close());
  assert.ok(await game.evaluate(async () => {
    const fonts = await document.fonts.load('96px Modeng','+0123456789');
    return fonts.length && [...document.querySelectorAll('.combo-num,.combo-milestones,.callout-value,#best-combo b')]
      .every(node => getComputedStyle(node).fontFamily.startsWith('Modeng'));
  }));
  for (const [index, milestone] of [3,6,10,15].entries()) {
    await game.evaluate(n => {
      window.testCombo.reset();
      for (let i=1;i<n;i++) window.testCombo.result(2,null);
      window.soundCues = [];
    },milestone);
    await fire(1050);
    await game.waitForFunction(hits => JSON.parse(localStorage.getItem('court.score.v1')).hits === hits,index+3);
    const cues = await game.evaluate(()=>window.soundCues);
    assert(cues.includes(milestone === 3 ? 'good' : 'comboPraise'));
    assert(!cues.includes('two') && !cues.includes('three'));
    await game.getByRole('button',{name:/投篮/}).waitFor();
  }
  game.once('dialog', dialog => dialog.accept());
  await game.click('#clear');
  assert.equal(await game.locator('#best-combo b').textContent(),'0');
  assert.equal(await game.locator('.combo-punch, .fx-callout').count(),0);
  assert.deepEqual(errors,[]);
  await game.close();

  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/combo-fixture', route => route.fulfill({contentType:'text/html', body:
    '<!doctype html><html class="mobile"><link rel="stylesheet" href="/combo.css"><style>body{margin:0;--edge:16px;--ui-font:system-ui}</style><canvas></canvas>'}));
  await page.goto(new URL('combo-fixture',url).href);
  await page.clock.install();
  await page.evaluate(async () => {
    const {setupCombo} = await import('/combo.js');
    window.breakCues = 0;
    const fx = setupCombo(document.querySelector('canvas'),matchMedia('(prefers-reduced-motion: reduce)'), () => window.breakCues++);
    window.testCombo = fx;
    fx.result(2,null);
  });
  await page.clock.fastForward(7500);
  await page.evaluate(() => window.testCombo.result(2,null));
  assert.equal(await page.locator('.combo-punch').textContent(),'2');
  const {names, durations} = await page.evaluate(() => {
    const fx = window.testCombo;
    fx.reset();
    const names = [], durations = [];
    for (let i=1; i<=15; i++) {
      fx.result(i%2 ? 2 : 3,{x:195,y:270},{x:230,y:210});
      fx.draw(.016);
      if (i >= 2) durations.push(getComputedStyle(document.querySelector('.combo-drain')).animationDuration);
      if ([3,6,10,15].includes(i)) names.push(document.querySelector('.banner-text strong').textContent);
    }
    return {names,durations};
  });
  assert.deepEqual(names,['NICE','HOT HAND','ON FIRE','UNSTOPPABLE']);
  assert.deepEqual(durations,['7.75s','7.5s','7.25s','7s','6.75s','6.5s','6.25s','6s','5.75s','5.5s','5.25s','5s','5s','5s']);
  assert.equal(await page.locator('.fire-vignette').getAttribute('hidden'),null);
  assert.ok(await page.locator('.sticker-slap img').last().evaluate(img => img.decode().then(() => img.naturalWidth)));
  const centered = node =>
    Math.abs(node.offsetLeft + node.offsetWidth/2 - 230) < 1 &&
    Math.abs(node.offsetTop + node.offsetHeight/2 - 210) < 1;
  assert.ok(await page.locator('.fx-callout').last().evaluate(centered));
  assert.equal(await page.evaluate(() => window.breakCues),0);
  await page.clock.fastForward(5000);
  assert.equal(await page.evaluate(() => window.breakCues),1);
  assert.match(await page.locator('.combo-status').textContent(),/15 连击中断/);
  await page.evaluate(() => {
    window.testCombo.result(2,null);
    window.testCombo.result(3,null);
    window.testCombo.result(0,{x:195,y:270},{x:230,y:210});
  });
  assert.equal(await page.locator('.miss-callout').textContent(),'打铁');
  assert.ok(await page.locator('.combo-miss').evaluate(centered));
  assert.match(await page.locator('.combo-status').textContent(),/2 连击中断/);
  await page.clock.fastForward(8000);
  assert.equal(await page.evaluate(() => window.breakCues),2);
  console.log('Combo passed real scoring, clear, all tiers, timeout and miss');
} finally {
  await browser.close();
}
