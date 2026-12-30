import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBall, eyeHeight, timingScale } from './ball.js';

test('first bounce unlocks the next hold while the previous ball is still bouncing', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0,eyeHeight,5.7);
  camera.lookAt(0,2.03,0);
  const cues = [];
  const ball = createBall(new THREE.Scene(), (name,level) => {
    assert.ok(level > 0 && level <= 1);
    cues.push(name);
  });
  ball.shoot(camera,1.1);
  assert.ok(!ball.ready);
  for (let i=0;i<240 && !ball.ready;i++) ball.update(1/60);
  assert.deepEqual(cues,['board','rim','bounce']);
  assert.ok(ball.active && ball.ready);
  ball.hold(camera);
  assert.equal(ball.active,false);
  ball.shoot(camera,.4);
  assert.deepEqual(cues,['board','rim','bounce']);
  assert.ok(!ball.ready);
});

test('a missed rim hit, a swish and a rimmed basket have distinct sounds', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0,eyeHeight,5.7);
  camera.lookAt(0,2.03,0);
  const cues = [];
  const ball = createBall(new THREE.Scene(), name => cues.push(name));
  for (const [power,expected] of [[.84,['rim']], [.881,['coin']], [.905,['rim','coin']], [1.012,['board','coin']], [1.12,['board']]]) {
    ball.shoot(camera,power);
    assert.equal(cues.length,0);
    while (ball.active) ball.update(1/60);
    assert.deepEqual(cues.splice(0),[...expected,'bounce','bounce']);
  }
});

test('release time and horizontal aim both affect scoring, then the ball returns', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(49, 16 / 9);
  const ball = createBall(scene);
  const mesh = scene.children[0];
  assert.equal(mesh.visible, false);
  ball.hold(camera);
  assert.ok(mesh.visible && !ball.active);
  const held = mesh.position.clone();
  ball.update(1);
  assert.ok(mesh.position.equals(held));
  ball.hold(camera, .8);
  const midway = mesh.position.length();
  ball.hold(camera, 2.4);
  assert.ok(held.length() > midway && midway > mesh.position.length());
  const full = mesh.position.clone();
  ball.hold(camera, 5);
  assert.ok(mesh.position.equals(full));
  ball.hold(null);
  assert.equal(mesh.visible, false);

  for (const [x, z, aimX, hold, fps, expected] of [
    [0, 5.7, 0, .881, 30, 1],
    [0, 5.7, 0, .881, 144, 1],
    [-3.05, 4.23, 0, .803, 60, 1],
    [-4, 3, 0, .767, 60, 1],
    [0, 5.7, 0, .2, 60, 0],
    [0, 5.7, 0, 1.5, 60, 0],
    [0, 5.7, .5, .881, 60, 0],
    [0, 5.7, -.5, .881, 60, 0],
    [0, -5, 0, .767, 60, 0],
  ]) {
    camera.position.set(x, eyeHeight, z);
    camera.lookAt(aimX, 2.03, 0);
    ball.hold(camera, hold);
    const release = mesh.position.clone();
    ball.shoot(camera, hold);
    assert.ok(mesh.position.equals(release));
    let count = 0, bounced = false;
    for (let i = 0; i < 6 * fps && ball.active; i++) {
      ball.shoot(camera, hold); // Ignore input while a shot is in flight.
      const y = mesh.position.y;
      if (ball.update(1 / fps)) count++;
      if (y < 0.3 && mesh.position.y > y) bounced = true;
      assert.ok(mesh.position.y >= 0.12);
    }
    assert.equal(count, expected);
    assert.equal(bounced, true);
    assert.equal(ball.active, false);
    assert.equal(mesh.visible, false);
  }
});

test('the steel upright rebounds the ball with one metal impact', async () => {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { readFile } = await import('node:fs/promises');
  const glb = await readFile('assets/court.glb');
  const loader = new GLTFLoader();
  // Physics needs geometry only. Node has no browser image decoder.
  loader.register(parser => {
    parser.loadTextureImage = async () => null;
    return {name:'skipTextures'};
  });
  const {scene} = await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'');
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0,eyeHeight,-.75);
  const cues = [];
  const ball = createBall(scene, name => cues.push(name));
  ball.shoot(camera,0);
  ball.update(.4);
  assert.deepEqual(cues,['frame']);
  assert.ok(scene.children.at(-1).position.z > -1.7);
});

test('hero forecast is silent and matches live three-point physics', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0,eyeHeight,6.7);
  camera.lookAt(0,2.03,0);
  const cues = [];
  const ball = createBall(new THREE.Scene(), name => cues.push(name));
  for (const power of [1.05, .4, 1.15]) {
    cues.length = 0;
    const {time:predicted, bank} = ball.predict(camera,power);
    assert.equal(predicted > 0, power !== .4);
    assert.deepEqual(cues,[]);
    let tick = 0, hit = 0;
    while (ball.active) {
      tick++;
      if (ball.update(1/240)) hit = tick/240;
    }
    assert.equal(hit,predicted);
    assert.equal(bank,power === 1.15);
    assert.equal(bank,cues.slice(0,cues.indexOf('coin')).includes('board'));
    assert.equal(cues.filter(name => name === 'coin').length, Number(hit > 0));
  }
});

test('leather has raised grain and a recessed, matte seam with narrow edge occlusion', () => {
  const scene = new THREE.Scene();
  createBall(scene);
  const {normalMap, roughnessMap, aoMap} = scene.children[0].material;
  const {data, width, height} = normalMap.image;
  const surface = roughnessMap.image.data;
  assert.equal(aoMap,roughnessMap);
  // Cross the equatorial seam at a longitude clear of the curved channels.
  const sample = row => (height/2 + row)*width + width/2;
  assert.ok(surface[2*sample(0)+1] > surface[2*sample(24)+1]);
  assert.ok(surface[2*sample(8)] < 200 && surface[2*sample(14)] === 255);
  assert.ok(data[4*sample(-10)+1] > 150 && data[4*sample(9)+1] < 106);
  const grain = new Set();
  for (let row=20; row<60; row++) grain.add(data[4*sample(row)+1]);
  assert.ok(grain.size > 10);
});

test('wider timing rescues near releases, keeps original makes and still allows misses', () => {
  const camera = new THREE.PerspectiveCamera();
  const ball = createBall(new THREE.Scene());
  for (const [z,ms,firstMake] of [[5.7,844,2],[6.7,1083,2],[5.7,851,1],[6.7,1024,1],[5.7,874,0],[6.7,1059,0],
      [5.7,907,0],[6.7,1150,0],[6.7,600,3]]) {
    camera.position.set(0,eyeHeight,z);
    camera.lookAt(0,2.03,0);
    let original;
    const scales = [1,timingScale(camera.position,false),timingScale(camera.position,true)];
    for (const [i,scale] of scales.entries()) {
      const result = ball.predict(camera,ms/1000,scale);
      assert.equal(!!result.time,i >= firstMake);
      if (original?.time) assert.deepEqual(result,original);
      original = result;
      let hit = false;
      while (ball.active) if (ball.update(1/240)) hit = true;
      assert.equal(hit,!!result.time);
    }
  }
});

test('two and three point timing margins are replaced after three misses', () => {
  for (const [x,z,scale] of [[0,3,1.3],[0,6.25,1.3],[0,6.26,1.35],[-6.25,-1,1.3],[6.26,-1,1.35]]) {
    assert.equal(timingScale({x,z},false),scale);
    assert.equal(timingScale({x,z},true),1.4);
  }
});
