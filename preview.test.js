import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({ viewport: {width:1440, height:810} });
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  page.on('console',m => {if (m.type()==='error') errors.push(m.text());});
  page.setDefaultTimeout(18000);
  await page.addInitScript(() => {
    localStorage.setItem('court.arc.v1','1');
    window.cues = [];
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      window.cues.push(args[1]);
      return original.apply(this,args);
    };
  });
  let resumeFloor;
  const waitForFloor = new Promise(resolve => { resumeFloor = resolve; });
  await page.route('**/ground.webp*',async route => {
    await waitForFloor;
    await route.continue();
  },{times:1});
  const floorResponse = page.waitForResponse(r => r.url().includes('/ground.webp'));
  // Set deterministic shot positions in the test browser only.
  await page.route('**/court.js*', async route => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({response,body:source.replace('function view(pos, target)', 'window.testView = view; function view(pos, target)')});
  });
  await page.goto(process.env.COURT_URL || 'http://127.0.0.1:5173/');
  const shoot = page.getByRole('button',{name:/投篮/});
  await shoot.waitFor();
  assert.equal(await page.locator('#preview').count(),0);
  await page.keyboard.press('f');
  await shoot.waitFor({state:'hidden'});
  await shoot.waitFor();
  assert.match(await page.locator('#score').innerText(),/2分\s*1 投/);
  page.once('dialog',d=>d.accept());
  await page.click('#clear');
  // Catch the bouncing ball before taking the empty-court reference screenshot.
  await page.keyboard.down('f');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('f');
  resumeFloor();
  assert.ok((await floorResponse).ok());
  const upgraded = async () => {
    await page.waitForFunction(() => performance.getEntriesByName('court-upgrades-finished').length);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await upgraded();
  const press = key => page.keyboard.press(key);
  const shot = async name => {
    await page.locator('output:empty').waitFor({state:'attached'});
    return page.screenshot(name ? {path:'renders/'+name+'.png'} : {});
  };
  const courtArea = {x:0,y:400,width:1440,height:410};
  const skyArea = {x:260,y:0,width:920,height:260};
  const start = await shot('web');
  const skyBefore = await page.screenshot({clip:skyArea});
  await page.waitForTimeout(1600);
  assert(!skyBefore.equals(await page.screenshot({clip:skyArea})), 'Drifting clouds should animate the sky');
  const score = page.locator('#score');
  await page.evaluate(() => {
    Object.defineProperty(navigator,'canShare',{value:()=>false});
  });
  await page.keyboard.down('f');
  await shot('web-hold');
  await page.waitForTimeout(800);
  await shot('web-pull');
  assert(start.length > 0 && await shoot.isVisible());
  assert.equal(await shoot.evaluate(b => getComputedStyle(b).opacity),'0');
  await page.keyboard.up('f');
  await shoot.waitFor({state:'hidden'});
  await page.waitForTimeout(250);
  await page.screenshot({path:'renders/web-shot.png'});
  await shoot.waitFor();
  assert.match(await score.innerText(),/2分\s*1 投 0 中\s*3分\s*0 投 0 中/);
  await page.keyboard.down('f');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('f');
  assert.match(await score.innerText(),/2分\s*1 投 0 中\s*3分\s*0 投 0 中/);
  const timedShot = ms => page.evaluate(ms => {
    window.cues = [];
    const down = new KeyboardEvent('keydown',{code:'KeyF'});
    const up = new KeyboardEvent('keyup',{code:'KeyF'});
    Object.defineProperty(up,'timeStamp',{value:down.timeStamp+ms});
    window.dispatchEvent(down);
    window.dispatchEvent(up);
    return window.cues;
  },ms);
  assert.deepEqual(await timedShot(803),[]);
  await page.getByText('好球！').waitFor();
  await page.screenshot({path:'renders/web-hit.png'});
  const result = await score.innerText();
  assert.match(result,/2分\s*2 投 [12] 中\s*3分\s*0 投 0 中/);
  await shoot.waitFor();
  assert.deepEqual(await page.evaluate(()=>window.cues),[2,5,0]);
  let downloads = 0;
  page.on('download',()=>downloads++);
  page.once('dialog',d=>d.accept('城南中学'));
  await page.click('#venue');
  assert.equal(await page.locator('#venue').innerText(),'城南中学');
  await page.click('#share');
  await page.locator('#savePoster:enabled').waitFor();
  assert.match(await page.locator('#poster').getAttribute('aria-label'),/城南中学/);
  await page.locator('dialog').screenshot({path:'renders/report.png'});
  await page.evaluate(()=>Object.defineProperty(navigator,'share',{value:async data=>window.shared=data}));
  await page.click('#send');
  assert.equal(await page.evaluate(()=>window.shared.url),page.url());
  assert.equal(downloads,0);
  const download = page.waitForEvent('download');
  await page.click('#savePoster');
  await (await download).saveAs('renders/share.png');
  await page.locator('#poster').click();
  assert(await page.locator('dialog').isVisible());
  await page.mouse.click(5,5);
  assert.equal(await page.locator('dialog').isVisible(),false);
  await page.reload();
  await shoot.waitFor();
  assert.equal(await page.locator('#venue').innerText(),'城南中学');
  const venuePrompt = page.waitForEvent('dialog');
  const openVenue = page.click('#venue');
  const venueDialog = await venuePrompt;
  const previousVenue = venueDialog.defaultValue();
  await venueDialog.accept('');
  await openVenue;
  assert.equal(previousVenue,'城南中学');
  assert.equal(await page.locator('#venue').innerText(),'为球场命名');
  assert.equal(await score.innerText(),result);
  await page.evaluate(() => window.testView([0,1.74,5.7],[0,2.03,0]));
  await page.evaluate(() => { Math.random = () => .05; });
  assert.deepEqual(await timedShot(840),[]);
  await shoot.waitFor({state:'hidden'});
  await shoot.waitFor();
  assert.deepEqual(await page.evaluate(()=>window.cues),[1,0,8]);
  await page.evaluate(() => { Math.random = () => .21; });
  assert.deepEqual(await timedShot(1120),[]);
  await shoot.waitFor({state:'hidden'});
  await shoot.waitFor();
  assert.deepEqual(await page.evaluate(()=>window.cues),[3,0]);
  const afterBoard = await score.innerText();
  // First contact unlocks shooting before the ball stops moving.
  await page.reload();
  await shoot.waitFor();
  await upgraded();
  const startCourt = await page.screenshot({clip:courtArea});
  await press('2');
  await page.waitForTimeout(300);
  assert(!startCourt.equals(await page.screenshot({clip:courtArea})));
  await press('r');
  await page.keyboard.down('s');
  await page.waitForTimeout(900);
  await page.keyboard.up('s');
  await page.mouse.move(650,350);
  await page.mouse.down();
  await page.mouse.move(650,430,{steps:4});
  await page.mouse.up();
  const lines = await shot('web-lines');
  await page.mouse.move(650,350);
  await page.mouse.down();
  await page.mouse.move(830,475,{steps:4});
  await page.mouse.up();
  assert(!lines.equals(await shot()));
  for (const [z,lit] of [[6.2,false],[6.25,false],[6.26,true],[7.1,true],[12,true],[6.25,false]]) {
    await page.evaluate(z => window.testView([0,1.74,z],[0,0,z-1]),z);
    await page.waitForFunction(lit => document.querySelector('#shoot').classList.contains('outside-arc') === lit,lit);
  }
  await press('r');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.click('#clear');
  assert.equal(await score.innerText(),afterBoard);
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#clear');
  assert.match(await score.innerText(),/2分\s*0 投 0 中\s*3分\s*0 投 0 中/);
  await page.mouse.move(20,300);
  await shot();
  assert(startCourt.equals(await page.screenshot({clip:courtArea})), 'R should restore the starting view');
  assert.equal(await page.locator('#points').getAttribute('aria-label'),'0 分');
  assert.equal(await page.locator('#longest').innerText(),'0.0 米');
  const wall = {x:16,y:430,width:485,height:154};
  const blankWall = await page.screenshot({clip:wall});
  page.once('dialog', d => d.accept('城南中学'));
  await page.click('#venue');
  await page.locator('output:empty').waitFor({state:'attached'});
  await page.screenshot({path:'renders/web-wall-name.png'});
  assert(!blankWall.equals(await page.screenshot({clip:wall})), 'Naming should paint the wall');
  assert(await page.evaluate(() =>
    getComputedStyle(document.querySelector('#venue span')).fontFamily ===
    getComputedStyle(document.querySelector('#clear')).fontFamily));
  page.once('dialog', d => d.accept(''));
  await page.click('#venue');
  await page.locator('output:empty').waitFor({state:'attached'});
  assert(blankWall.equals(await page.screenshot({clip:wall})), 'Clearing the name should restore the concrete');
  assert(await page.evaluate(async () => {
    const {Scene} = await import('three');
    const {createBall} = await import('./ball.js?v=46');
    const scene = new Scene();
    const ball = createBall(scene);
    const {material} = scene.children[0];
    const leather = material.map;
    const {normalMap,roughnessMap,aoMap} = material;
    ball.setName('詹姆斯');
    const shortSpacing = parseFloat(material.map.image.getContext('2d').letterSpacing);
    ball.setName('初三二班长');
    if (!(shortSpacing > parseFloat(material.map.image.getContext('2d').letterSpacing))) return false;
    ball.setName('初三二班');
    const sharp = material.map.image.width === 2048 && material.map !== leather &&
      material.normalMap === normalMap && material.roughnessMap === roughnessMap && material.aoMap === aoMap;
    ball.setName('');
    return sharp && material.map === leather;
  }));
  const rename = async name => {
    page.once('dialog', dialog => dialog.accept(name));
    await page.click('#rename');
    assert.equal(await page.evaluate(() => localStorage.getItem('court.ballName')),name || null);
    assert.equal(await page.locator('#rename').innerText(),name || '为球命名');
  };
  await rename('操场');
  await rename('初三二班');
  await page.reload();
  await shoot.waitFor();
  assert.equal(await page.locator('#rename').innerText(),'初三二班');
  await page.keyboard.down('f');
  await page.waitForTimeout(2600);
  await page.screenshot({path:'renders/ball-name.png',clip:{x:440,y:430,width:560,height:380}});
  await page.keyboard.up('f');
  await rename('');
  const totals = await page.evaluate(async () => {
    const {setupScore} = await import('./score.js?v=43');
    const key = 'court.score.v1';
    localStorage.setItem(key,JSON.stringify({shots:2,hits:1}));
    let score = setupScore();
    const meter = document.querySelector('#longest');
    if (meter.textContent !== '0.0 米') throw Error('legacy distance');
    const pos = {x:3,z:-4};
    score.attempt(pos);
    pos.z = 12;
    score.hit();
    score.attempt(pos);
    score.miss();
    score.attempt({x:0,z:2});
    score.hit();
    score = setupScore();
    if (meter.textContent !== '5.0 米') throw Error('longest made shot at release');
    for (const z of [12.425,14]) {
      score.attempt({x:0,z});
      score.hit();
      if (meter.style.getPropertyValue('--fill') !== '100%' || meter.textContent !== z.toFixed(1)+' 米') throw Error('midcourt cap');
    }
    const recent = document.querySelector('#recent-distances');
    if ([...recent.children].map(bar => bar.textContent).join(',') !== '14.0 米,12.4 米,2.0 米') throw Error('recent shot order and limit');
    const faded = recent.lastElementChild;
    const fadeEnded = new Promise(resolve => faded.addEventListener('animationend', resolve, {once:true}));
    faded.getAnimations()[0].finish();
    await fadeEnded;
    if (recent.childElementCount !== 2) throw Error('expired shot distance');
    localStorage.setItem(key,JSON.stringify({shots:2,hits:1}));
    score = setupScore();
    for (let i=0; i<5; i++) {
      score.attempt({x:0,z:i%2 ? 7 : 5});
      if (!score.miss() || score.miss() || score.widerTiming !== (i>=2)) throw Error('miss streak');
    }
    if (!setupScore().widerTiming) throw Error('lost streak');
    score.attempt({x:0,z:7});
    score.hit();
    if (score.widerTiming || setupScore().widerTiming) throw Error('streak reset');
    localStorage.setItem(key,JSON.stringify({shots:2,hits:1}));
    score = setupScore();
    const results = [];
    for (const [x,z] of [[0,6.25],[0,6.26],[6.25,-1],[6.26,-1]]) {
      score.attempt({x,z});
      const value = score.hit();
      if (score.miss()) throw Error("scored basket counted as miss");
      if (value !== (x+Math.max(z,0) > 6.25 ? 3 : 2) || score.hit() !== undefined) throw Error('shot value');
      results.push(JSON.parse(localStorage.getItem(key)).points);
    }
    const split = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key,JSON.stringify({shots:4999,hits:4999,points:9998}));
    const last = setupScore();
    last.attempt({x:0,z:7});
    last.hit();
    results.push(JSON.parse(localStorage.getItem(key)).points);
    return {results, split: [split.shots2, split.hits2, split.shots3, split.hits3]};
  });
  assert.deepEqual(totals.results,[4,7,9,12,9999]);
  assert.deepEqual(totals.split,[4,3,2,2]);
  // Use the three-point preset to exercise both sides of the voice draw.
  await page.reload();
  await shoot.waitFor();
  await page.evaluate(() => window.testView([0,1.74,6.7],[0,2.03,0]));
  await page.waitForTimeout(400);
  for (const [draw,offset] of [[.699,7],[.7,6]]) {
    await page.evaluate(n => { Math.random = () => n; },draw);
    await timedShot(1050);
    await shoot.waitFor({state:'hidden'});
    await shoot.waitFor();
    assert.deepEqual(await page.evaluate(()=>window.cues.slice(0,2)),[2,offset]);
  }
  assert.deepEqual(errors,[]);
  console.log('Court loaded, charged and released, checked arc and camera controls, moved, turned, and reset without WebGL errors.');
} finally {
  await browser.close();
}
