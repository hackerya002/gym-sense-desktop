const segments = [
  'M16 0H77L88 10 76 22H17L5 10Z',
  'M80 25L92 13V57L81 68 70 57V34Z',
  'M81 76L92 87V131L80 120 70 111V87Z',
  'M17 122H76L88 134 77 144H16L5 134Z',
  'M11 76L22 87V111L12 120 0 131V87Z',
  'M0 13L12 25 22 34V57L11 68 0 57Z',
  'M17 61H76L87 72 76 83H17L5 72Z',
]
const digits = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011']

export const moon = document.createElement('canvas');
moon.width = moon.height = 192;
{
  const body = document.createElement('canvas');
  body.width = body.height = 192;
  const b = body.getContext('2d');
  b.scale(2, 2);
  b.beginPath();
  b.arc(48, 48, 25, 0, 2 * Math.PI);
  b.fillStyle = '#fff6d8';
  b.fill();
  b.globalCompositeOperation = 'destination-out';
  b.beginPath();
  b.arc(60, 40, 23, 0, 2 * Math.PI);
  b.fill();

  const m = moon.getContext('2d');
  // Subtle glow hugging the crescent silhouette instead of a circular halo.
  m.save();
  m.shadowOffsetX = 256;
  m.shadowColor = 'rgba(255, 246, 216, 0.26)';
  m.shadowBlur = 16;
  m.drawImage(body, -256, 0);
  m.shadowColor = 'rgba(255, 246, 216, 0.30)';
  m.shadowBlur = 6;
  m.drawImage(body, -256, 0);
  m.restore();
  m.drawImage(body, 0, 0);
}

const images = new Map();
function posterImage(src) {
  if (!images.has(src)) {
    const image = new Image();
    image.src = src;
    images.set(src,image.decode().then(() => image).catch(error => {
      images.delete(src);
      throw error;
    }));
  }
  return images.get(src);
}

const dialog = document.querySelector('dialog');
const poster = dialog.querySelector('canvas');
const send = document.querySelector('#send');
const save = document.querySelector('#savePoster');
const notice = document.querySelector('#notice');
const manual = document.querySelector('#manual');
if (!('closedBy' in dialog)) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const {left, top, right, bottom} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX >= right ||
        event.clientY < top || event.clientY >= bottom) dialog.close();
  });
}

