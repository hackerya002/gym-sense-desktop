import { arcOffset } from './score.js?v=67';
import { Octree } from 'three/addons/math/Octree.js';
import * as THREE from 'three';

const radius = 0.12, gravity = 9.81;
export const eyeHeight = 1.74; // Approximate eye level for a 1.85 m player.
export const maxHold = 2.4;
const rimInner = .23, tube = .01, rimCenter = rimInner + tube;
const hoop = new THREE.Vector3(0, 3.05, 0);
const board = new THREE.Box3(new THREE.Vector3(-0.9, 2.9, -0.425), new THREE.Vector3(0.9, 3.95, -0.375));
export function timingScale(position, missStreak) {
  if (missStreak) return 1.4;
  return arcOffset(position) > 0 ? 1.35 : 1.3;
}

function leather(mobile) {
  const w = mobile ? 1024 : 2048, h = w / 2;
  const pixels = new Uint8Array(w*h*4), height = new Uint8Array(w*h);
  const surface = new Uint8Array(w*h*2);
  const smooth = THREE.MathUtils.smoothstep;

  // Stamp rounded pebbles in staggered rows, correcting for latitude at the poles.
  let seed = 2006;
  const jitter = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296 - .5;
  for (let row = 0; row < 160; row++) {
    const y = (row+.5)*h/160;
    const scale = Math.sin(Math.PI*y/h);
    const count = Math.round(w*scale/7.4);
    for (let i = 0; i < count; i++) {
      const cx = (i + .5*(row%2) + .19*jitter())*w/count;
      const cy = y + 1.3*jitter(), size = 3.65 + .6*jitter();
      const peak = 40 + 12*jitter();
      for (let v = Math.max(0, Math.ceil(cy-size)); v < Math.min(h,cy+size); v++) {
        for (let u = Math.ceil(cx-size/scale); u < cx+size/scale; u++) {
          const dx = (u-cx)*scale, dy = v-cy;
          const dome = 1 - (dx*dx+dy*dy)/(size*size);
          const k = v*w + ((u+w)%w);
          if (dome > 0) height[k] = Math.max(height[k],peak*dome*(2-dome));
        }
      }
    }
  }
  const cos = new Float32Array(w), sin = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const lon = 2*Math.PI*(i+.5)/w;
    cos[i] = Math.cos(lon);
    sin[i] = Math.sin(lon);
  }
  for (let j = 0; j < h; j++) {
    const lat = Math.PI * ((j + 0.5) / h - 0.5);
    const y = Math.sin(lat), r = Math.cos(lat);
    for (let i = 0; i < w; i++) {
      const x = -r*cos[i], z = r*sin[i];
      // Cut the channels in sphere coordinates so they meet across the UV seam.
      const curve = Math.abs(x * x - y * y - 0.22 * z) / (2 * Math.sqrt(x*x+y*y) + 0.05);
      const d = Math.min(Math.abs(x), Math.abs(y), curve);
      const k = j*w+i;
      const panel = smooth(d,.019,.026);
      const bevel = smooth(d,.020,.035);
      const edge = 1-smooth(Math.abs(d-.025),.001,.006);
      const pebble = height[k]/46;
      const grain = 1 + .06*jitter() + panel*(pebble-.45)*.12;
      pixels[4*k] = (33 + 160*panel)*grain;
      pixels[4*k+1] = (26 + 61*panel)*grain;
      pixels[4*k+2] = (22 + 17*panel)*grain;
      pixels[4*k+3] = 255;

      height[k] = 192*bevel + height[k]*smooth(d,.029,.038);
      // Three.js reads ambient occlusion from red and roughness from green.
      surface[2*k] = 255 - 124*edge;
      surface[2*k+1] = 255*(.92 - panel*(.16+.065*pebble));
    }
  }
  // Bake slopes before mip filtering so highlights stay stable during the close-up.
  const normals = new Uint8Array(w*h*4);
  const texel = 2*Math.PI*radius/w;
  const slope = .0011 / (192 * 2 * texel); // 1.1 mm channel depth
  for (let j = 0; j < h; j++) {
    const scale = Math.max(.04,Math.sin(Math.PI*(j+.5)/h));
    for (let i = 0; i < w; i++) {
      const k = j*w+i;
      const dx = (height[i ? k-1 : k+w-1] - height[i+1<w ? k+1 : k-w+1])*slope/scale;
      const dy = (height[j ? k-w : k] - height[j+1<h ? k+w : k])*slope;
      const gain = 127/Math.sqrt(1+dx*dx+dy*dy);
      normals[4*k] = 128+dx*gain;
      normals[4*k+1] = 128+dy*gain;
      normals[4*k+2] = 128+gain;
      normals[4*k+3] = 255;
    }
  }
  function texture(data,format) {
    const map = new THREE.DataTexture(data,w,h,format);
    map.wrapS = THREE.RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  }
  const map = texture(pixels,THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  const detail = texture(surface,THREE.RGFormat);
  return new THREE.MeshStandardMaterial({
    map, normalMap:texture(normals,THREE.RGBAFormat),
    aoMap:detail, roughnessMap:detail, roughness:1
  });
}

