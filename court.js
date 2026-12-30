import { moon, showReport } from './report.js?v=67';
import { wallPaint } from './wall-paint.js?v=13';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { createBall, eyeHeight, timingScale, maxHold, originalBoard, softBoard } from './ball.js?v=67';
import { createNet } from './net.js?v=45';
import { setupScore, arcRadius, arcOffset } from './score.js?v=67';
import { setupCombo } from './combo.js?v=67';

const mobile = document.documentElement.classList.contains('mobile');
const canvas = document.querySelector('canvas');
const button = document.querySelector('#shoot');
const status = document.querySelector('output');
const clamp = THREE.MathUtils.clamp;

function setupTuning() {
  const panel = document.querySelector('#tuning');
  const inputs = [...panel.querySelectorAll('input')];
  const presets = {stock:originalBoard, soft:softBoard};
  const key = 'court.bank.v1';
  const current = {};
  function refresh() {
    for (const input of inputs) {
      current[input.name] = input.valueAsNumber;
      input.previousElementSibling.textContent = input.name === 'spin' ?
        input.value + ' rad/s' : input.valueAsNumber.toFixed(2);
    }
    for (const [id, preset] of Object.entries(presets)) {
      const selected = inputs.every(i => current[i.name] === preset[i.name]);
      panel.querySelector('#'+id).setAttribute('aria-pressed',String(selected));
    }
    try { localStorage.setItem(key,JSON.stringify(current)); }
    catch { panel.querySelector('footer').textContent = '当前浏览器无法保存参数，本次练习仍可使用。'; }
  }
  function apply(values) {
    for (const input of inputs) {
      const value = values?.[input.name];
      input.value = Number.isFinite(value) ? value : presets.soft[input.name];
    }
    refresh();
  }
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  apply(saved);
  panel.oninput = refresh;
  for (const [id, preset] of Object.entries(presets)) {
    panel.querySelector('#'+id).onclick = () => apply(preset);
  }
  panel.hidden = false;
  return current;
}