function draw({points,shots,hits,bestCombo = 0,longest = 0},venue,name,paint,image,ball) {
  const c = poster.getContext('2d');
  const lime = '#caff3d', paper = '#f4f2e9', ink = '#141611';
  function fill(path,color) {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  }
  function stroke(path,color,width) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(path));
  }
  const uiFont = getComputedStyle(dialog).fontFamily;
  const nameFont = 'Modeng, '+uiFont;
  function text(value,x,y,size,max,color=paper,style='',font=uiFont,spacing='0px') {
    c.font = style+' '+size+'px '+font;
    c.letterSpacing = spacing;
    c.fillStyle = color;
    c.fillText(value,x,y,max);
  }
  c.setTransform(2,0,0,2,0,0);
  fill('M0 0H500V608H0Z',ink);
  for (let i=0;i<608;i+=24) stroke('M0 '+i+'h500M'+i+' 0v608','#f4f2e91c',1);
  c.save();
  c.clip(new Path2D('M0 0H500V322L0 448Z'));
  c.translate(250,209);
  c.rotate(-14*Math.PI/180);
  const photo = image instanceof HTMLCanvasElement;
  const scale = Math.max(660/image.width,578/image.height);
  const w = image.width*scale, h = image.height*scale;
  c.drawImage(image,-w/2,photo ? Math.min(-279,10-h*.36) : -279,w,h);
  if (paint) drawWall();
  c.restore();
  if (!photo) c.drawImage(moon,372,40,96,96);
  function drawWall() {
    // Match the 3 consecutive concrete panels (Panels 2, 3, 4) in the poster photo,
    // excluding the foreground hoop upright & flared pedestal so wall paint sits behind it.
    c.save();
    const sx = x => -w/2 + x * w / 1151;
    const sy = y => -279 + y * 578 / 890;
    const mask = new Path2D();
    mask.rect(-w/2, -279, w, 578);
    mask.moveTo(sx(553), sy(400));
    mask.lineTo(sx(588), sy(400));
    mask.lineTo(sx(588), sy(505));
    mask.lineTo(sx(624), sy(580));
    mask.lineTo(sx(517), sy(580));
    mask.lineTo(sx(553), sy(505));
    mask.closePath();
    c.clip(mask, 'evenodd');

    const panelRects = [
      [324, 427, 191, 132],
      [537, 427, 190, 132],
      [749, 427, 187, 132],
    ];
    const slotW = paint.width / 3;
    const drawWallPanels = (op, alpha) => {
      c.globalCompositeOperation = op;
      c.globalAlpha = alpha;
      for (let i = 0; i < 3; i++) {
        const [rx, ry, rw, rh] = panelRects[i];
        c.drawImage(paint, i * slotW, 0, slotW, paint.height,
          sx(rx), sy(ry), rw * w / 1151, rh * 578 / 890);
      }
    };
    // Primary multiply lets concrete texture, cracks & rainwater streaks bleed directly through.
    drawWallPanels('multiply', 0.94);
    drawWallPanels('source-over', 0.16);
    c.restore();
  }
  stroke('M18 75v-17h17M465 18h17v17M482 275v17h-17',paper,2);
  stroke('M0 449L500 323',lime,3);
  c.font = '18px '+nameFont;
  c.letterSpacing = '3px';
  const nameMetrics = c.measureText(name);
  const edge = Math.min(240, Math.max(78, 18 + nameMetrics.width + 26));
  const baseline = (38 + (nameMetrics.actualBoundingBoxAscent || 14) - (nameMetrics.actualBoundingBoxDescent || 3)) / 2;
  fill('M0 0H'+edge+'l-14 38H0Z',ink);
  text(name,18,baseline,18,edge-40,lime,'',nameFont,'3px');
  c.save();
  c.translate(389,268);
  c.rotate(-13*Math.PI/180);
  stroke('M-113 -2h64M-93 15h41M-69 32h28',paper,3);
  c.translate(23,-2);
  c.rotate(Math.PI/10);
  c.drawImage(ball,-62,-62,124,124);
  c.restore();
  c.save();
  c.translate(21,392);
  c.rotate(-14*Math.PI/180);
  fill('M0 -23H108L98 7H0Z',ink);
  text('FINAL SCORE',8,-2,18,88,lime);
  c.restore();
  c.save();
  c.translate(51,393);
  c.transform(1,0,Math.tan(-Math.PI/18),1,0,0);
  c.rotate(-Math.PI/36);
  for (const digit of String(points).padStart(4,'0')) {
    segments.forEach((path,i)=>fill(path,digits[digit][i]==='1'?lime:'#303722'));
    c.translate(104,0);
  }
  c.restore();
  stroke('M20 548H480M135 548V597M250 548V597M365 548V597','#777e6e',1);
  text(shots,22,578,28,106,paper,'',nameFont);
  text('投 / SHOTS',22,597,12,106);
  text(hits,143,578,28,100,paper,'',nameFont);
  text('中 / MADE',143,597,12,100);
  text(bestCombo,258,578,28,100,lime,'',nameFont);
  text('最高连击',258,597,12,100);
  text(longest.toFixed(1),373,578,28,106,paper,'',nameFont);
  text('最远得分 / 米',373,597,12,106);
}

export async function showReport(stats,venue,name,paint,frame) {
  let photo;
  if (frame) {
    photo = document.createElement('canvas');
    photo.width = frame.width;
    photo.height = frame.height;
    photo.getContext('2d').drawImage(frame,0,0);
  }
  const {points,shots,hits,bestCombo = 0,longest = 0} = stats;
  const result = venue+' / '+name+' · '+points+' 分 · '+shots+' 投 '+hits+' 中 · 最高连击 '+bestCombo+' · 最远得分 '+longest.toFixed(1)+' 米';
  poster.setAttribute('aria-label',result);
  manual.hidden = true;
  notice.textContent = '';
  save.disabled = true;
  poster.hidden = true;
  dialog.showModal();
  const text = '我觉得我很准，你不可能比我准！\n'+result;
  const url = location.href;
  manual.value = text+'\n'+url;
  send.onclick = async () => {
    dispatchEvent(new CustomEvent('court-stat',{detail:'shares'}));
    if (navigator.share) {
      try { await navigator.share({text,url}); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(manual.value);
      notice.textContent = '已复制挑战文案和链接';
    } catch {
      manual.hidden = false;
      manual.select();
    }
  };
  try {
    const [image,ball] = await Promise.all([
      photo || posterImage('./assets/game-court.webp'),
      posterImage(photo ? './assets/rooftop-ball.webp?v=46' : './assets/ball-real.webp')
    ]);
    draw(stats,venue,name,paint,image,ball);
    poster.hidden = false;
    save.disabled = false;
  } catch { notice.textContent = '海报加载失败，请刷新后重试'; }
}

save.onclick = () => poster.toBlob(blob => {
  if (!blob) { notice.textContent = '海报生成失败'; return; }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = '本局战报.png';
  link.click();
  dispatchEvent(new CustomEvent('court-stat',{detail:'posters'}));
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
});
