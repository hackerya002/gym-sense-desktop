const comboWindow = count => Math.max(5000, 8000 - (count - 1) * 250);
const TIERS = [
  {min:3, en:'NICE', zh:'好球', color:'#caff3d'},
  {min:6, en:'HOT HAND', zh:'手感火热', color:'#ffd23f'},
  {min:10, en:'ON FIRE', zh:'火力全开', color:'#ff7a2f'},
  {min:15, en:'UNSTOPPABLE', zh:'势不可挡', color:'#ff4b2b'},
];
export const comboLimit = TIERS.at(-1).min;
const bucket = new URL('./assets/bucket-sticker.webp', import.meta.url).href;

export function setupCombo(court, reduced, onBreak) {
  const layer = document.createElement('div');
  layer.id = 'combo-fx';
  layer.innerHTML = `
    <div class="combo-world" aria-hidden="true">
      <div class="fire-vignette" hidden></div>
      <div class="combo-flash"></div>
      <div class="combo-callouts"></div>
      <div class="combo-hud"></div>
      <canvas class="combo-particles"></canvas>
      <div class="combo-banner"></div>
    </div>
    <p class="combo-status" role="status"></p>`;
  court.after(layer);
  const effect = name => layer.querySelector('.' + name);
  const hud = effect('combo-hud');
  const banner = effect('combo-banner');
  const callouts = effect('combo-callouts');
  const vignette = effect('fire-vignette');
  const flash = effect('combo-flash');
  const status = effect('combo-status');
  const canvas = effect('combo-particles');
  const ctx = canvas.getContext('2d');

  const particles = [];
  let combo = 0, heat = -1, timer, shake, zoom, emberDebt = 0;
  let width, height, dpr, painted = false;

  function draw(dt) {
    if (!ctx || (!particles.length && !painted && (heat < 2 || reduced.matches))) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (width !== innerWidth || height !== innerHeight || dpr !== ratio) {
      width = innerWidth;
      height = innerHeight;
      dpr = ratio;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    ctx.clearRect(0, 0, width, height);
    painted = particles.length > 0 || (heat >= 2 && !reduced.matches);
    if (heat >= 2 && !reduced.matches) {
      emberDebt += (heat === 3 ? 80 : 40) * dt
      while (emberDebt >= 1) {
        emberDebt -= 1
        particles.push({
          kind: 'ember',
          x: Math.random() * width,
          y: height + 10,
          vx: (Math.random() - 0.5) * 40,
          vy: -(120 + Math.random() * 180),
          life: 0,
          ttl: 1.6 + Math.random() * 1.2,
          size: 1.5 + Math.random() * 3.5,
          color: Math.random() < 0.5 ? '#ffb02e' : heat === 3 ? '#ff4b2b' : '#ff7a2f',
          rot: Math.random() * 10,
          vr: 0,
        })
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.life += dt
      if (p.life >= p.ttl) {
        particles.splice(i, 1)
        continue
      }
      const t = p.life / p.ttl
      ctx.globalCompositeOperation = p.kind === 'chip' || p.kind === 'dust' ? 'source-over' : 'lighter'

      if (p.kind === 'spark') {
        p.vy += 900 * dt
        p.vx *= 1 - 1.6 * dt
        p.vy *= 1 - 1.6 * dt
      } else if (p.kind === 'chip') {
        p.vy += 1000 * dt
        p.vx *= 1 - 0.8 * dt
        p.rot += p.vr * dt
      } else if (p.kind === 'ember') {
        p.vx += Math.sin(p.life * 5 + p.rot) * 60 * dt
      } else {
        p.vy += 240 * dt
        p.vx *= 1 - 2 * dt
      }
      p.x += p.vx * dt
      p.y += p.vy * dt

      if (p.kind === 'spark') {
        ctx.globalAlpha = 1 - t
        ctx.strokeStyle = p.color
        ctx.lineWidth = p.size
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04)
        ctx.stroke()
      } else if (p.kind === 'chip') {
        ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size)
        ctx.strokeStyle = '#141611'
        ctx.lineWidth = 1.5
        ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size)
        ctx.restore()
      } else if (p.kind === 'ember') {
        ctx.globalAlpha = (1 - t) * (0.6 + 0.4 * Math.sin(p.life * 30 + p.rot))
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.6), 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.globalAlpha = 0.45 * (1 - t)
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (1 + t), 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'

  }

  function burst(x, y, options) {
    if (!ctx) return;
    const scale = reduced.matches ? 0.3 : 1
    const count = Math.round(options.count * scale)
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = options.power * (0.35 + Math.random() * 0.9)
      particles.push({
        kind: options.dust ? 'dust' : 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (options.dust ? 40 : 120),
        life: 0,
        ttl: options.dust ? 0.9 + Math.random() * 0.5 : 0.45 + Math.random() * 0.45,
        size: options.dust ? 2 + Math.random() * 5 : 1.4 + Math.random() * 2.2,
        color: options.colors[i % options.colors.length],
        rot: 0,
        vr: 0,
      })
    }
    for (let i = 0; i < Math.round((options.chips ?? 0) * scale); i++) {
      particles.push({
        kind: 'chip',
        x,
        y,
        vx: (Math.random() - 0.5) * 600,
        vy: -(220 + Math.random() * 380),
        life: 0,
        ttl: 1 + Math.random() * 0.6,
        size: 5 + Math.random() * 7,
        color: options.colors[i % options.colors.length],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 20,
      })
    }
    if (particles.length > 700) particles.splice(0, particles.length - 700)
  }

  function show(parent, className, content, duration) {
    const node = document.createElement('div');
    node.className = className;
    node.innerHTML = content;
    parent.append(node);
    setTimeout(() => node.remove(), duration);
    return node;
  }

  function highlight(color) {
    flash.replaceChildren();
    const node = show(flash, 'fx-flash', '', 450);
    node.style.background = `radial-gradient(circle at 50% 30%, ${color}, transparent 65%)`;
  }

  function jolt(power) {
    if (reduced.matches) return;
    shake?.cancel();
    shake = court.animate([
      {transform:'none'},
      {transform:`translate(${-power}px,${power * .6}px) rotate(${-power * .08}deg)`},
      {transform:`translate(${power * .8}px,${-power * .5}px) rotate(${power * .05}deg)`},
      {transform:`translate(${-power * .4}px,${power * .3}px)`},
      {transform:'none'},
    ], {duration:340, easing:'ease-out', composite:'add'});
  }

  function breakCombo() {
    clearTimeout(timer);
    const previous = combo;
    combo = 0;
    heat = -1;
    emberDebt = 0;
    vignette.hidden = true;
    hud.replaceChildren();
    if (previous < 2) return;
    onBreak?.();
    status.textContent = `${previous} 连击中断`;
    show(hud, 'break-out', `
      <div class="combo-skew">
        <div class="combo-label fx-stamp"><b>COMBO BREAK</b><span>连击中断</span></div>
        <div class="combo-counter">
          <span class="combo-num combo-spacer">${previous}</span>
          <span class="combo-num shard-a">${previous}</span>
          <span class="combo-num shard-b">${previous}</span>
          <svg class="combo-crack" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline class="crack" points="0,60 30,44 62,52 100,38" fill="none" stroke="#ff5b29" stroke-width="4" vector-effect="non-scaling-stroke"/>
          </svg>
        </div>
      </div>`, 1500);
    highlight('#ff5b29');
    jolt(7);
  }

  function result(points, rim, labelPoint) {
    let callout;
    if (labelPoint) {
      const marker = points
        ? `<div class="sticker-slap"><img src="${bucket}" width="720" height="307" alt=""><b class="callout-value">+${points}</b></div>`
        : '<div class="miss-callout"><span class="miss-big">打</span><span class="miss-small">铁</span></div>';
      if (!points) callouts.replaceChildren();
      if (callouts.childElementCount >= 4) callouts.firstElementChild.remove();
      callout = show(callouts, points ? 'fx-callout' : 'combo-miss', marker, 1200);
      const width = callout.offsetWidth, height = callout.offsetHeight;
      const left = Math.max(8, Math.min(labelPoint.x-width/2, innerWidth-width-12));
      let top = Math.max(8, labelPoint.y-height/2);
      if (rim && left < rim.x+24 && left+width > rim.x-24) top = Math.min(top, rim.y-height-24);
      callout.style.left = left + 'px';
      callout.style.top = top + 'px';
    }

    if (!points) {
      breakCombo();
      if (rim) burst(rim.x, rim.y + 10, {count:22, colors:['#d9d4c5','#b8b3a5'], power:150, dust:true});
      return;
    }

    const previous = heat;
    combo++;
    heat = TIERS.findLastIndex(tier => combo >= tier.min);
    const tier = TIERS[heat];
    const color = tier?.color ?? TIERS[0].color;
    layer.style.setProperty('--fire', color);
    vignette.hidden = heat < 2;
    const duration = comboWindow(combo);
    clearTimeout(timer);
    timer = setTimeout(breakCombo, duration);

    if (combo === 1) {
      hud.replaceChildren();
      status.textContent = '';
    }
    callout?.style.setProperty('--fire', color);
    if (rim) {
      burst(rim.x, rim.y, {count:Math.min(18 + combo * 3, 90), colors:[color,'#fff','#caff3d'],
        power:Math.min(380 + combo * 12, 700), chips:points === 3 ? 10 : 4});
    }
    if (combo >= 2) {
      if (combo === 2) hud.innerHTML = '<div class="combo-enter"><div class="combo-skew combo-card"></div></div>';
      hud.querySelector('.combo-card').innerHTML = `
        <div class="combo-label"><b>COMBO</b><span>连击</span></div>
        <div class="combo-counter">
          ${heat >= 2 ? '<span class="fire-glow"></span>' : ''}
          <span class="combo-num combo-shadow">${combo}</span>
          <span class="combo-num combo-punch${heat === 3 ? ' combo-hot' : ''}">${combo}</span>
          <span class="combo-num combo-echo">${combo}</span>
        </div>
        ${tier ? `<div class="combo-tier${heat > previous ? ' fx-pop' : ''}"><b>${tier.en}</b> / ${tier.zh}</div>`
          : '<div class="combo-keep text-outline">KEEP IT GOING / 保持手感</div>'}
        <div class="combo-time"><div class="combo-drain" style="animation-duration:${duration}ms"></div></div>
        <div class="combo-milestones text-outline">${TIERS.map((item, i) =>
          `<span><i${i <= heat ? ` style="background:${item.color}"` : ''}></i>${item.min}</span>`).join('')}</div>`;
      status.textContent = `${combo} 连击${tier ? '，' + tier.zh : ''}`;
      const rect = hud.getBoundingClientRect();
      burst(rect.left + rect.width * .3, rect.top + rect.height * .55,
        {count:12, colors:[color,'#fff'], power:280, chips:5});
    }

    if (points === 3 || heat > previous) highlight(color);
    if (heat > previous) {
      banner.replaceChildren();
      const band = show(banner, 'combo-banner-wrap', `
        <div class="banner-shadow"></div><div class="banner-band">
          <div class="banner-lines"></div>
          <div class="banner-text"><strong>${tier.en}</strong><b>${tier.zh}</b></div>
        </div>`, 1650);
      band.style.setProperty('--fire', color);
      jolt(10 + heat * 3);
      burst(innerWidth / 2, innerHeight / 2, {count:60, colors:[color,'#fff','#141611'], power:820, chips:18});
      if (!reduced.matches) {
        zoom?.cancel();
        zoom = court.animate([{scale:1.07},{scale:1}], {duration:520, easing:'cubic-bezier(.2,.8,.3,1)'});
      }
    } else if (combo >= 6) jolt(3 + heat);
  }

  function reset() {
    clearTimeout(timer);
    combo = emberDebt = particles.length = 0;
    heat = -1;
    vignette.hidden = true;
    for (const node of [hud, banner, callouts, flash, status]) node.replaceChildren();
    shake?.cancel();
    zoom?.cancel();
    draw(0);
  }

  return {result, draw, reset, get nextCount() { return combo + 1; }};
}
