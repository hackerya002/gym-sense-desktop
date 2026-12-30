import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser = await chromium.launch({channel:'chrome'});
try {
  const url = process.env.COURT_URL || 'http://127.0.0.1:5173/';
  assert(['127.0.0.1','localhost'].includes(new URL(url).hostname));
  const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference'});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if (m.type()==='error') errors.push(m.text());});
  const skin = page.locator('#skin');
  const changing = page.locator('body.changing-court');
  await page.route('**/court.js*',async route=>{
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({response,body:source.replace('function view(pos, target)',
      'window.testView = view; window.parts = {ball,net}; window.getRoof = () => roof; window.getBall = () => scene.children.find(o=>o.position===ball.position); function view(pos, target)')});
  });
  const ready = async () => {
    await page.waitForFunction(()=>performance.getEntriesByName('court-ready').length);
    await page.locator('#loading').waitFor({state:'detached'});
  };
  const shoot = async (z,ms) => {
    await page.evaluate(([z,ms])=>{
      window.testView([0,1.74,z],[0,2.03,0]);
      const down = new KeyboardEvent('keydown',{code:'KeyF'});
      const up = new KeyboardEvent('keyup',{code:'KeyF'});
      Object.defineProperty(up,'timeStamp',{value:down.timeStamp+ms});
      window.dispatchEvent(down);
      window.dispatchEvent(up);
    },[z,ms]);
    await page.locator('#shoot').waitFor();
  };
  await page.goto(url+'?bank');
  await ready();
  assert(await skin.isHidden());
  await page.evaluate(()=>localStorage.setItem('court.score.v1',JSON.stringify({shots:9,hits:9,points:27})));
  await page.goto(url);
  await ready();
  await skin.click();
  assert.match(await page.locator('output').innerText(),/10 个三分球/);
  assert.equal(await changing.count(),0);
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('rooftop'))),false);
  await shoot(6.7,1050);
  assert.equal(await page.evaluate(()=>localStorage.getItem('court.rooftop.v1')),'campus');
  assert.match(await page.locator('#score').innerText(),/10 投 10 中/);
  await page.locator('#roof-unlock').waitFor({state:'visible'});
  assert.match(await page.locator('#roof-unlock').innerText(),/10 个三分达成/);
  await page.click('#roof-enter');
  await changing.waitFor();
  assert(await skin.isDisabled() && await page.locator('#shoot').isHidden());
  assert.equal(await page.evaluate(()=>window.getBall().visible),false);
  await page.keyboard.press('f');
  await page.getByText('回到校园').waitFor();
  assert(await skin.isEnabled() && await page.locator('#shoot').isVisible());
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('court.score.v1')).shots),10);
  await page.reload();
  await ready();
  assert.match(await page.title(),/2077/);
  assert(await page.locator('#roof-unlock').isHidden());
  assert.equal(await changing.count(),0);
  assert(await page.evaluate(()=>{
    const sky = window.getRoof().root.children.find(o=>o.material?.uniforms?.probe);
    const maps = sky.material.uniforms;
    return ['globe','statue'].every(key=>Math.min(maps[key].value.image.width,maps[key].value.image.height)>=2048) &&
      ['city','atmosphere'].every(key=>maps[key].value.image.width>=1024) &&
      ['islands','harbor'].every(key=>maps[key].value.image.width>=2048);
  }), 'Daylight bay, rear harbor, 2K statue and globe textures should be loaded');
  assert(await page.evaluate(()=>{
    const grid = window.getRoof().root.children.find(o=>o.isLightProbeGrid);
    const {data,width,height,depth} = grid.texture.image;
    const {x,y,z} = grid.resolution;
    return grid.intensity>0 && width===x && height===y && depth===7*(z+2) &&
      data instanceof Uint16Array && data.length===width*height*depth*4 &&
      data.some(v=>v!==0) && data.every(v=>(v&0x7c00)!==0x7c00) &&
      [[0,.35,-3],[0,1.5,-2.4],[0,3.425,-.4]].every(([x,y,z])=>grid.boundingBox.containsPoint({x,y,z}));
  }), 'Baked light probes should cover the base, post and backboard');
  assert(await page.evaluate(()=>{
    const roof = window.getRoof();
    const screen = roof.root.getObjectByName('Shot clock').material.map.image;
    roof.tickClock(0,false);
    const start = screen.toDataURL();
    roof.tickClock(1.01,true);
    if (screen.toDataURL()===start) return false;
    roof.tickClock(23,true);
    if (screen.toDataURL()!==start) return false;
    roof.tickClock(4,true);
    roof.tickClock(0,false);
    return screen.toDataURL()===start;
  }), '24-second display should count down, loop, and reset on release');
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('ground.webp'))),false);
  assert(await page.evaluate(()=>window.getBall().material.map.isCanvasTexture), 'Rooftop leather carries a printed crest');
  page.once('dialog',d=>d.accept('夜航'));
  await page.locator('#rename').click();
  assert.equal(await page.evaluate(()=>window.getBall().name),'夜航');
  const celebrating = () => window.getRoof().root.getObjectByName('Three-point fireworks').visible;
  assert.equal(await page.evaluate(celebrating),false);
  await shoot(6.7,1050);
  assert.equal(await page.evaluate(celebrating),true);
  await page.waitForFunction(()=>!window.getRoof().root.getObjectByName('Three-point fireworks').visible);
  await shoot(5.7,1120); // Backboard only.
  assert.equal(await page.evaluate(celebrating),false);
  await shoot(5.7,1012); // Bank shot.
  assert.equal(await page.evaluate(celebrating),false);
  const score = await page.evaluate(()=>JSON.parse(localStorage.getItem('court.score.v1')));
  assert.deepEqual([score.points,score.shots2,score.hits2,score.hits3],[35,2,1,11]);
  await page.emulateMedia({reducedMotion:'reduce'});
  await shoot(6.7,1050);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('court.score.v1')).points),38);
  assert.equal(await page.evaluate(celebrating),false);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{
    window.ballDecodes = 0;
    const decode = Image.prototype.decode;
    Image.prototype.decode = function() {
      if (this.src.includes('rooftop-ball.webp')) window.ballDecodes++;
      return decode.call(this);
    };
  });
  await page.locator('#share').click();
  await page.locator('#savePoster:enabled').waitFor();
  assert.match(await page.locator('#poster').getAttribute('aria-label'),/云端天台/);
  await page.keyboard.press('Escape');
  await page.locator('#share').click();
  await page.locator('#savePoster:enabled').waitFor();
  assert.equal(await page.evaluate(()=>window.ballDecodes),1);
  await page.keyboard.press('Escape');
  for (const method of ['setSupports','setRooftop','setWhite']) {
    await page.evaluate(method=>{
      const part = method === 'setWhite' ? window.parts.net : window.parts.ball;
      const original = part[method];
      part[method] = (...args)=>{
        part[method] = original;
        original(...args);
        throw Error('Injected failure in '+method);
      };
    },method);
    await skin.click();
    assert.match(await page.locator('output').innerText(),/切回校园失败/);
    assert.equal(await changing.count(),0);
    assert(await skin.isEnabled());
    assert(await page.evaluate(()=>document.body.classList.contains('rooftop') &&
      window.getRoof().root.visible && localStorage.getItem('court.rooftop.v1') === 'roof'));
  }
  await skin.click();
  assert.match(await page.title(),/2006/);
  await changing.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await changing.count(),0);
  assert(await page.locator('#shoot').isVisible());
  assert.equal(await page.evaluate(()=>window.getBall().name),'夜航');
  page.once('dialog',d=>d.accept(''));
  await page.locator('#rename').click();
  assert(await page.evaluate(()=>window.getBall().material.map.isDataTexture), 'Campus leather restored');
  page.once('dialog',d=>d.accept());
  await page.locator('#clear').click();
  await page.reload();
  await ready();
  assert.equal(await skin.getAttribute('data-locked'),null);
  assert.equal(await page.evaluate(()=>localStorage.getItem('court.score.v1')),null);
  await page.emulateMedia({reducedMotion:'reduce'});
  await skin.click();
  await page.locator('body.rooftop').waitFor();
  assert.equal(await changing.count(),0);
  assert(await skin.isEnabled());
  await page.evaluate(()=>{
    localStorage.removeItem('court.rooftop.v1');
    localStorage.setItem('court.score.v1','invalid');
  });
  await page.reload();
  await ready();
  assert(await page.locator('#shoot').isEnabled());
  assert(await skin.evaluate(el=>el.hasAttribute('data-locked')));
  await page.close();
  const failed = await browser.newPage();
  await failed.route('**/rooftop.webp*',route=>route.abort());
  await failed.goto(url+'?roof=1');
  await failed.locator('#loading').waitFor({state:'detached'});
  assert.match(await failed.title(),/2006/);
  assert(await failed.locator('#shoot').isEnabled());
  await failed.unroute('**/rooftop.webp*');
  await failed.locator('#skin').click();
  await failed.getByText('回到校园').waitFor();
  await failed.close();

  const phone = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
  phone.on('pageerror',e=>errors.push(e.message));
  await phone.goto(url+'?roof=1');
  await phone.locator('#loading').waitFor({state:'detached'});
  assert.match(await phone.title(),/2077/);
  assert.match(await phone.locator('#shoot svg').evaluate(el=>getComputedStyle(el).backgroundImage),/rooftop-ball/);
  const button = await phone.locator('#shoot').boundingBox();
  const x = button.x+button.width/2, y = button.y+button.height/2;
  const touch = await phone.context().newCDPSession(phone);
  for (const [type,dy] of [['touchStart',0],['touchMove',68],['touchEnd',null]]) {
    await touch.send('Input.dispatchTouchEvent',{type,touchPoints:dy===null?[]:[{x,y:y+dy}]});
  }
  await phone.getByText('好球！').waitFor();
  assert.equal(await phone.evaluate(()=>localStorage.getItem('court.score.v1')),null);
  assert.equal(await phone.evaluate(()=>localStorage.getItem('court.rooftop.v1')),null);
  await phone.locator('#shoot:enabled').waitFor();
  await phone.getByText('好球！').waitFor({state:'hidden'});
  phone.once('dialog',d=>d.accept('天台练习'));
  await phone.locator('#menu').tap();
  await phone.locator('#venue').tap();
  assert.equal(await phone.evaluate(()=>localStorage.getItem('court.venue')),null);
  assert.equal(await phone.evaluate(()=>localStorage.getItem('court.preview.venue')),'天台练习');
  await phone.setViewportSize({width:844,height:390});
  await phone.locator('#menu').tap();
  await phone.locator('#skin').tap();
  assert.match(await phone.title(),/2006/);
  await phone.setViewportSize({width:844,height:355});
  await phone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  assert.equal(await phone.locator('body.changing-court').count(),1);
  assert(await phone.locator('#shoot').isHidden());
  await phone.touchscreen.tap(405,195);
  assert(await phone.locator('#shoot').isVisible() && await phone.locator('#pad').isVisible());
  assert.equal(await phone.locator('#shoot svg').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
  assert.deepEqual(errors,[]);
  console.log('Three-point unlock, cinematic switches, skip, reduced motion, baked lighting, clock, ball skin, three-point fireworks, scoring, report, reset and touch preview passed.');
} finally { await browser.close(); }