// Keep the leather's normal and occlusion maps aligned with the illuminated channels.
function rooftopLeather(shader) {
  shader.vertexShader = 'varying vec3 ballPos;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nballPos = position;');
  shader.fragmentShader = 'varying vec3 ballPos;\n' + shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec3 p = normalize(ballPos);
    float curve = (p.x*p.x-p.y*p.y-.22*p.z)/(2.*length(p.xy)+.05);
    float d = min(min(abs(p.x),abs(p.y)),abs(curve));
    float aa = max(.001,fwidth(d)*.52);
    float panel = smoothstep(.023-aa,.023+aa,d);
    float amber = smoothstep(-aa,aa,-curve)*smoothstep(-aa,aa,p.x*p.y);
    vec3 hide = mix(vec3(.036,.048,.063),vec3(1.,.17,.006),amber);
    float ink = smoothstep(.04,.91,diffuseColor.b);
    float grain = clamp(diffuseColor.r*1.88,.71,1.2);
    diffuseColor.rgb = mix(vec3(.006,.008,.012),hide*grain,panel);
    // Thin gold piping on the dark panels.
    float piping = 1.-smoothstep(.004-aa,.004+aa,abs(d-.05));
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.91,.43,.055),piping*(1.-amber)*.76);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.94,.96,.87),ink);
    float filament = 1.-smoothstep(.008-aa,.008+aa,d);
    totalEmissiveRadiance += vec3(.055,1.02,1.72)*(filament+.22*exp(-d*41.));
    float face = max(0.,dot(normalize(vNormal),normalize(vViewPosition)));
    totalEmissiveRadiance += vec3(.38,.06,.002)*amber*panel*face+vec3(.28,.29,.25)*ink;
  `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor *= 1.-.24*panel;
  `);
}

export const softBoard = Object.freeze({ bounce: .56, spin: 25, friction: .16 });
export const originalBoard = Object.freeze({ bounce: .72, spin: 10, friction: 0 });

