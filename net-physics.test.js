import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import { createBall, eyeHeight } from './ball.js';
import { createNet } from './net.js';
import { createNetPhysics, strands } from './net-physics.js';

test('a vertical swish draws the hem down and an outside graze pushes the near cords inward', () => {
  for (const z of [0, .295]) {
    const {nodes,rest,step} = createNetPhysics();
    assert.equal(step(1/240, null), false);
    let pull = 0, deflection = 0;
    for (let i = 0; i < 48; i++) {
      const center = new Vector3(0, 3.15 - i/48, z);
      const before = center.clone();
      step(1/240, center, .12);
      assert.ok(center.equals(before));
      assert.deepEqual(nodes.slice(0,12), rest.slice(0,12));
      pull = Math.max(pull, rest[48].y - nodes[48].y);
      deflection = Math.max(deflection, rest[12].z - nodes[12].z);
    }
    assert.ok(z ? deflection > .02 : pull > .02);
    let changed = false;
    for (let i = 0; i < 480; i++) changed = step(1/240, null);
    assert.equal(changed, false);
    assert.deepEqual(nodes, rest);
  }
});

test('the hem follows a swish and a reversed rim shot in opposite directions', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0,eyeHeight,5.7);
  camera.lookAt(0,2.03,0);
  const ball = createBall(new Scene());
  for (const [hold,sign,fps] of [[.881,-1,30], [.905,1,144]]) {
    const {nodes,step} = createNetPhysics();
    ball.shoot(camera, hold);
    let swing = 0, scores = 0;
    while (ball.active) {
      if (ball.update(1/fps, undefined, step)) scores++;
      swing = Math.max(swing, sign * (nodes[48].z + nodes[54].z) / 2);
    }
    assert.equal(scores, 1);
    assert.ok(swing > .15);
  }
});

test('silhouette matches 46 cm rim hooks with concave waist, long top loops, and organic hem', () => {
  const { rest } = createNetPhysics();
  for (let i = 0; i < strands; i++) {
    const a = i * 2 * Math.PI / strands;
    assert.ok(Math.abs(rest[i].x - .239 * Math.sin(a)) < 1e-6);
    assert.ok(Math.abs(rest[i].y - 3.024) < 1e-6);
    assert.ok(Math.abs(rest[i].z - .239 * Math.cos(a)) < 1e-6);
  }
  const avgY = row => rest.slice(row * strands, (row + 1) * strands).reduce((s, p) => s + p.y, 0) / strands;
  const avgR = row => rest.slice(row * strands, (row + 1) * strands).reduce((s, p) => s + Math.hypot(p.x, p.z), 0) / strands;
  const totalDrop = avgY(0) - avgY(4);
  const topDrop = avgY(0) - avgY(1);
  assert.ok(topDrop / totalDrop > .28 && topDrop / totalDrop < .42);
  const upperTaper = avgR(0) - avgR(1);
  const lowerTaper = Math.abs(avgR(1) - avgR(4));
  assert.ok(upperTaper > .08 && upperTaper > lowerTaper * 3);

  const hem = rest.slice(4 * strands, 5 * strands);
  const hemY = hem.map(p => p.y);
  const hemR = hem.map(p => Math.hypot(p.x, p.z));
  assert.ok(Math.max(...hemY) - Math.min(...hemY) > .008);
  assert.ok(Math.max(...hemR) - Math.min(...hemR) > .005);
});

test('net is white on top, red on bottom, with plump knots and curved top/bottom geometry', () => {
  const scene = new Scene();
  createNet(scene, false);
  const group = scene.getObjectByName('Basket net');
  const cords = group.getObjectByName('Basket net cords');
  const knots = group.getObjectByName('Basket net knots');
  assert.ok(cords && knots);

  const pos = cords.geometry.attributes.position;
  const colAttr = cords.geometry.attributes.color;
  let upperWhite = 0, lowerRed = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const r = colAttr.getX(i), g = colAttr.getY(i), b = colAttr.getZ(i);
    if (y > 2.90) {
      assert.ok(r > .35 && g > .32 && b > .26, `upper vertex ${i} should be white`);
      assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < .18, `upper vertex ${i} should be neutral white`);
      upperWhite++;
    } else if (y < 2.84) {
      assert.ok(r > g * 3 && r > b * 3, `lower vertex ${i} should be red`);
      lowerRed++;
    }
  }
  assert.ok(upperWhite > 200 && lowerRed > 1000);

  const color = new Color();
  const matrix = new Matrix4();
  const col = new Vector3();
  for (let i = 0; i < knots.count; i++) {
    knots.getMatrixAt(i, matrix);
    const sx = col.setFromMatrixColumn(matrix, 0).length();
    const sy = col.setFromMatrixColumn(matrix, 1).length();
    const ratio = sy / sx;
    assert.ok(ratio > .8 && ratio < 1.38, `knot ${i} aspect ratio ${ratio} should be rounded`);

    knots.getColorAt(i, color);
    if (i < strands) {
      assert.ok(color.r > .3 && Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b) < .16);
    } else {
      assert.ok(color.r > color.g * 3 && color.r > color.b * 3, `weave knot ${i} should be red`);
    }
  }
});
