import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const browser = await chromium.launch({channel:'chrome'});
try {
  for (const mobile of [true,false]) {
    const page = await browser.newPage({viewport:mobile ? {width:390,height:844} : {width:1280,height:720}});
    page.on('pageerror',console.error);
    await page.addInitScript(() => {
      window.cues = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.cues.push(args[1] ?? null);
        return start.apply(this,args);
      };
    });
    await page.route('**/court.js?*', async route => {
      const response = await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace('const missChance = .10 + Math.random() * .10;', 'const missChance = 1;')});
    });
    await page.goto('http://127.0.0.1:5173/?m='+Number(mobile));
    await page.locator('#guide').waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({path:'renders/guide-'+mobile+'.png'});
    assert(await page.locator('#lookHint').isHidden());
    await page.mouse.move(20,350);
    await page.mouse.down();
    await page.mouse.move(mobile ? 370 : 1100,130);
    await page.mouse.up();
    if (mobile) {
      const shot = page.locator('#shoot');
      await shot.click();
      assert(await page.locator('#guide').isVisible());
      const r = await shot.boundingBox();
      await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
      await page.mouse.down();
      await page.mouse.move(r.x+r.width/2,840);
      await page.mouse.up();
    } else await page.keyboard.press('f');
    await page.locator('output').filter({hasText:'累计投中 3 球解锁三分线'}).waitFor();
    const score = await page.evaluate(()=>JSON.parse(localStorage.getItem('court.score.v1')));
    assert.deepEqual([score.shots,score.hits,score.points,score.hits3],[1,1,2,0]);
    await page.reload();
    await page.locator('#loading').waitFor({state:'detached'});
    assert(await page.locator('#guide').isHidden());
    const miss = async () => {
      await page.keyboard.press('1');
      await page.evaluate(() => {
        window.cues = [];
        const down = new KeyboardEvent('keydown',{code:'KeyF'});
        const up = new KeyboardEvent('keyup',{code:'KeyF'});
        Object.defineProperty(up,'timeStamp',{value:down.timeStamp+100});
        dispatchEvent(down);
        dispatchEvent(up);
      });
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('court.score.v1')).misses === 1);
      return page.evaluate(()=>window.cues);
    };
    const tutorialCues = await miss();
    assert(tutorialCues.includes(null), 'Tutorial miss should play the full supplied voice');
    assert(!tutorialCues.includes(8), 'Normal miss voice must stay silent during onboarding');
    for (const hits of [2,3]) {
      await page.keyboard.press('2');
      await page.keyboard.down('s');
      await page.waitForTimeout(350);
      await page.keyboard.up('s');
      assert.equal(await page.locator('#shoot.outside-arc').count(),0);
      await page.keyboard.press('1');
      await page.evaluate(() => {
        const down = new KeyboardEvent('keydown',{code:'KeyF'});
        const up = new KeyboardEvent('keyup',{code:'KeyF'});
        Object.defineProperty(up,'timeStamp',{value:down.timeStamp+1012});
        dispatchEvent(down);
        dispatchEvent(up);
      });
      await page.waitForFunction(n=>JSON.parse(localStorage.getItem('court.score.v1')).hits===n,hits);
      assert.equal(await page.evaluate(()=>localStorage.getItem('court.arc.v1')),hits===3 ? '1' : null);
      await page.locator('#shoot:enabled').waitFor();
    }
    await page.keyboard.press('2');
    await page.locator('#shoot.outside-arc').waitFor();
    const normalCues = await miss();
    assert(normalCues.includes(8), 'Normal miss voice should resume after three made shots');
    assert(!normalCues.includes(null));
    await page.close();
    console.log('First shot passed',mobile);
  }
} finally { await browser.close(); }