async function start() {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
  const gl = renderer.getContext();
  let msaa, output;
  // Canvas MSAA is browser-selected. Both offscreen attachments must support 8 samples.
  if (mobile && gl.getParameter(gl.SAMPLES) < 8 && gl.getParameter(gl.MAX_SAMPLES) >= 8 &&
      (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')) &&
      [gl.RGBA16F, gl.DEPTH_COMPONENT24].every(format =>
        gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.includes(8))) {
    const { OutputPass } = await import('three/addons/postprocessing/OutputPass.js');
    msaa = new THREE.WebGLRenderTarget(1, 1, { samples:8, type:THREE.HalfFloatType, resolveDepthBuffer:false });
    output = new OutputPass();
    output.renderToScreen = true;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.AgXToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(49, 1, .035, 100);
  camera.rotation.order = 'YXZ';
  const tex = new THREE.TextureLoader();
  const [model, sky, lit, unlit] = await Promise.all([
    new GLTFLoader().loadAsync('./assets/quick/court.glb?v=36'),
    new HDRLoader().loadAsync('./assets/quick/sky.hdr?v=20'),
    tex.loadAsync('./assets/quick/indirect.webp?v=20'),
    tex.loadAsync('./assets/quick/sky-only.webp?v=20'),
  ]);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.backgroundIntensity = 1.35;
  scene.add(model.scene);
  for (const map of [lit, unlit]) {
    map.flipY = false;
    map.channel = 1;
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
  }
  const arcGlow = {value:0};
  const materials = new Set();
  const paint = new THREE.CanvasTexture();
  paint.colorSpace = THREE.SRGBColorSpace;
  paint.anisotropy = Math.min(mobile ? 4 : 8,renderer.capabilities.getMaxAnisotropy());
  model.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    if (m.name === 'Goal frayed string') { mesh.visible = false; return; }
    mesh.castShadow = m.name !== 'court';
    mesh.receiveShadow = true;
    m.side = THREE.FrontSide;
    if (m.name === 'court') {
      m.onBeforeCompile = shader => {
        shader.uniforms.arcGlow = arcGlow;
        shader.vertexShader = 'varying vec2 courtXZ;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\ncourtXZ = (modelMatrix * vec4(transformed,1.)).xz;');
        shader.fragmentShader = 'varying vec2 courtXZ; uniform float arcGlow;\n' +
          shader.fragmentShader.replace('#include <opaque_fragment>', `
            // Five-centimetre paint sits inside the scoring boundary.
            float d = abs(length(vec2(courtXZ.x,max(0.,courtXZ.y))) - (${arcRadius} - .025));
            float aa = max(.002, .5*fwidth(d));
            float stripe = 1. - smoothstep(.025-aa,.025+aa,d);
            float halo = exp(-d*d*120.);
            float baseline = smoothstep(-1.60,-1.55,courtXZ.y);
            outgoingLight += vec3(.38, 1., .68) * (stripe*3.4 + halo*.85) * arcGlow * baseline;
            #include <opaque_fragment>
          `);
      };
    }
    if (m.name === 'wall') {
      m.shadowSide = THREE.DoubleSide;
      if (m.normalScale) m.normalScale.set(0.68, 0.68);
      m.onBeforeCompile = shader => {
        shader.uniforms.wallPaint = {value:paint};
        shader.vertexShader = shader.vertexShader.replace('#include <common>',
          '#include <common>\nvarying vec3 wallPosition;').replace('#include <begin_vertex>',
          '#include <begin_vertex>\nwallPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>',
            '#include <common>\nvarying vec3 wallPosition;\nuniform sampler2D wallPaint;')
          .replace('#include <map_fragment>', `
            #include <map_fragment>
            float wallPaintCov = 0.0;
            float wallPaintDirt = 0.0;
            vec2 wallPaintAtlasUv = vec2(-1.0);
            vec3 wallRawBase = diffuseColor.rgb;
            if (abs(wallPosition.z + 7.8) < .015 &&
                wallPosition.y > .22 && wallPosition.y < 2.18) {
              // Three consecutive back-wall concrete bays: Panels 2, 3, 4 (pitch 21.2/7 m).
              float relX = wallPosition.x + 3.22;
              float pitch = 3.0285714;
              float bay = floor(relX / pitch);
              float localX = relX - bay * pitch;
              if (bay >= 0.0 && bay < 3.0 && localX > 0.0 && localX < 2.58) {
                vec2 localUv = vec2(localX / 2.58, (wallPosition.y - .22) / 1.96);
                wallPaintAtlasUv = vec2((bay + localUv.x) / 3.0, localUv.y);
                vec4 paintSample = texture2D(wallPaint, wallPaintAtlasUv);
                if (paintSample.a > 0.01) {
                  float wallLuma = dot(wallRawBase, vec3(0.299, 0.587, 0.114));
                  // Concrete deep pits & formwork seams break through thin outdoor paint.
                  float pitSurvival = smoothstep(0.08, 0.23, wallLuma);
                  wallPaintCov = clamp(paintSample.a * mix(0.28, 1.0, pitSurvival), 0.0, 1.0);
                  // True multiply-style modulation so concrete pores & grain bleed through.
                  vec3 concreteMod = clamp(wallRawBase / 0.34, 0.20, 1.28);
                  vec3 painted = paintSample.rgb * 0.38 * concreteMod;
                  // Overlay real wall stains + continuous vertical rainwater streaks from the wall cap.
                  float wallGrime = smoothstep(0.22, 0.05, wallLuma);
                  float capStain = 1.0 - smoothstep(0.05, 0.26,
                    dot(texture2D(map, vec2(vMapUv.x, 0.965)).rgb, vec3(0.299, 0.587, 0.114)));
                  float topRunoff = smoothstep(0.95, 2.22, wallPosition.y) * capStain;
                  float botDust = smoothstep(0.52, 0.22, wallPosition.y) * 0.22;
                  wallPaintDirt = clamp(wallGrime * 0.58 + topRunoff * 0.72 + botDust, 0.0, 0.84);
                  painted = mix(painted, wallRawBase * 0.68, wallPaintDirt);
                  diffuseColor.rgb = mix(wallRawBase, painted, wallPaintCov);
                }
              }
            }
          `)
          .replace('#include <roughnessmap_fragment>', `
            #include <roughnessmap_fragment>
            // Intact dried outdoor paint has slightly lower roughness than matte cement,
            // returning to chalky matte where weathered or dust-covered.
            if (wallPaintCov > 0.01) {
              float paintRough = mix(0.68, 0.91, wallPaintDirt);
              roughnessFactor = mix(roughnessFactor, paintRough, wallPaintCov * 0.85);
            }
          `)
          .replace('#include <normal_fragment_maps>', `
            #include <normal_fragment_maps>
            // Reinforce concrete pores, formwork lines & chipped paint edge micro-relief.
            #ifdef USE_MAP
            if (wallPaintCov > 0.01) {
              float hC = dot(wallRawBase, vec3(0.299, 0.587, 0.114));
              float hX = dot(texture2D(map, vMapUv + vec2(0.0005, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
              float hY = dot(texture2D(map, vMapUv + vec2(0.0, 0.0020)).rgb, vec3(0.299, 0.587, 0.114));
              float pX = texture2D(wallPaint, wallPaintAtlasUv + vec2(0.0005, 0.0)).a;
              float pY = texture2D(wallPaint, wallPaintAtlasUv + vec2(0.0, 0.0018)).a;
              vec3 viewT = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
              vec3 viewB = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
              float gx = (hX - hC) * 4.2 + (pX - wallPaintCov) * 0.18;
              float gy = (hY - hC) * 4.2 + (pY - wallPaintCov) * 0.18;
              normal = normalize(normal - (gx * viewT + gy * viewB) * wallPaintCov);
            }
            #endif
          `);
      };
    }
    materials.add(m);
    if (m.map) m.map.anisotropy = Math.min(mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    m.lightMap = lit;
    m.lightMapIntensity = 1.5 * Math.PI;
    m.envMap = sky;
    m.envMapIntensity = .09;
  });

  const sun = new THREE.DirectionalLight(new THREE.Color(1,.758,.52), 7.2);
  sun.target.position.set(1,0,5);
  sun.position.set(7.70,3.14,5.59).multiplyScalar(3).add(sun.target.position);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left:-17, right:17, bottom:-8, top:11, near:5, far:54});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(mobile ? 2048 : 4096, mobile ? 1024 : 2048);
  sun.shadow.normalBias = .009;
  sun.shadow.bias = -.00007;
  sun.shadow.radius = 1.55;
  scene.add(sun, sun.target);
  scene.environment = sky;
  scene.environmentIntensity = 1.1;
  let audio, samples;
  const clips = {
    tutorialMiss: {url:'./assets/tutorial-miss.m4a?v=63', label:'引导'},
    comboPraise: {url:'./assets/combo-praise.m4a?v=64', label:'连击'},
  };
  const recording = fetch('./assets/court.mp3?v=36').then(r => r.arrayBuffer()).catch(() => null);
  function enableAudio() {
    if (!window.AudioContext) return;
    if (!audio) {
      try { audio = new AudioContext(); }
      catch (error) { console.warn('音效不可用',error); return; }
      recording.then(data => audio.decodeAudioData(data))
        .then(buffer => samples = buffer).catch(() => info('音效加载失败'));
      for (const clip of Object.values(clips)) {
        if (clip === clips.tutorialMiss && arcUnlocked) continue;
        fetch(clip.url)
          .then(r => { if (!r.ok) throw new Error(r.statusText); return r.arrayBuffer(); })
          .then(data => audio.decodeAudioData(data))
          .then(buffer => clip.buffer = buffer).catch(() => info(clip.label+'音效加载失败'));
      }
    }
    if (audio.state === 'suspended') audio.resume().catch(error=>console.warn('音效暂停',error));
  }
  function playSound(name, volume, delay = 0) {
    const clip = clips[name];
    const buffer = clip ? clip.buffer : samples;
    if (!audio || !buffer) return;
    const sound = audio.createBufferSource();
    const gain = audio.createGain();
    sound.buffer = buffer;
    gain.gain.value = volume;
    if (['bounce','rim','board','frame'].includes(name)) sound.playbackRate.value = .94 + .1 * volume;
    sound.connect(gain).connect(audio.destination);
    if (clip) sound.start(audio.currentTime + delay);
    else sound.start(audio.currentTime + delay, {bounce:0,rim:1,coin:2,board:3,frame:4,two:5,good:6,three:7,miss:8}[name], name === 'miss' ? 2 : 1);
    return sound;
  }
  function playComboBreak() {
    const crack = playSound('frame', .72);
    if (!crack) return;
    crack.playbackRate.setValueAtTime(1.35, audio.currentTime);
    crack.playbackRate.exponentialRampToValueAtTime(.55, audio.currentTime + .32);
    playSound('board', .85, .09);
  }
  const missChance = .10 + Math.random() * .10;
  const params = new URLSearchParams(location.search);
  const tuning = params.has('bank');
  const previewRoof = !tuning && ['127.0.0.1','localhost'].includes(location.hostname) && params.get('roof') === '1';
  const previewHero = previewRoof && params.get('hero') === '1';
  const board = tuning ? setupTuning() : softBoard;
  const ball = createBall(scene, playSound, board, mobile);
  const net = createNet(scene, mobile);
  const crescent = new THREE.Sprite(new THREE.SpriteMaterial({
    map:new THREE.CanvasTexture(moon), toneMapped:false, depthWrite:false
  }));
  crescent.material.map.colorSpace = THREE.SRGBColorSpace;
  crescent.scale.setScalar(6);
  crescent.position.set(42,15,-32);
  scene.add(crescent);
  const cloudUniforms = { uTime: { value: 0 } };
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(38, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      toneMapped: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vDir;
        float hash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < ${mobile ? 3 : 5}; i++) {
            v += a * noise(p);
            p = rot * p * 2.04 + vec2(17.1, 31.7);
            a *= 0.5;
          }
          return v;
        }
        float cloudField(vec2 q, float t) {
          vec2 warp = vec2(
            fbm(q * 0.72 + vec2(-t * 0.004, 1.7)),
            fbm(q * 0.72 + vec2(4.9, -t * 0.003))
          );
          vec2 warped = q + (warp - 0.5) * vec2(1.05, 0.75);
          float broad = fbm(warped * 1.05);
          float streak = fbm(warped * vec2(2.1, 3.9) + vec2(-t * 0.007, 2.3));
          float fine = noise(warped * vec2(5.2, 8.6) + vec2(-t * 0.011, 0.9));
          float d = broad * 0.60 + streak * 0.30 + fine * 0.10;
          return smoothstep(0.47, 0.74, d) * smoothstep(0.37, 0.65, broad);
        }
        void main() {
          vec3 d = normalize(vDir);
          if (d.y < 0.03) discard;
          vec2 proj = d.xz / (d.y + 0.23);
          // Align wind stream gently across the afternoon sky for silky flowing clouds.
          vec2 windAxis = vec2(0.81, 0.58);
          vec2 crossAxis = vec2(-0.58, 0.81);
          vec2 q = vec2(dot(proj, windAxis) * 0.30 - uTime * 0.032, dot(proj, crossAxis) * 1.32);
          q += vec2(2.05, 0.18);
          float wisps = cloudField(q, uTime);
          float horizon = smoothstep(0.06, 0.22, d.y);
          float alpha = wisps * horizon * 0.82;
          if (alpha < 0.003) discard;
          vec3 sunDir = normalize(vec3(7.70, 3.14, 5.59));
          vec2 sunStep = vec2(dot(sunDir.xz, windAxis) * 0.045, dot(sunDir.xz, crossAxis) * 0.075);
          float towardSun = ${mobile ? 'wisps' : 'cloudField(q + sunStep, uTime)'};
          float rimLight = clamp(0.58 + (wisps - towardSun) * 2.2, 0.0, 1.0);
          float sunGlow = pow(max(0.0, dot(d, sunDir)), 3.0);
          vec3 shadowCol = vec3(0.75, 0.80, 0.88);
          vec3 litCol = vec3(0.99, 0.96, 0.91);
          vec3 warmCol = vec3(1.00, 0.90, 0.78);
          vec3 color = mix(shadowCol, litCol, rimLight);
          color = mix(color, warmCol, sunGlow * 0.45);
          gl_FragColor = vec4(color, alpha);
        }
      `,
    })
  );
  clouds.frustumCulled = false;
  scene.add(clouds);
  const dialog = document.querySelector('dialog');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const combo = setupCombo(canvas,reduced,playComboBreak);
  let timer;
  const score = setupScore({
    info, onClear:combo.reset,
    key:tuning ? 'court.practice.v1' : previewRoof ? 'court.preview.v1' : 'court.score.v1',
    report(stats) {
      stopInput();
      if (onRoof) renderCourt(camera);
      showReport(stats, names.venue || (onRoof ? '云端天台 2077' : 'COURTSIDE'), names.rename || '01',
        onRoof ? null : names.venue ? paint.image : wallPaint('2006'), onRoof ? canvas : null);
    }
  });
  const sparks = new THREE.Group();
  sparks.position.set(0,3.05,0);
  const spark = new THREE.Mesh(new THREE.SphereGeometry(.023,6,4),
    new THREE.MeshBasicMaterial({color:0xffd677,transparent:true,depthWrite:false,toneMapped:false}));
  for (let i=0;i<24;i++) sparks.add(spark.clone());
  sparks.visible = false;
  scene.add(sparks);
  let flash = 0;
  const heroChance = .20;
  const closeup = camera.clone();
  const behind = new THREE.Vector3(), side = new THREE.Vector3(), focus = new THREE.Vector3();
  let ticks, hitTime, hero, skipped, pause;

  let angle, bank;
  function chooseAngle() {
    const allowed = bank ? ['A','B','C','D','E'] : ['A','B','D','E'];
    const choices = allowed.filter(id => id !== angle);
    return choices[Math.floor(Math.random()*choices.length)];
  }

  function heroCamera(left) {
    const p = ball.position, rim = sparks.position;
    const t = THREE.MathUtils.smoothstep(.56-left,0,.58);
    const sign = behind.x > 0 ? -1 : 1;
    if (angle === 'B') {
      // Low angle from just outside the falling ball's path.
      closeup.position.set(sign*.55,2.04+.22*t,-.23);
      focus.copy(p).lerp(rim,.36);
    } else if (angle === 'C') {
      // Dolly alongside the board to keep both the impact and the drop in view.
      closeup.position.set(sign*(1.65-.68*t),3.84-.40*t,.38+Math.max(0,p.z)*.6);
      focus.copy(p).lerp(rim,.18);
    } else if (angle === 'D') {
      const arc = .12+1.64*t;
      closeup.position.copy(p).addScaledVector(behind,.9*Math.cos(arc)).addScaledVector(side,.9*Math.sin(arc));
      closeup.position.z = Math.max(.16,closeup.position.z);
      closeup.position.y += .13+.55*t;
      focus.copy(p).lerp(rim,.08);
    } else if (angle === 'E') {
      // Fixed between the back of the rim and the opaque wooden board.
      closeup.position.set(sign*(bank ? .92 : .54),3.12,-.31);
      focus.copy(rim).addScaledVector(behind,bank ? .42 : .62);
      focus.y += bank ? .48 : .32;
    } else if (left > .18) {
      // Track just off the shooting shoulder, then cut above the front of the rim.
      const t = THREE.MathUtils.smoothstep(.56-left,0,.38);
      closeup.position.copy(p).addScaledVector(behind,.84-.19*t).addScaledVector(side,.32+.13*t);
      closeup.position.y += .26+.24*t;
      focus.copy(p).lerp(sparks.position,.14);
    } else {
      const t = THREE.MathUtils.smoothstep(.18-left,0,.22);
      closeup.position.set(1.04-.43*t,4.58-.54*t,.96-.32*t);
      focus.copy(sparks.position).lerp(p,.53);
    }
    closeup.lookAt(focus);
    return closeup;
  }

  function advance(dt) {
    const left = hitTime - elapsed;
    hero = hitTime > 0 && !skipped && left <= .56 && left > -.24 && !ball.ready;
    document.body.classList.toggle('hero',hero);
    if (hero) {
      if (left > .18) dt *= .37;
      else if (left > .035) dt *= .18;
      else if (pause > 0) {
        pause -= dt;
        return false;
      } else dt *= 1.25;
    }
    elapsed += dt;
    let hit = false;
    while (ticks < Math.floor(elapsed*240)) {
      ticks++;
      if (ball.update(1/240, undefined, net.step)) hit = true;
    }
    return hit;
  }

  const keys = new Set();
  let yaw, pitch, bounce = true, dirty = true, elapsed = 0;

  function info(text, duration = 1100) {
    clearTimeout(timer);
    status.textContent = text;
    timer = setTimeout(() => status.textContent = '', duration);
  }

  const skin = document.querySelector('#skin');
  const unlockNotice = document.querySelector('#roof-unlock');
  const enterRoof = document.querySelector('#roof-enter');
  document.querySelector('#roof-later').onclick = () => { unlockNotice.hidden = true; };
  enterRoof.onclick = () => { unlockNotice.hidden = true; switchCourt(true); };
  const skinKey = 'court.rooftop.v1';
  const names = {};
  let roof, onRoof = false, selected, upgraded = false;
  try { selected = localStorage.getItem(skinKey); } catch {}
  let unlocked = previewRoof || selected === 'roof' || selected === 'campus';
  const arcKey = 'court.arc.v1';
  let arcUnlocked = tuning || unlocked;
  try { arcUnlocked ||= localStorage.getItem(arcKey) === '1'; } catch {}
  function unlockArc() {
    if (arcUnlocked || score.hits < 3) return false;
    arcUnlocked = true;
    try { localStorage.setItem(arcKey,'1'); } catch {}
    return true;
  }
  unlockArc();
  function saveSkin() {
    if (previewRoof || tuning) return;
    try { localStorage.setItem(skinKey,onRoof ? 'roof' : 'campus'); }
    catch { info('球场选择仅本次有效'); }
  }
  function unlock() {
    if (unlocked || tuning || score.threes < 10) return false;
    unlocked = true;
    skin.removeAttribute('data-locked');
    skin.title = '切换到云端天台';
    saveSkin();
    return true;
  }
  skin.hidden = tuning;
  if (unlocked) skin.title = '切换到云端天台';
  else if (!unlock()) skin.setAttribute('data-locked','');
  let change;
  function finishChange() {
    if (!change) return;
    change.dispose();
    change = null;
    document.body.classList.remove('changing-court');
    skin.disabled = false;
    dirty = true;
  }
  async function switchCourt(animate = false) {
    if (skin.disabled) return;
    if (!arcUnlocked) return info('累计投中 3 球解锁三分线，再投中 10 个三分球解锁天台',4200);
    if (!unlocked) return info('投中 10 个三分球，解锁云端天台',3200);
    if (!ball.ready) return info('等球落地后再换场');
    const target = !onRoof;
    let applying = false;
    skin.disabled = true;
    try {
      if (animate) enableAudio();
      if (!roof) {
        skin.textContent = '加载天台…';
        const {createRooftop} = await import('./rooftop.js?v=67');
        const loaded = await createRooftop(renderer,arcGlow,mobile);
        loaded.root.visible = false;
        loaded.setName(names.venue);
        scene.add(loaded.root);
        roof = loaded;
      }
      if (!ball.ready) return info('等球落地后再换场');
      if (dialog.open || charge) return;
      stopInput();
      if (animate && !reduced.matches && !document.hidden) {
        renderCourt(camera);
        change = roof.captureCourt(renderer,camera,sparks.position,target);
        document.body.classList.add('changing-court');
      }
      applying = true;
      roof.applyCourt(target,model.scene,ball,net);
      ball.hold(null);
      onRoof = target;
      unlockNotice.hidden = true;
      sun.visible = clouds.visible = crescent.visible = !onRoof;
      document.body.classList.toggle('rooftop',onRoof);
      resize();
      reset();
      scene.environment = onRoof ? roof.environment : scene.background;
      scene.environmentIntensity = onRoof ? .80 : 1.1;
      renderer.shadowMap.needsUpdate = dirty = true;
      document.title = onRoof ? '放学以后 · 2077' : '再投一个就走 · 2006';
      saveSkin();
      if (animate && audio && !document.hidden) {
        try { roof.courtSweep(audio,onRoof); }
        catch (error) { console.warn('换场音效不可用',error); }
      }
      if (!onRoof && !upgraded) upgradeCampus();
    } catch (error) {
      finishChange();
      if (applying) {
        onRoof = !target;
        sun.visible = clouds.visible = crescent.visible = !onRoof;
        document.body.classList.toggle('rooftop',onRoof);
        try { roof.applyCourt(onRoof,model.scene,ball,net); }
        catch (restoreError) { console.warn('恢复球场失败',restoreError); }
        dirty = true;
      }
      const message = !roof ? '天台加载失败' : target ? '切换到天台失败' : '切回校园失败';
      console.warn(message,error);
      info(message+'，请重试',3200);
    } finally {
      skin.textContent = onRoof ? '回到校园' : '云端天台';
      skin.title = onRoof ? '切换到校园球场' : '切换到云端天台';
      skin.disabled = !!change;
    }
  }
  skin.onclick = () => switchCourt(true);
  reduced.addEventListener('change',finishChange);
  const font = document.fonts.load('16px Modeng').catch(() => info('上海摩登体加载失败，使用系统字体'));
  for (const [id,nameKey,label] of [['rename','court.ballName','球'],['venue','court.venue','球场']]) {
    const key = previewRoof ? 'court.preview.'+id : nameKey;
    const control = document.getElementById(id);
    const caption = control.querySelector('span');
    const defaultCaption = caption.textContent;
    function applyName() {
      caption.textContent = names[id] || defaultCaption;
      caption.classList.toggle('saved-name',Boolean(names[id]));
      control.title = names[id] || '';
      if (id === 'rename') ball.setName(names[id]);
      else {
        roof?.setName(names[id]);
        paint.image = wallPaint(names[id]);
        paint.needsUpdate = true;
      }
    }
    try { names[id] = localStorage.getItem(key) || ''; }
    catch { info('无法读取名称'); }
    applyName();
    font.then(() => {
      if (names[id]) { applyName(); dirty = true; }
    });
    control.onclick = () => {
      const value = prompt('为'+label+'命名（留空清除）',names[id] || '');
      if (value === null) return;
      names[id] = value.trim();
      applyName();
      dirty = true;
      if (names[id]) dispatchEvent(new CustomEvent('court-stat',{detail:id === 'rename' ? 'balls' : 'venues'}));
      info(names[id] ? (id === 'rename' ? '球名已印好，按住 F 查看' : onRoof ? '球场名已显示在天台护栏上' : '球场名已喷在篮架后方的墙上') : '名称已清除');
      try {
        if (names[id]) localStorage.setItem(key,names[id]);
        else localStorage.removeItem(key);
      } catch { info('名称仅本次有效'); }
    };
  }

  function keepInsideArc() {
    if (arcUnlocked) return;
    const p = camera.position;
    const radius = arcRadius - .15;
    const distance = Math.hypot(p.x,Math.max(0,p.z));
    if (distance <= radius) return;
    p.x *= radius/distance;
    if (p.z > 0) p.z *= radius/distance;
  }
  function view(pos, target) {
    camera.position.set(...pos);
    keepInsideArc();
    camera.lookAt(...target);
    yaw = camera.rotation.y;
    pitch = camera.rotation.x;
    dirty = true;
  }
  function reset() {
    if (previewHero) return view([0,eyeHeight,6.7], [0,2.03,0]);
    // Same shot distance, a more frontal view to frame the rooftop skyline.
    view(onRoof ? [-2.04,eyeHeight,4.80] : [-3.05,eyeHeight,4.23], [0,2.04,0]);
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight;
    if (mobile) camera.fov = clamp(49 / Math.sqrt(camera.aspect), 49, onRoof ? 74 : 64);
    camera.updateProjectionMatrix();
    closeup.aspect = camera.aspect;
    closeup.fov = angle === 'E' ? 64 : camera.fov;
    closeup.updateProjectionMatrix();
    const limit = mobile ? Math.min(1.5, Math.sqrt(850000/(innerWidth*innerHeight))) : 1.75;
    if (mobile) {
      renderer.setDrawingBufferSize(innerWidth,innerHeight,Math.min(devicePixelRatio,limit));
      msaa?.setSize(canvas.width, canvas.height);
    } else {
      renderer.setPixelRatio(Math.min(devicePixelRatio,limit));
      renderer.setSize(innerWidth,innerHeight);
    }
    dirty = true;
  }
  resize();
  reset();
  window.addEventListener('resize',resize);

  const lesson = document.querySelector('#lesson');
  const arrow = document.querySelector('#direction');
  const needle = document.querySelector('#strength i');
  const rimScreen = new THREE.Vector3();
  const shotScreen = new THREE.Vector3();
  function screenPoint(x,y,z,viewCamera) {
    shotScreen.set(x,y,z).project(viewCamera);
    if (Math.abs(shotScreen.z) > 1) return null;
    return {x:(shotScreen.x+1)*innerWidth/2, y:(1-shotScreen.y)*innerHeight/2};
  }
  const onScreen = point => point && point.x >= 0 && point.x <= innerWidth && point.y >= 0 && point.y <= innerHeight;
  const lessonKey = 'court.firstShot.v1';
  let guiding = !arcUnlocked && !score.hasShots, guidedFlight = false;
  try {
    if (score.hasShots && !tuning && !previewRoof) localStorage.setItem(lessonKey,'1');
    if (localStorage.getItem(lessonKey)) guiding = false;
  } catch {}
  if (guiding) {
    lesson.hidden = false;
    lesson.querySelector('span').textContent = mobile ? '下拉右侧篮球，到绿区松手' : '按住 F 或投篮键，到绿区松手';
  }
  function guideShot(time) {
    camera.updateMatrixWorld();
    rimScreen.set(0,3.05,0).project(camera);
    let x = rimScreen.x, y = -rimScreen.y;
    if (rimScreen.z > 1) {
      x = x > 0 ? -2 : 2;
      y = 0;
    }
    const outside = Math.abs(x) > .91 || Math.abs(y) > .85;
    arrow.style.left = (50 + 50*clamp(x,-.91,.91))+'%';
    arrow.style.top = clamp((1+y)*innerHeight/2 - (outside ? 0 : 36),38,innerHeight-38)+'px';
    arrow.style.setProperty('--angle',(outside ? Math.atan2(-x*innerWidth,y*innerHeight) : 0)+'rad');
    if (charge?.power == null) needle.style.left = (charge ? clamp((time-charge.time)/1000/maxHold,0,1)*100 : 0)+'%';
  }

  let charge;
  function pull(e) {
    if (charge?.id !== e.pointerId || charge.power == null) return;
    const dy = clamp(e.clientY - charge.y, 0, charge.range);
    const t = dy / charge.range;
    if (guiding) needle.style.left = t*100+'%';
    // Reserve the middle of the throw for fine adjustments around the key and arc.
    charge.power = t < .2 ? 3*t : t < .7 ? .4+t : 1.1 + (t-.7)*(maxHold-1.1)/.3;
    button.firstElementChild.style.transform = 'translateY('+dy+'px) scale('+(1-.32*t)+')';
    dirty = true;
  }
  function begin(id, time) {
    if (!ball.ready || charge) return;
    enableAudio();
    ball.hold(camera);
    charge = {id, time};
    dirty = true;
    if (mobile) button.classList.add('charging');
    else button.style.opacity = 0;
  }
  function cancel() {
    if (!charge) return;
    if (charge.power != null) button.firstElementChild.style.transform = '';
    charge = null;
    ball.hold(null);
    renderer.shadowMap.needsUpdate = dirty = true;
    button.classList.remove('charging');
    button.style.opacity = 1;
  }
  function release(id, time) {
    if (charge?.id !== id) return;
    camera.rotation.set(pitch,yaw,0);
    if (previewHero) reset();
    const seconds = previewHero ? 1.05 : charge.power ?? (time-charge.time)/1000;
    if (charge.power != null && seconds < .25) return cancel();
    if (guiding) {
      reset();
      guiding = false;
      guidedFlight = true;
      lesson.hidden = true;
    }
    const three = score.attempt(camera.position) === 3;
    const scale = timingScale(camera.position,score.widerTiming);
    ticks = hitTime = 0;
    hero = skipped = false;
    pause = .12;
    const cinematic = three && (previewHero || (!reduced.matches && Math.random() < heroChance));
    const prediction = ball.predict(camera,guidedFlight ? .803 : seconds,scale);
    if (cinematic) {
      hitTime = prediction.time;
      bank = prediction.bank;
      if (hitTime) angle = chooseAngle();
      behind.set(camera.position.x,0,camera.position.z).normalize();
      side.set(behind.z,0,-behind.x);
      if (side.z < 0) side.negate();
      closeup.fov = angle === 'E' ? 64 : camera.fov;
      closeup.updateProjectionMatrix();
    }
    cancel();
    setReady(false);
    elapsed = 0;
  }
  function setReady(ready) {
    enterRoof.disabled = !ready;
    enterRoof.textContent = ready ? '立即前往云端天台 →' : '等篮球落地…';
    if (!mobile) { button.hidden = !ready; return; }
    if (button.disabled === !ready) return;
    button.disabled = !ready;
    button.classList.toggle('airborne',!ready);
  }
  if (mobile) {
    button.replaceChildren(document.querySelector('#shotIcon').content.cloneNode(true));
    button.setAttribute('aria-label','下拉蓄力，松手投篮');
  } else button.innerHTML = '按住 <kbd>F</kbd> 投篮';
  button.title = mobile ? '下拉蓄力，松手投篮' : 'WASD 移动 · 拖动转头 · R 复位 · G 反弹光';
  button.disabled = false;
  button.onpointerdown = e => {
    if (e.button !== 0 || charge || !ball.ready) return;
    button.setPointerCapture(e.pointerId);
    begin(e.pointerId,e.timeStamp);
    if (mobile) {
      const range = innerHeight - button.getBoundingClientRect().bottom;
      Object.assign(charge,{y:e.clientY,range,power:0});
    }
  };
  button.onpointermove = pull;
  button.onpointerup = e => {
    pull(e);
    release(e.pointerId,e.timeStamp);
  };
  button.onlostpointercapture = e => { if (charge?.id === e.pointerId) cancel(); };
  window.addEventListener('keydown', event => {
    if (dialog.open || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (change) {
      if (event.code==='Escape' || event.code==='Space') {
        event.preventDefault();
        finishChange();
      }
      return;
    }
    if (event.target.matches?.('#tuning input') && event.code.startsWith('Arrow')) return;
    if (hero) {
      if (event.code === 'Space') { event.preventDefault(); skipped = true; }
      return;
    }
    if (guiding && /^Digit[123]$/.test(event.code)) return;
    keys.add(event.code);
    switch (event.code) {
      case 'KeyF': begin(event.code,event.timeStamp); break;
      case 'Space': case 'Enter':
        if (event.target === button) begin(event.code,event.timeStamp);
        break;
      case 'KeyR': reset(); break;
      case 'Digit1': view([0,eyeHeight,5.7],[0,2.03,0]); break;
      case 'Digit2': view([-5.45,eyeHeight,3.55],[0,2.06,-1.45]); break;
      case 'Digit3': view([-3.7,eyeHeight,-6.4],[0,1.9,-1.7]); break;
      case 'KeyG':
        if (onRoof) break;
        bounce = !bounce;
        for (const m of materials) m.lightMap = bounce ? lit : unlit;
        info(bounce ? '反弹光已开启' : '反弹光已关闭');
        dirty = true;
    }
  });
  window.addEventListener('keyup',e => {
    keys.delete(e.code);
    release(e.code,e.timeStamp);
  });
  const pad = document.querySelector('#pad');
  const stick = new THREE.Vector2();
  let thumb;
  function centerStick() {
    thumb = null;
    stick.set(0,0);
    pad.classList.remove('dragging');
    pad.firstElementChild.style.transform = '';
  }
  let aim;
  function stopInput() {
    aim = null;
    keys.clear();
    cancel();
    centerStick();
  }
  window.addEventListener('blur',stopInput);
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) {
      stopInput();
      finishChange();
    }
  });
  if (mobile) {
    const header = document.querySelector('header');
    const menu = document.querySelector('#menu');
    function toggleMenu(open) {
      header.classList.toggle('open',open);
      menu.setAttribute('aria-expanded',String(open));
    }
    menu.onclick = () => { stopInput(); toggleMenu(!header.classList.contains('open')); };
    document.addEventListener('pointerdown',e => {
      if (!header.contains(e.target)) toggleMenu(false);
    });
    header.addEventListener('click',e => {
      if (!menu.contains(e.target)) toggleMenu(false);
    });
    document.querySelector('#reset').onclick = reset;
    document.querySelector('#closeReport').onclick = () => dialog.close();
    function moveStick(e) {
      if (e.pointerId !== thumb) return;
      const rect = pad.getBoundingClientRect();
      const travel = rect.width * .28;
      stick.set(e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2);
      stick.divideScalar(travel).clampLength(0,1);
      if (stick.lengthSq() < .01) stick.set(0,0);
      pad.firstElementChild.style.transform = 'translate('+stick.x*travel+'px,'+stick.y*travel+'px)';
    }
    pad.onpointerdown = e => {
      if (thumb != null) return;
      thumb = e.pointerId;
      pad.setPointerCapture(thumb);
      pad.classList.add('dragging');
      moveStick(e);
    };
    pad.onpointermove = moveStick;
    pad.onlostpointercapture = e => { if (thumb === e.pointerId) centerStick(); };
    matchMedia('(orientation: portrait)').addEventListener('change',() => {
      stopInput();
      toggleMenu(false);
    });
    document.addEventListener('contextmenu',e => {
      if (!dialog.open) e.preventDefault();
    });
  }
  canvas.onpointerdown = e => {
    if (change) { finishChange(); return; }
    if (hero) { skipped = true; return; }
    if (aim) return;
    canvas.setPointerCapture(e.pointerId);
    aim = {id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  canvas.onlostpointercapture = e => { if (aim?.id === e.pointerId) aim = null; };
  canvas.onpointermove = e => {
    if (hero || aim?.id !== e.pointerId) return;
    const dx = e.clientX - aim.x, dy = e.clientY - aim.y;
    aim.x = e.clientX;
    aim.y = e.clientY;
    if (charge && (mobile || charge.id === 'KeyF')) return;
    yaw -= mobile ? dx * .004 : e.movementX * .003;
    pitch = clamp(pitch - (mobile ? dy * .004 : e.movementY * .003), -1.45, 1.45);
    dirty = true;
  };

  function walk(dt) {
    const axis = (a,b) => Number(keys.has(a)) - Number(keys.has(b));
    const x = axis('KeyD','KeyA') + stick.x, z = axis('KeyS','KeyW') + stick.y;
    const turn = axis('ArrowLeft','ArrowRight'), tilt = axis('ArrowUp','ArrowDown');
    if (!(x || z || turn || tilt)) return;
    yaw += turn * dt * 1.6;
    pitch = clamp(pitch + tilt * dt * 1.35, -1.45, 1.45);
    if (guiding) { dirty = true; return; }
    const step = dt * 3 / Math.max(1,Math.hypot(x,z));
    const p = camera.position;
    const nx = clamp(p.x + (x*Math.cos(yaw)+z*Math.sin(yaw))*step, -8.95,11.15);
    const nz = clamp(p.z + (z*Math.cos(yaw)-x*Math.sin(yaw))*step, -7.45,17.45);
    const blocked = (a,b) => Math.abs(a)<.78 && b>-4.34 && b< -1.66;
    if (!blocked(nx,p.z)) p.x = nx;
    if (!blocked(p.x,nz)) p.z = nz;
    keepInsideArc();
    dirty = true;
  }

  function renderCourt(viewCamera) {
    if (onRoof) roof.renderMirror(renderer,scene,viewCamera,cloudUniforms.uTime.value,
      ball.active || charge ? ball.position : null);
    if (msaa) renderer.setRenderTarget(msaa);
    renderer.render(scene,viewCamera);
    if (msaa) output.render(renderer, null, msaa);
  }
  if (previewRoof || (!tuning && selected === 'roof')) await switchCourt();
  let previous = performance.now(), lastCloudFrame = 0;
  function frame(time) {
    const seconds = Math.max(0,(time-previous)/1000);
    const dt = Math.min(seconds,.1);
    if (charge && charge.power == null && previous < charge.time + maxHold * 1000) dirty = true;
    previous = time;
    if (dialog.open) return requestAnimationFrame(frame);
    if (change) {
      change.progress += dt/1.35;
      if (change.progress>=1) finishChange();
      else dirty = true;
    }
    if (!reduced.matches) {
      cloudUniforms.uTime.value += dt;
      if (time - lastCloudFrame >= (mobile ? 80 : onRoof ? 40 : 0)) {
        dirty = true;
        lastCloudFrame = time;
      }
    }
    if (!hero) walk(dt);
    const inFlight = ball.active;
    let result;
    if (inFlight) {
      if (advance(dt)) {
        const nextCombo = combo.nextCount;
        const value = score.hit(nextCombo);
        result = value;
        if (value && [6,10,15].includes(nextCombo)) playSound('comboPraise', .9, .2);
        else if (value && nextCombo === 3) playSound('good', .9, .2);
        else if (value === 2) playSound('two', .9, .2);
        else if (value === 3) playSound(!hitTime && Math.random() < .7 ? 'three' : 'good', .9, .2);
        if (onRoof && value && !reduced.matches) roof.hit(value,cloudUniforms.uTime.value);
        if (guidedFlight) {
          guidedFlight = false;
          try { localStorage.setItem(lessonKey,'1'); } catch {}
          info('好球！累计投中 3 球解锁三分线，还差 2 球', 5200);
        } else if (unlockArc()) {
          info('三分线已解锁！投中 10 个三分球解锁云端天台', 5200);
        } else if (!arcUnlocked) {
          info('再投中 ' + (3-score.hits) + ' 球解锁三分线', 3600);
        } else if (value === 3 && unlock()) {
          unlockNotice.hidden = false;
          info('云端天台已解锁！',5200);
        } else info('好球！');
        if (!reduced.matches && !(onRoof && value === 3)) flash = .62;
      }
      if (ball.ready && score.miss()) {
        result = 0;
        if (!arcUnlocked) playSound('tutorialMiss', .9, .12);
        else if (Math.random() < missChance) playSound('miss', .9, .12);
      }
      setReady(ball.ready);
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    }
    if (onRoof && !change && !document.hidden && roof.tickClock(Math.min(seconds,1),ball.ready)) dirty = true;
    if (net.update(inFlight ? 0 : dt)) dirty = true;
    if (flash > 0) {
      flash = Math.max(0,flash-dt);
      sparks.visible = flash > 0;
      spark.material.opacity = flash/.62;
      sparks.children.forEach((point,i) => {
        const angle = i*Math.PI/12;
        const t = .62-flash;
        const r = .23 + t*(.65+i%4*.28);
        point.position.set(r*Math.cos(angle), t*(.5+i%5*.49-3.5*t), r*Math.sin(angle));
      });
      dirty = true;
    }
    if (dirty) {
      const outside = arcOffset(camera.position) > 0;
      arcGlow.value = outside ? 1 : 0;
      button.classList.toggle('outside-arc',outside);
      const lift = ball.active ? .115 * Math.sin(Math.PI*Math.min(elapsed/1.08,1)) : 0;
      camera.rotation.set(clamp(pitch+lift,-1.5,1.5), yaw, 0);
      const viewCamera = hero ? heroCamera(hitTime-elapsed) : camera;
      clouds.position.copy(viewCamera.position);
      if (charge) {
        ball.hold(camera, charge.power ?? (time - charge.time) / 1000);
        renderer.shadowMap.needsUpdate = true;
      }
      if (guiding) guideShot(time);
      if (change) change.draw(renderCourt);
      else renderCourt(viewCamera);
      if (result !== undefined) {
        const projectedRim = screenPoint(0,3.05,0,viewCamera);
        const rim = onScreen(projectedRim) ? projectedRim : null;
        // Center the label just inside the side rail and below the top rail.
        const a = screenPoint(-.76,3.71,-.375,viewCamera);
        const b = screenPoint(.76,3.71,-.375,viewCamera);
        const labelPoint = a && b ? (a.x > b.x ? a : b) : a ?? b;
        combo.result(result, rim, rim || onScreen(labelPoint) ? labelPoint : null);
      }
      dirty = false;
    }
    combo.draw(Math.min(dt,.05));
    requestAnimationFrame(frame);
  }
  renderer.shadowMap.needsUpdate = true;
  frame(previous);
  document.querySelector('#preview').remove();
  performance.mark('court-ready');
  if (mobile && !guiding && !previewRoof) {
    const hint = document.querySelector('#lookHint');
    const key = 'court.lookHint.v1';
    try {
      const seen = Number(localStorage.getItem(key));
      if (seen < 2) {
        hint.hidden = false;
        localStorage.setItem(key, seen + 1);
      }
    } catch { hint.hidden = false; }
    if (!hint.hidden) {
      const dismiss = () => { hint.hidden = true; };
      canvas.addEventListener('pointerdown', dismiss, {once:true});
      button.addEventListener('pointerdown', dismiss, {once:true});
      setTimeout(dismiss, 6000);
    }
  }
  const loading = document.querySelector('#loading');
  loading.setAttribute('aria-valuenow','100');
  loading.classList.add('done');
  Promise.allSettled(loading.getAnimations().map(a => a.finished)).then(() => loading.remove());

  // Keep the original sampler, UV channel and color space as each preview is replaced.
  const images = new THREE.ImageLoader();
  async function upgrade(map, file) {
    const path = mobile ? './assets/mobile/'+file+'?v=26' : './assets/'+file+'?v=20';
    const image = await images.loadAsync(path);
    map.dispose();
    map.image = image;
    map.needsUpdate = dirty = true;
  }
  async function upgradeSky() {
    const full = await new HDRLoader().loadAsync('./assets/sky.hdr?v=20');
    full.mapping = sky.mapping;
    scene.background = full;
    if (!onRoof) scene.environment = full;
    for (const m of materials) m.envMap = full;
    sky.dispose();
    dirty = true;
  }
  if (!onRoof) await upgradeCampus();
  async function upgradeCampus() {
    upgraded = true;
    const maps = [...materials].flatMap(m => [m.map,m.normalMap]).filter(Boolean);
    maps.sort((a,b) => Number(b.name.startsWith('hoop-')) - Number(a.name.startsWith('hoop-')));
    const upgrades = maps.filter(map => !mobile || ['court','wall','hoop-planks'].includes(map.name)).map(map => {
      const file = map.name === 'court' ? 'ground.webp' :
        map.name + (map.name.endsWith('-normal') ? '.jpg' : '.webp');
      return upgrade(map,file);
    });
    upgrades.push(upgrade(lit,'indirect.webp'));
    if (!mobile) upgrades.push(upgrade(unlit,'sky-only.webp'), upgradeSky());
    const results = await Promise.allSettled(upgrades);
    for (const result of results) {
      if (result.status === 'rejected') console.warn('保留低清材质',result.reason);
    }
    performance.mark('court-upgrades-finished');
  }
}

start().catch(error => {
  document.querySelector('#loading')?.remove();
  button.textContent = '加载失败，请检查本地服务和 WebGL 2 支持';
  console.error(error);
});