export function createBall(scene, sound = () => {}, settings = softBoard, mobile = false) {
  const shot = {};
  const slip = new THREE.Vector3(), torque = new THREE.Vector3();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), leather(mobile));
  mesh.visible = false;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);

  const p = mesh.position, v = new THREE.Vector3(), spin = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const push = new THREE.Vector3();
  let remaining = 0, scored = false, landed = false, launch = 0, bounces = 0;
  let rimCooldown = 0, frameCooldown = 0;
  const sphere = new THREE.Sphere(p, radius);
  let supports;
  function setSupports(group) {
    const next = [];
    group.updateMatrixWorld(true);
    group.traverse(part => {
      const name = part.material?.name;
      if (name === 'Goal steel' || name === 'Goal stone') {
        next.push({tree:new Octree().fromGraphNode(part), steel:name === 'Goal steel'});
      }
    });
    supports = next;
  }
  setSupports(scene);

  const baseMap = mesh.material.map;
  const campusLeather = mesh.material.onBeforeCompile;
  let rooftop = false;
  function setRooftop(enabled) {
    if (enabled === rooftop) return;
    setName(mesh.name,enabled);
    rooftop = enabled;
    mesh.material.onBeforeCompile = rooftop ? rooftopLeather : campusLeather;
    mesh.material.needsUpdate = true;
  }
  function setName(name, onRoof = rooftop) {
    const material = mesh.material;
    const map = name || onRoof ? printedMap(name,onRoof) : baseMap;
    if (material.map !== baseMap) material.map.dispose();
    material.map = map;
    mesh.name = name;
  }
  function printedMap(name, rooftop) {
    const {width, height, data} = baseMap.image;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(data.buffer), width, height), 0, 0);
    // Keep print coordinates in the original 768-wide design space.
    const scale = width/768;
    ctx.setTransform(scale,0,0,-scale,name ? width/2 : width*.20,height/2+44*scale);
    ctx.font = '39px Modeng, "Microsoft YaHei", sans-serif';
    const spacing = THREE.MathUtils.clamp(60 - 10 * [...name].length, 4, 36);
    ctx.letterSpacing = spacing + 'px';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rooftop ? '#fff' : '#050403';
    if (name) ctx.fillText(name,spacing/2,0,190 + spacing);
    else {
      // Match the two chevrons on the stand's upper pad.
      ctx.scale(.66,.66);
      ctx.fill(new Path2D('M-32 -19L0 -5L32 -19V-8L0 6L-32 -8Z M-20 3L0 12L20 3V9L0 18L-20 9Z'));
    }
    if (rooftop) {
      ctx.font = 'italic 900 16px Arial, sans-serif';
      ctx.letterSpacing = '2px';
      ctx.fillText('V / 04',name ? 1 : 106,name ? 75 : 123,68);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = baseMap.colorSpace;
    map.wrapS = baseMap.wrapS;
    map.flipY = baseMap.flipY;
    return map;
  }

  function hold(camera, seconds = 0) {
    if (remaining > 0 && !landed) return;
    remaining = 0;
    mesh.visible = !!camera;
    if (!camera) return;
    const t = THREE.MathUtils.clamp(seconds / maxHold, 0, 1);
    const pull = t * (2 - t);
    camera.localToWorld(p.set(0, -.125 - .035 * pull, -.84 + .41 * pull));
    if (mesh.name || rooftop) {
      mesh.lookAt(camera.position);
      if (mesh.name) mesh.rotateX(.36).rotateY(-Math.PI/2);
      else mesh.rotateZ(-.38).rotateY(.12);
    }
  }

  const horizontal = power => 1 + 3.6 * power;
  const vertical = power => 5.47 + 1.75 * power;

  function widenTiming(power, distance, rise, scale) {
    // Center the wider interval on the descending arc, without changing aim.
    let low = 0, high = maxHold;
    for (let i = 0; i < 15; i++) {
      const mid = (low+high)/2;
      const vy = vertical(mid);
      const disc = vy*vy - 2*gravity*rise;
      if (disc < 0 || horizontal(mid)*(vy + Math.sqrt(disc))/gravity < distance) low = mid;
      else high = mid;
    }
    const error = power - high;
    // Fade out before the usual bank-shot range.
    const weight = 1 - THREE.MathUtils.smoothstep(Math.abs(error),.03,.075);
    return power - error * (1 - 1/scale) * weight;
  }

  function shoot(camera, seconds, power = THREE.MathUtils.clamp(seconds, 0, maxHold)) {
    if (remaining > 0) return;
    hold(camera, seconds);
    // Extend to the original release point over the first 90 ms of flight.
    camera.localToWorld(push.set(0, -.285, -.84)).sub(p);
    launch = 0;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const forward = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    v.copy(forward).multiplyScalar(horizontal(power));
    v.y = vertical(power);
    Object.assign(shot, settings);
    spin.set(-forward.z, 0, forward.x).multiplyScalar(shot.spin);
    remaining = 2 * v.y / gravity + 2.2;
    landed = false;
    scored = false;
    bounces = 0;
    rimCooldown = frameCooldown = 0;
  }

  function rebound(clearance, restitution) {
    const depth = clearance - normal.length();
    if (depth <= 0) return;
    return reflect(normal.normalize(), depth, restitution);
  }

  function reflect(normal, depth, restitution) {
    p.addScaledVector(normal, depth);
    const approach = v.dot(normal);
    if (approach < 0) {
      v.addScaledVector(normal, -(1 + restitution) * approach);
      return -approach;
    }
  }

  function update(dt, emit = sound, onStep) {
    if (remaining <= 0) return false;
    let hit = false;
    while (dt > 0 && remaining > 0) {
      const step = Math.min(dt, 1 / 240);
      dt -= step;
      remaining -= step;
      rimCooldown -= step;
      frameCooldown -= step;
      const previousY = p.y;
      if (launch < .09) {
        const next = launch + step;
        p.addScaledVector(push, THREE.MathUtils.smoothstep(next,0,.09) - THREE.MathUtils.smoothstep(launch,0,.09));
        launch = next;
      }
      p.addScaledVector(v, step);
      p.y -= 0.5 * gravity * step * step;
      v.y -= gravity * step;
      const speed = spin.length();
      if (speed) mesh.rotateOnWorldAxis(normal.copy(spin).divideScalar(speed), speed * step);

      board.clampPoint(p, normal);
      normal.subVectors(p, normal);
      const boardHit = rebound(radius, shot.bounce);
      if (boardHit > 0) {
        // Tangential impulse at the contact point, with shell inertia I = 2mr²/3.
        slip.crossVectors(spin,normal).multiplyScalar(-radius).add(v);
        slip.addScaledVector(normal,-slip.dot(normal));
        const limit = shot.friction * (1 + shot.bounce) * boardHit;
        slip.multiplyScalar(-.4).clampLength(0,limit);
        v.add(slip);
        spin.addScaledVector(torque.crossVectors(normal,slip),-1.5/radius);
        emit('board', THREE.MathUtils.clamp(boardHit/6, .2, 1));
      }
      for (const {tree, steel} of supports) {
        const contact = tree.sphereIntersect(sphere);
        if (!contact) continue;
        const impact = reflect(contact.normal, contact.depth, .65);
        if (steel && impact > .15 && frameCooldown <= 0) {
          emit('frame', THREE.MathUtils.clamp(impact/6, .2, 1));
          frameCooldown = .12;
        }
      }
      const radial = Math.hypot(p.x, p.z);
      if (Math.abs(radial - rimCenter) < radius + tube) {
        const f = 1 - rimCenter / radial;
        normal.set(p.x * f, p.y - hoop.y, p.z * f);
        const impact = rebound(radius + tube, 0.55);
        if (impact > 0 && rimCooldown <= 0) {
          emit('rim', THREE.MathUtils.clamp(impact/6, .25, 1));
          rimCooldown = .07;
        }
      }
      if (!landed && !scored && previousY > hoop.y && p.y <= hoop.y && radial <= rimInner - radius) {
        hit = scored = true;
        emit('coin', .72);
      }
      if (p.y < radius) {
        landed = true;
        bounces++;
        if (v.y < -.5) emit('bounce', Math.min(1,-v.y/9));
        p.y = radius;
        v.set(v.x * 0.83, -v.y * 0.74, v.z * 0.83);
        if (bounces === 1) {
          // Always allow a full second bounce plus a short follow-through hop.
          remaining = Math.max(remaining, 2 * v.y / gravity + .65);
        } else if (bounces === 2) {
          remaining = Math.min(remaining, Math.max(.55, 2 * v.y / gravity * .65));
        }
      }
      onStep?.(step, p, radius);
      if (p.x < -9.3 || p.x > 11.5 || p.z < -7.8 || p.z > 17.8) remaining = 0;
    }
    mesh.visible = remaining > 0;
    return hit;
  }

  // Evaluate at the same 240 Hz as playback, without emitting events.
  function forecast(camera, seconds, power) {
    const rotation = mesh.quaternion.clone();
    shoot(camera, seconds, power);
    let ticks = 0;
    let bank = false;
    const track = name => { if (name === 'board') bank = true; };
    while (remaining > 0 && !landed && !scored) {
      update(1/240, track);
      ticks++;
    }
    const result = {time: scored ? ticks/240 : 0, bank};
    remaining = 0;
    mesh.quaternion.copy(rotation);
    return result;
  }

  function predict(camera, seconds, scale = 1) {
    const power = THREE.MathUtils.clamp(seconds,0,maxHold);
    const result = forecast(camera,seconds,power);
    if (scale > 1 && !result.time) {
      // Keep existing makes, including rim and board bounces, exactly as thrown.
      const release = camera.localToWorld(new THREE.Vector3(0,-.285,-.84));
      // Preserve ordinary rim-ins before trying the wider streak correction.
      const normal = timingScale(camera.position,false);
      for (const margin of (scale > normal ? [normal,scale] : [scale])) {
        const adjusted = widenTiming(power,Math.hypot(release.x,release.z),hoop.y-release.y,margin);
        if (adjusted === power) break;
        const corrected = forecast(camera,seconds,adjusted);
        if (corrected.time) {
          shoot(camera,seconds,adjusted);
          return corrected;
        }
      }
    }
    shoot(camera,seconds,power);
    return result;
  }

  return { setSupports, setName, setRooftop, hold, shoot, predict, position:p, update, get active() { return remaining > 0; },
    get ready() { return remaining <= 0 || landed; } };
}
