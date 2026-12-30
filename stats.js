// Optional analytics stays independent of gameplay and local scores.
if (location.pathname.startsWith('/basketball/') && window.crypto?.randomUUID) {
  const id = () => crypto.randomUUID().replaceAll('-', '');
  let visitor = id();
  try {
    const saved = localStorage.getItem('court.visitor');
    if (/^[0-9a-f]{32}$/.test(saved)) visitor = saved;
    else localStorage.setItem('court.visitor', visitor);
  } catch {}
  let ref = '';
  try { ref = new URL(document.referrer).hostname; } catch {}
  let day, stats, last = performance.now(), activeUntil = 0, changed = false;
  function update() {
    const today = new Date(Date.now()+28800000).toISOString().slice(0,10);
    if (today !== day) {
      day = today;
      stats = {visitor,session:id(),ref,seconds:0,s2:0,s3:0,h2:0,h3:0,shares:0,posters:0,balls:0,venues:0};
      changed = true;
    }
    const now = performance.now();
    stats.seconds += Math.max(0, Math.min(now,activeUntil)-last)/1000;
    last = now;
  }
  function flush() {
    update();
    if (!changed && last > activeUntil + 16000) return;
    changed = false;
    const body = JSON.stringify({...stats,seconds:Math.floor(stats.seconds)});
    fetch('./events',{method:'POST',body,priority:'high',keepalive:true,headers:{'Content-Type':'application/json'}})
      .then(r=>{ if (!r.ok) changed = true; },()=>{ changed = true; });
  }
  function activity() {
    if (document.hidden) return;
    update();
    activeUntil = last + 30000;
  }
  for (const name of ['pointerdown','keydown','wheel']) addEventListener(name,activity,{passive:true});
  addEventListener('pointermove',e=>{ if(e.buttons) activity(); });
  addEventListener('court-stat',e=>{
    if (!['s2','h2','s3','h3','shares','posters','balls','venues'].includes(e.detail)) return;
    activity();
    stats[e.detail]++;
    changed = true;
    if (e.detail.startsWith('s') || e.detail.startsWith('h')) flush();
  });
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) { flush(); activeUntil = 0; }
  });
  addEventListener('pagehide',flush);
  setInterval(()=>{ if(!document.hidden) flush(); },15000);
  flush();
}
