import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

// Run with npm start serving this checkout. Reuse the game's import map without starting a match.
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
  const url = 'http://127.0.0.1:5173/';
  await page.route(url, async route => {
    const response = await route.fetch();
    const [imports] = (await response.text()).match(/<script type="importmap">[\s\S]*?<\/script>/);
    await route.fulfill({contentType:'text/html',body:'<!doctype html><link rel="icon" href="data:,">'+imports});
  });
  await page.goto(url);
  const data = await page.evaluate(async () => {
    const THREE = await import('three');
    const {staticRooftop} = await import('./rooftop.js');
    const renderer = new THREE.WebGLRenderer();
    const {root,sky,environment,grid} = await staticRooftop(renderer,{value:0});
    const scene = new THREE.Scene();
    scene.environment = environment;
    scene.environmentIntensity = .8;
    scene.add(root);
    sky.material.uniforms.probe.value = true;
    grid.bake(renderer,scene,{cubemapSize:24,near:.025});

    // r188 exposes the packed atlas as a GPU texture. Read it back layer by layer.
    const target = grid._renderTarget;
    const gl = renderer.getContext();
    const layer = new Float32Array(target.width*target.height*4);
    const half = [];
    for (let z=0;z<target.depth;z++) {
      renderer.setRenderTarget(target,z);
      gl.readPixels(0,0,target.width,target.height,gl.RGBA,gl.FLOAT,layer);
      if (gl.getError()!==gl.NO_ERROR || !layer.every(Number.isFinite)) throw new Error('Invalid SH layer '+z);
      for (const v of layer) half.push(THREE.DataUtils.toHalfFloat(v));
    }
    return half;
  });
  assert.deepEqual(errors,[]);
  assert(data.some(v=>v>0) && data.some(v=>v>32768), 'Expected nonzero directional light');
  const bytes = new Uint16Array(data);
  await writeFile(new URL('./assets/rooftop-sh.bin',import.meta.url),bytes);
  console.log('Baked rooftop light probes,',bytes.byteLength,'bytes');
} finally { await browser.close(); }
