import * as THREE from 'three';
import { createNetPhysics, strands, tick } from './net-physics.js?v=36';

export function createNet(scene, mobile = false) {
  const physics = createNetPhysics();
  const { nodes, rest } = physics;
  const radius = mobile ? .0046 : .0035;

  // Build a single dynamic curved-tube BufferGeometry for all cords:
  // - 24 long concave-sagging WHITE top hanging loops (hooks -> waist, 7 segments each)
  // - 120 softly bowed RED woven diamond cords (waist -> lower basket, 4 segments each)
  // - 12 true rounded cubic-Bezier RED bottom U-loops (no sharp V tips, 9 segments each)
  const radial = 6;
  const topCount = strands * 2;
  const topSegs = 7;
  const redCount = strands * 10; // Row 1 (48) + Row 2 (48) + Row 3 upper V (24)
  const redSegs = 4;
  const hemCount = strands;
  const hemSegs = 9;

  const tubeSpecs = [];
  for (let i = 0; i < topCount; i++) tubeSpecs.push({ segs: topSegs, kind: 'top', id: i });
  for (let i = 0; i < redCount; i++) tubeSpecs.push({ segs: redSegs, kind: 'red', id: i });
  for (let i = 0; i < hemCount; i++) tubeSpecs.push({ segs: hemSegs, kind: 'hem', id: i });

  let totalVerts = 0, totalTris = 0;
  for (const spec of tubeSpecs) {
    spec.vertOffset = totalVerts;
    totalVerts += (spec.segs + 1) * radial;
    totalTris += spec.segs * radial * 2;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalTris * 3);

  const color = new THREE.Color();
  const tempColor = new THREE.Color();

  // Weathered outdoor palette: WHITE on top (warm off-white with subtle hook-rust/dust),
  // RED on bottom (classic sun-weathered school-court crimson with gentle cord variation).
  function sampleColor(isWhite, isKnot, depth, seed, target = color) {
    const wave = Math.sin(seed * 13.3 + depth * 5.1);
    const grain = Math.cos(seed * 27.7 - depth * 3.4);
    if (isWhite) {
      // Softly weathered outdoor warm off-white, slightly dusty near the rusty iron hooks.
      const hookGrime = Math.max(0, 1 - depth * 4.5) * .055;
      target.setHSL(
        .095 + .018 * wave,
        .08 + .04 * grain + hookGrime * .6,
        (isKnot ? .76 : .84) - hookGrime + .035 * wave + .02 * grain,
        THREE.SRGBColorSpace
      );
    } else {
      // Sun-baked outdoor red nylon with subtle fade & hem dust variation.
      const hemWear = Math.max(0, depth - .65) * .09;
      target.setHSL(
        .002 + .007 * wave,
        .78 + .06 * grain - hemWear * .5,
        (isKnot ? .32 : .39) - hemWear * .2 + .035 * wave + .02 * grain,
        THREE.SRGBColorSpace
      );
    }
    return target;
  }

  let idxPtr = 0;
  for (const spec of tubeSpecs) {
    const { segs, kind, id, vertOffset } = spec;
    const isWhite = kind === 'top';
    spec.width = radius * (isWhite ? .96 : 1.02) * (1 + .11 * Math.sin(id * 29.3 + segs));
    spec.phase = (id * 2.39996) % (Math.PI * 2);
    spec.slack = (.0028 + .0024 * Math.sin(id * 17.1)) * (Math.cos(id * 9.7) >= 0 ? 1 : -1);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const depth = kind === 'top' ? t * .35 : kind === 'hem' ? .88 + .12 * Math.sin(t * Math.PI) : .35 + .55 * ((id / redCount) + t * .08);
      sampleColor(isWhite, false, depth, id + 1, tempColor);
      for (let m = 0; m < radial; m++) {
        const theta = m * 2 * Math.PI / radial;
        // Diagonal 3-ply twisted twine light/dark rhythm.
        const shade = .90 + .10 * Math.sin(t * segs * 6.5 + theta * 2 + spec.phase);
        const v = (vertOffset + s * radial + m) * 3;
        colors[v] = tempColor.r * shade;
        colors[v + 1] = tempColor.g * shade;
        colors[v + 2] = tempColor.b * shade;
      }
      if (s < segs) {
        for (let m = 0; m < radial; m++) {
          const m1 = (m + 1) % radial;
          const v00 = vertOffset + s * radial + m;
          const v01 = vertOffset + s * radial + m1;
          const v10 = vertOffset + (s + 1) * radial + m;
          const v11 = vertOffset + (s + 1) * radial + m1;
          indices[idxPtr++] = v00;
          indices[idxPtr++] = v01;
          indices[idxPtr++] = v11;
          indices[idxPtr++] = v00;
          indices[idxPtr++] = v11;
          indices[idxPtr++] = v10;
        }
      }
    }
  }

  const cordGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  normAttr.setUsage(THREE.DynamicDrawUsage);
  cordGeo.setAttribute('position', posAttr);
  cordGeo.setAttribute('normal', normAttr);
  cordGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  cordGeo.setIndex(new THREE.BufferAttribute(indices, 1));

  // Prominent, organic rounded braided knots at every crossing (plus tiny hook wraps at rim).
  const knotGeo = new THREE.SphereGeometry(1, 10, 7);
  const kPos = knotGeo.attributes.position;
  const kUv = knotGeo.attributes.uv;
  const kShades = [];
  for (let i = 0; i < kPos.count; i++) {
    const x = kPos.getX(i), y = kPos.getY(i), z = kPos.getZ(i);
    const theta = Math.atan2(z, x);
    // Double-wrapped braided bulge so knots catch clear highlight/shadow rhythm.
    const lobe = 1 + .09 * Math.cos(2 * theta + y * 3.6) - .05 * Math.abs(y);
    kPos.setXYZ(i, x * lobe, y * 1.08, z * lobe);
    const tone = .85 + .15 * Math.sin(y * 11 + kUv.getX(i) * 4 * Math.PI);
    kShades.push(tone, tone, tone);
  }
  knotGeo.computeVertexNormals();
  knotGeo.setAttribute('color', new THREE.Float32BufferAttribute(kShades, 3));

  // Albedo-tinted indirect bounce keeps shadowed red rich and weathered white clean.
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: .93,
    metalness: 0,
    envMapIntensity: 1.2,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.14, 0.11);'
    );
  };

  // Knots: 12 small white hook wraps + 12 waist knots + 60 red weave knots = 84 total
  // (0 knots at the bottom hem, which uses smooth rounded U-loops).
  const knotCount = strands * 7;
  const cords = new THREE.Mesh(cordGeo, material);
  const knots = new THREE.InstancedMesh(knotGeo, material, knotCount);
  cords.name = 'Basket net cords';
  knots.name = 'Basket net knots';
  cords.frustumCulled = false;
  knots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  knots.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.8, 0), .8);
  cords.receiveShadow = knots.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'Basket net';
  group.add(cords, knots);
  scene.add(group);

  const knotWidths = [], knotAspects = [], knotTilts = [];
  for (let i = 0; i < knotCount; i++) {
    const tier = Math.floor(i / strands);
    const isHook = tier === 0;
    const isWaist = tier === 1;
    const isWhite = isHook;
    const baseScale = isHook ? 1.18 : isWaist ? 1.82 : 1.72;
    knotWidths.push(radius * baseScale * (1 + .11 * Math.sin(i * 19.7 + tier)));
    knotAspects.push((isHook ? .95 : 1.12) + .08 * Math.cos(i * 13.1));
    knotTilts.push(.18 * Math.sin(i * 7.3));
    knots.setColorAt(i, sampleColor(isWhite, true, isHook ? .02 : .35 + (tier - 1) * .1, i + 301));
  }
  const knotColors = knots.instanceColor;
  knotColors.needsUpdate = true;

  // Pre-compute rest lengths for top hanging loops so curves pull taut dynamically when stretched.
  const topRestLengths = [];
  for (let i = 0; i < strands; i++) {
    topRestLengths.push(rest[i].distanceTo(rest[strands + i]));
    topRestLengths.push(rest[i].distanceTo(rest[strands + (i + strands - 1) % strands]));
  }

  // Scratch vectors for zero-allocation weave updates.
  const maxPts = Math.max(topSegs, redSegs, hemSegs) + 1;
  const curvePts = Array.from({ length: maxPts }, () => new THREE.Vector3());
  const tangent = new THREE.Vector3(), normal = new THREE.Vector3(), binormal = new THREE.Vector3();
  const radialDir = new THREE.Vector3(), mid = new THREE.Vector3(), ctrl1 = new THREE.Vector3(), ctrl2 = new THREE.Vector3();
  const span = new THREE.Vector3(), inward = new THREE.Vector3(), side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3();
  const part = new THREE.Object3D(), tiltQ = new THREE.Quaternion();

  const centers1 = Array.from({ length: strands }, () => new THREE.Vector3());
  const centers2 = Array.from({ length: strands }, () => new THREE.Vector3());
  const centers3 = Array.from({ length: strands }, () => new THREE.Vector3());

  function writeTube(spec, count) {
    const { vertOffset, width, phase, segs } = spec;
    for (let s = 0; s < count; s++) {
      if (s === 0) tangent.subVectors(curvePts[1], curvePts[0]);
      else if (s === count - 1) tangent.subVectors(curvePts[count - 1], curvePts[count - 2]);
      else tangent.subVectors(curvePts[s + 1], curvePts[s - 1]);
      const tLen = tangent.length();
      if (tLen > 1e-6) tangent.divideScalar(tLen);
      else tangent.copy(up);

      if (s === 0) {
        if (Math.abs(tangent.y) < .92) normal.crossVectors(up, tangent);
        else normal.set(1, 0, 0).cross(tangent);
        normal.normalize();
      } else {
        normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
      }
      binormal.crossVectors(tangent, normal);

      const t = s / segs;
      const p = curvePts[s];
      for (let m = 0; m < radial; m++) {
        const theta = m * 2 * Math.PI / radial;
        const c = Math.cos(theta), sn = Math.sin(theta);
        radialDir.set(
          normal.x * c + binormal.x * sn,
          normal.y * c + binormal.y * sn,
          normal.z * c + binormal.z * sn
        );
        // Subtle 3-ply twisted-rope radius ripple along the cord.
        const r = width * (1 + .06 * Math.sin(t * segs * 6 + theta * 2 + phase));
        const v = (vertOffset + s * radial + m) * 3;
        positions[v] = p.x + radialDir.x * r;
        positions[v + 1] = p.y + radialDir.y * r;
        positions[v + 2] = p.z + radialDir.z * r;
        normals[v] = radialDir.x;
        normals[v + 1] = radialDir.y;
        normals[v + 2] = radialDir.z;
      }
    }
  }

  function writeQuadCurve(spec, a, ctrl, b) {
    const n = spec.segs;
    for (let s = 0; s <= n; s++) {
      const t = s / n, u = 1 - t;
      curvePts[s].set(
        u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x,
        u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y,
        u * u * a.z + 2 * u * t * ctrl.z + t * t * b.z
      );
    }
    writeTube(spec, n + 1);
  }

  function writeCubicCurve(spec, p0, c1, c2, p3) {
    const n = spec.segs;
    for (let s = 0; s <= n; s++) {
      const t = s / n, u = 1 - t;
      const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
      curvePts[s].set(
        w0 * p0.x + w1 * c1.x + w2 * c2.x + w3 * p3.x,
        w0 * p0.y + w1 * c1.y + w2 * c2.y + w3 * p3.y,
        w0 * p0.z + w1 * c1.z + w2 * c2.z + w3 * p3.z
      );
    }
    writeTube(spec, n + 1);
  }

  let knotIndex = 0;
  function placeKnot(a, b, pos) {
    axis.subVectors(b, a);
    const len = axis.length();
    const width = knotWidths[knotIndex];
    const aspect = knotAspects[knotIndex];
    part.position.copy(pos);
    part.quaternion.setFromUnitVectors(up, len > 1e-6 ? axis.divideScalar(len) : up);
    tiltQ.setFromAxisAngle(axis.set(1, 0, .5).normalize(), knotTilts[knotIndex]);
    part.quaternion.multiply(tiltQ);
    part.scale.set(width, width * aspect, width);
    part.updateMatrix();
    knots.setMatrixAt(knotIndex++, part.matrix);
  }

  function fillRedCord(spec, a, b) {
    mid.lerpVectors(a, b, .5);
    span.subVectors(b, a);
    side.crossVectors(span, up);
    const sLen = side.length();
    if (sLen > 1e-6) side.divideScalar(sLen);
    // Gentle organic cord slack/bow so woven red strands never read as rigid wire.
    mid.addScaledVector(side, spec.slack);
    mid.y -= .0022 + .0014 * Math.sin(spec.phase);
    writeQuadCurve(spec, a, mid, b);
  }

  function weave() {
    let tubeIdx = 0;
    knotIndex = 0;

    // 1. Long WHITE top hanging loops (hooks -> pinched waist) with concave vase droop.
    for (let i = 0; i < strands; i++) {
      const hook = nodes[i];
      const waistR = nodes[strands + i];
      const waistL = nodes[strands + (i + strands - 1) % strands];
      const targets = [waistR, waistL];
      for (let k = 0; k < 2; k++) {
        const w = targets[k];
        const topId = i * 2 + k;
        const spec = tubeSpecs[tubeIdx++];
        const dist = hook.distanceTo(w);
        const relax = THREE.MathUtils.clamp(1 - (dist / (topRestLengths[topId] || .18) - 1) * 5.5, .15, 1);
        // Pull control point downward and radially inward to carve the concave inverted-trumpet silhouette.
        mid.lerpVectors(hook, w, .52);
        inward.set(-mid.x, 0, -mid.z);
        const rLen = inward.length();
        if (rLen > 1e-6) inward.divideScalar(rLen);
        mid.addScaledVector(inward, (.024 + .0045 * Math.sin(topId * 5.7)) * relax);
        mid.y -= (.022 + .0045 * Math.cos(topId * 8.3)) * relax;
        side.set(-inward.z, 0, inward.x);
        mid.addScaledVector(side, .0038 * Math.sin(topId * 11.1) * relax);
        writeQuadCurve(spec, hook, mid, w);
      }
      // Small snug white wrap right under each iron hook.
      mid.copy(hook);
      mid.y -= .002;
      placeKnot(hook, waistR, mid);
    }

    // 2. Waist knots (Ring 1): prominent transition where white hanging cords tie into red weave.
    for (let i = 0; i < strands; i++) {
      placeKnot(nodes[i], nodes[2 * strands + i], nodes[strands + i]);
    }

    // Compute staggered diamond-center crossing positions inside the red woven basket.
    for (let i = 0; i < strands; i++) {
      const j = (i + 1) % strands;
      const r1a = nodes[strands + i], r1b = nodes[strands + j];
      const r2a = nodes[2 * strands + i], r2b = nodes[2 * strands + j];
      const r3a = nodes[3 * strands + i], r3b = nodes[3 * strands + j];
      const r4a = nodes[4 * strands + i], r4b = nodes[4 * strands + j];

      centers1[i].addVectors(r1a, r1b).add(r2a).add(r2b).multiplyScalar(.25);
      centers1[i].y += .0045 * Math.sin(i * 7.1 + .6);
      span.subVectors(r1b, r1a);
      if (span.lengthSq() > 1e-8) centers1[i].addScaledVector(span, .04 * Math.cos(i * 11.3));

      centers2[i].addVectors(r2a, r2b).add(r3a).add(r3b).multiplyScalar(.25);
      centers2[i].y += .005 * Math.cos(i * 9.3 - .4);
      span.subVectors(r2b, r2a);
      if (span.lengthSq() > 1e-8) centers2[i].addScaledVector(span, .045 * Math.sin(i * 13.7));

      // Row 3 crossing knots sit ~42% down between Ring 3 and bottom U-loop nadirs (leaving room for rounded U arcs).
      centers3[i].set(0, 0, 0)
        .addScaledVector(r3a, .29).addScaledVector(r3b, .29)
        .addScaledVector(r4a, .21).addScaledVector(r4b, .21);
      centers3[i].y += .0045 * Math.sin(i * 6.7 - 1.1);
    }

    // 3. Red woven diamond cords: Row 1, Row 2, and upper half of Row 3.
    for (let i = 0; i < strands; i++) {
      const j = (i + 1) % strands;
      const r1a = nodes[strands + i], r1b = nodes[strands + j];
      const r2a = nodes[2 * strands + i], r2b = nodes[2 * strands + j];
      const r3a = nodes[3 * strands + i], r3b = nodes[3 * strands + j];

      fillRedCord(tubeSpecs[tubeIdx++], r1a, centers1[i]);
      fillRedCord(tubeSpecs[tubeIdx++], r1b, centers1[i]);
      fillRedCord(tubeSpecs[tubeIdx++], centers1[i], r2a);
      fillRedCord(tubeSpecs[tubeIdx++], centers1[i], r2b);

      fillRedCord(tubeSpecs[tubeIdx++], r2a, centers2[i]);
      fillRedCord(tubeSpecs[tubeIdx++], r2b, centers2[i]);
      fillRedCord(tubeSpecs[tubeIdx++], centers2[i], r3a);
      fillRedCord(tubeSpecs[tubeIdx++], centers2[i], r3b);

      fillRedCord(tubeSpecs[tubeIdx++], r3a, centers3[i]);
      fillRedCord(tubeSpecs[tubeIdx++], r3b, centers3[i]);
    }

    // 4. Bottom hem: 12 true rounded cubic-Bezier RED U-shaped loops (no sharp V corners!).
    for (let i = 0; i < strands; i++) {
      const prevC = centers3[(i + strands - 1) % strands];
      const nextC = centers3[i];
      const nadir = nodes[4 * strands + i];
      span.subVectors(nextC, prevC);
      // Cubic control points at the lower shoulders form a compact rounded "U" bend around nadir.
      const dropBias = .011 + .003 * Math.sin(i * 5.9);
      ctrl1.copy(nadir).addScaledVector(span, -.28);
      ctrl1.y -= dropBias;
      ctrl2.copy(nadir).addScaledVector(span, .28);
      ctrl2.y -= dropBias;
      // Subtle organic outward/inward twist on each bottom U loop.
      inward.set(nadir.x, 0, nadir.z);
      const nLen = inward.length();
      if (nLen > 1e-6) {
        inward.divideScalar(nLen);
        const flare = .005 * Math.sin(i * 4.3 + .8);
        ctrl1.addScaledVector(inward, flare);
        ctrl2.addScaledVector(inward, flare);
      }
      writeCubicCurve(tubeSpecs[tubeIdx++], prevC, ctrl1, ctrl2, nextC);
    }

    // 5. Internal red woven crossing knots (centers1, Ring 2, centers2, Ring 3, centers3).
    for (let i = 0; i < strands; i++) placeKnot(nodes[strands + i], nodes[2 * strands + i], centers1[i]);
    for (let i = 0; i < strands; i++) placeKnot(nodes[strands + i], nodes[3 * strands + i], nodes[2 * strands + i]);
    for (let i = 0; i < strands; i++) placeKnot(nodes[2 * strands + i], nodes[3 * strands + i], centers2[i]);
    for (let i = 0; i < strands; i++) placeKnot(nodes[2 * strands + i], nodes[4 * strands + i], nodes[3 * strands + i]);
    for (let i = 0; i < strands; i++) placeKnot(nodes[3 * strands + i], nodes[4 * strands + i], centers3[i]);

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    knots.instanceMatrix.needsUpdate = true;
  }
  weave();

  let changed = false;
  function step(dt, ball, ballRadius) {
    if (physics.step(dt, ball, ballRadius)) changed = true;
  }
  function update(idleTime) {
    // A new hold can end the previous shot before the cords settle.
    while (idleTime > 0) {
      const dt = Math.min(idleTime, tick);
      if (!physics.step(dt, null)) break;
      idleTime -= dt;
      changed = true;
    }
    if (!changed) return false;
    weave();
    changed = false;
    return true;
  }
  const white = new THREE.MeshStandardMaterial({color:0xe4dac7,roughness:.94,emissive:0x302b27});
  white.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float height = cameraPosition.y - (vec4(vViewPosition,0.)*viewMatrix).y;
      totalEmissiveRadiance += vec3(.014,.112,.15)*smoothstep(2.68,3.04,height);
    `);
  };
  function setWhite(enabled) {
    cords.material = knots.material = enabled ? white : material;
    knots.instanceColor = enabled ? null : knotColors;
  }
  return { step, update, setWhite };
}
