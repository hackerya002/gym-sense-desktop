import { comboLimit } from './combo.js?v=67';

const midcourt = 14 - 1.575; // Same baseline offset as court_paint.py.
export const arcRadius = 6.25;
export const arcOffset = ({x,z}) => Math.hypot(x,Math.max(0,z)) - arcRadius;

export function setupScore({report, info, key = 'court.score.v1', onClear} = {}) {
  const label = document.querySelector('#score');
  const clear = document.querySelector('#clear');
  const share = document.querySelector('#share');
  const led = document.querySelector('#points');
  const ctx = led.getContext('2d');
  const distance = document.querySelector('#longest');
  const best = document.querySelector('#best-combo');
  best.setAttribute('aria-valuemax',comboLimit);
  let bestCombo = 0;
  const recent = document.querySelector('#recent-distances');
  distance.setAttribute('aria-valuemax',midcourt);
  let longest = 0, shotDistance = 0;
  let misses = 0;
  let shots = 0, hits = 0, points = 0, pending = 0;
  let shots2 = 0, hits2 = 0, shots3 = 0, hits3 = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Number.isSafeInteger(saved.shots) && Number.isSafeInteger(saved.hits)
        && saved.shots >= saved.hits && saved.hits >= 0) {
      ({shots,hits} = saved);
      if (Number.isSafeInteger(saved.bestCombo) && saved.bestCombo > 0 && saved.bestCombo <= hits) bestCombo = saved.bestCombo;
      if (hits && Number.isFinite(saved.longest) && saved.longest > 0) longest = saved.longest;
      if (Number.isInteger(saved.misses) && saved.misses >= 0) misses = Math.min(3,saved.misses);
      points = Math.min(9999, Number.isSafeInteger(saved.points) && saved.points >= 0 ? saved.points : hits*2);
      if (Number.isSafeInteger(saved.shots2) && Number.isSafeInteger(saved.hits2)
          && Number.isSafeInteger(saved.shots3) && Number.isSafeInteger(saved.hits3)
          && saved.shots2 >= saved.hits2 && saved.hits2 >= 0
          && saved.shots3 >= saved.hits3 && saved.hits3 >= 0) {
        ({shots2,hits2,shots3,hits3} = saved);
      } else {
        // Recover 2-pt / 3-pt split cleanly from legacy {shots, hits, points} records.
        hits3 = Math.max(0, Math.min(hits, points - hits * 2));
        hits2 = hits - hits3;
        shots3 = hits3;
        shots2 = shots - shots3;
      }
    }
  } catch { info('无法读取本地成绩'); }

  function display() {
    led.setAttribute('aria-label', points + ' 分');
    ctx.clearRect(0,0,432,168);
    // Segments run clockwise from the top, with the middle bar last.
    const masks = [63,6,91,79,102,109,125,7,127,111];
    for (const [i,digit] of [...String(points).padStart(4,'0')].entries()) {
      const dot = (x,y,segment) => {
        const lit = masks[digit] & (1 << segment);
        ctx.shadowBlur = lit ? 10 : 0;
        ctx.shadowColor = '#ff1600';
        ctx.fillStyle = lit ? '#ff4936' : '#381b1b';
        ctx.beginPath();
        ctx.arc(18+i*108+x*12,12+y*12,4.8,0,Math.PI*2);
        ctx.fill();
      };
      for (let j=1;j<=5;j++) {
        dot(j,0,0); dot(6,j,1); dot(6,j+6,2); dot(j,12,3);
        dot(0,j+6,4); dot(0,j,5); dot(j,6,6);
      }
    }
    label.replaceChildren(
      ...[[2, shots2, hits2], [3, shots3, hits3]].map(([pt, s, h]) => {
        const row = document.createElement('span');
        row.className = 'score-row';
        const tag = document.createElement('span');
        tag.className = 'score-pt';
        tag.textContent = pt + '分';
        const stat = document.createElement('span');
        stat.textContent = ' ' + s + ' 投 ' + h + ' 中';
        row.append(tag, stat);
        return row;
      })
    );
    distance.textContent = longest.toFixed(1) + ' 米';
    distance.style.setProperty('--fill', Math.min(1,longest/midcourt)*100 + '%');
    distance.setAttribute('aria-valuenow', Math.min(longest,midcourt));
    distance.setAttribute('aria-valuetext', distance.textContent);
    const progress = Math.min(bestCombo,comboLimit);
    best.querySelector('b').textContent = bestCombo;
    best.style.setProperty('--fill', progress/comboLimit*100 + '%');
    best.setAttribute('aria-valuenow', progress);
    best.setAttribute('aria-valuetext', bestCombo + ' 连击');
    clear.disabled = !shots;
  }
  function save() {
    display();
    try {
      if (shots) localStorage.setItem(key, JSON.stringify({shots,hits,points,longest,bestCombo,misses,shots2,hits2,shots3,hits3}));
      else localStorage.removeItem(key);
    } catch { info('本次更改无法保存到浏览器'); }
  }
  clear.onclick = () => {
    if (!confirm('清零本机记录的总分、投篮次数、命中数、最远得分距离和最高连击？')) return;
    bestCombo = 0;
    longest = misses = pending = shots = hits = points = shots2 = hits2 = shots3 = hits3 = 0;
    recent.replaceChildren();
    save();
    onClear?.();
  };
  share.onclick = () => report({points,shots,hits,bestCombo,longest});
  display();
  document.querySelector('header').hidden = false;
  return {
    hasShots: shots > 0,
    get hits() { return hits; },
    get threes() { return hits3; },
    get widerTiming() { return misses >= 3; },
    attempt(position) {
      shotDistance = Math.hypot(position.x,position.z);
      const bar = document.createElement('span');
      bar.className = 'distance-bar';
      bar.textContent = shotDistance.toFixed(1) + ' 米';
      bar.style.setProperty('--fill', Math.min(1,shotDistance/midcourt)*100 + '%');
      bar.addEventListener('animationend', () => bar.remove(), {once:true});
      recent.prepend(bar);
      if (recent.childElementCount > 3) recent.lastElementChild.remove();
      pending = arcOffset(position) > 0 ? 3 : 2;
      if (pending === 3) shots3++;
      else shots2++;
      shots++;
      dispatchEvent(new CustomEvent('court-stat',{detail:'s'+pending}));
      save();
      return pending;
    },
    miss() {
      if (!pending) return false;
      pending = 0;
      if (misses < 3) {
        misses++;
        save();
      }
      return true;
    },
    hit(combo = 1) {
      if (!pending) return;
      bestCombo = Math.max(bestCombo,combo);
      longest = Math.max(longest,shotDistance);
      const value = pending;
      if (value === 3) hits3++;
      else hits2++;
      points = Math.min(9999,points+value);
      misses = pending = 0;
      hits++;
      dispatchEvent(new CustomEvent('court-stat',{detail:'h'+value}));
      save();
      return value;
    }
  };
}
