import { Vector3 } from 'three';

export const strands = 12, tick = 1 / 240;
// Concave vase/inverted-trumpet profile matched to the 46 cm rim (hooks at r = 0.239 m):
// wide at rim hooks, rapid inward swoop along long white hanging loops to a pinched waist
// (~35% down), then a nearly vertical woven red skirt with a slightly relaxed bottom hem (~42.6 cm).
const profile = [
  [.239, 0],     // Ring 0: 12 pinned rim hooks (46 cm rim)
  [.155, .152],  // Ring 1: pinched waist (end of long white hanging loops, start of red weave)
  [.139, .242],  // Ring 2: upper red basket
  [.133, .332],  // Ring 3: lower red basket
  [.137, .426],  // Ring 4: bottom red U-loop nadirs (slightly relaxed)
];

export function createNetPhysics() {
  const rest = [];
  const lastRow = profile.length - 1;
  for (const [row, [r, drop]] of profile.entries()) {
    const s = row / lastRow;
    // Offset lower rings by half a strand (+15 deg) so the long top loops form clean V arches.
    const stagger = row > 0 ? Math.PI / strands : 0;
    for (let i = 0; i < strands; i++) {
      const base = i * 2 * Math.PI / strands + stagger;
      // Keep row 0 pinned cleanly to the 12 iron rim hooks; add organic outdoor irregularity below.
      const a = base + (row ? s * (.032 * Math.sin(3 * base + 1.4) + .022 * Math.cos(5 * base - .6)) : 0);
      const radius = r + (row ? (.0035 + .0055 * s) * Math.cos(2 * base - .7) + .004 * s * Math.sin(4 * base + 1.9) : 0);
      const sag = row ? (.0035 + .0075 * s) * Math.sin(2 * base + .8) + .005 * s * Math.sin(5 * base - 1.2) + .0035 * s * Math.cos(3 * base + .3) : 0;
      const y = 3.024 - drop - sag;
      rest.push(new Vector3(radius * Math.sin(a), y, radius * Math.cos(a)));
    }
  }
  const nodes = rest.map(p => p.clone()), previous = rest.map(p => p.clone());
  const links = [];
  function link(i, j, stiffness) {
    links.push({a:nodes[i], b:nodes[j], length:rest[i].distanceTo(rest[j]), stiffness, pinned:j < strands});
  }
  for (let i = strands; i < nodes.length; i++) {
    const row = Math.floor(i / strands);
    const col = i % strands;
    if (row === 1) {
      // Each waist knot hangs from two neighboring rim hooks via supple V loops.
      link(i, col, .14);
      link(i, (col + 1) % strands, .14);
    } else {
      link(i, i - strands, .22);
      // Very light diagonal bracing so the woven skirt stays soft and supple.
      link(i, (row - 1) * strands + (col + 1) % strands, .04);
      link(i, (row - 1) * strands + (col + strands - 1) % strands, .04);
    }
    link(i, row * strands + (col + 1) % strands, .30);
    // Keep the tube open when an oblique shot drags the far side away.
    if (col < strands / 2) link(i, i + strands / 2, .14);
  }

  const delta = new Vector3(), last = new Vector3(), travel = new Vector3();
  const seg = new Vector3(), toBall = new Vector3(), closest = new Vector3();
  let active = false, inside = false, elapsed = 0;
  function step(dt, center, radius) {
    const radialSq = center && center.x**2 + center.z**2;
    const near = center && center.y > 2.3 && center.y < 3.15 && radialSq < .58**2;
    if (!near) {
      inside = false;
      last.set(0,0,0);
      if (!active) return false;
    }
    // ball.update splits frames into 1/240 s steps and a shorter remainder.
    elapsed += dt;
    if (elapsed < tick) return false;
    elapsed -= tick;

    if (near) {
      travel.subVectors(center, last.y ? last : center);
      last.copy(center);
      if (center.y > 3.05 || center.y < 2.67) inside = false;
      else if (center.y > 2.98 && travel.y < 0 && radialSq < (radius + .015)**2) inside = true;
    }
    for (let i = strands; i < nodes.length; i++) {
      const p = nodes[i];
      delta.subVectors(p, previous[i]);
      // Carry the hem along an oblique shot before it can punch through the side.
      if (inside) {
        delta.x = .7 * delta.x + .4 * travel.x;
        delta.z = .7 * delta.z + .4 * travel.z;
      }
      previous[i].copy(p);
      p.addScaledVector(delta, .96).lerp(rest[i], .003);
      // A centred ball just clears the hem, but still pulls loose cords down.
      if (near && travel.y < 0) p.y += travel.y * Math.max(0, radius + .098 - p.distanceTo(center)) * 2.6;
    }
    for (let pass = 0; pass < 3; pass++) {
      for (const {a,b,length,stiffness,pinned} of links) {
        const d = delta.subVectors(b,a).length();
        if (!d) continue;
        delta.multiplyScalar((1-length/d) * stiffness);
        a.add(delta);
        if (!pinned) b.sub(delta);
      }
      for (let i = strands; i < nodes.length; i++) {
        const p = nodes[i];
        // Prevent the simplified chains from folding inside out on rebound.
        p.y = Math.min(p.y, nodes[i - strands].y - .042);
        if (near) {
          const d = delta.subVectors(p, center).length();
          const clearance = radius + (i < 2 * strands ? .035 : .025);
          if (!d) p.y -= clearance;
          else if (d < clearance) p.addScaledVector(delta, clearance / d - 1);

          // Collide against the long concave top hanging cords so outside grazes and swishes push smoothly.
          if (i < 2 * strands) {
            const col = i - strands;
            for (const h of [col, (col + 1) % strands]) {
              const hook = nodes[h];
              seg.subVectors(p, hook);
              const lenSq = seg.lengthSq();
              if (!lenSq) continue;
              toBall.subVectors(center, hook);
              const t = Math.max(.2, Math.min(.95, toBall.dot(seg) / lenSq));
              closest.copy(hook).addScaledVector(seg, t);
              const cd = delta.subVectors(closest, center).length();
              const cordClear = radius + .024;
              if (cd > 1e-5 && cd < cordClear) {
                p.addScaledVector(delta, ((cordClear - cd) / cd) * Math.min(1.05, .55 / t));
              }
            }
          }
        }
      }
    }

    const changed = active;
    active = nodes.some((p,i) => p.distanceToSquared(rest[i]) > 1e-6 || p.distanceToSquared(previous[i]) > 1e-8);
    if (!active) {
      elapsed = 0;
      for (let i = strands; i < nodes.length; i++) {
        nodes[i].copy(rest[i]);
        previous[i].copy(rest[i]);
      }
    }
    return active || changed;
  }
  return {nodes,rest,step};
}
