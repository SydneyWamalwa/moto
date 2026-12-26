import { FLAME_PATH } from '../components/Logo';
import { REPLAY_PATHS } from '../components/BrandIcons';
import { serverUrl } from './server';
import { fmtMinutes, type ReplayStats } from './replay';

/** Story-format images (1080×1920) for WhatsApp Status, Instagram Stories, X, etc. */
const W = 1080;
const H = 1920;
const RED = '#e5091f';
const DISPLAY = '"Plus Jakarta Sans", Inter, system-ui, sans-serif';
const BODY = 'Inter, system-ui, sans-serif';

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    // Through the Ember image proxy so the canvas stays exportable (CORS-safe).
    img.src = src.startsWith('data:') ? src : `${serverUrl()}/api/img?url=${encodeURIComponent(src)}`;
    setTimeout(() => resolve(null), 8000);
  });
}

async function fontsReady() {
  try { await Promise.all([document.fonts.load(`800 80px ${DISPLAY}`), document.fonts.load(`600 40px ${BODY}`)]); } catch { /* fall back to system fonts */ }
}

function canvas() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  return [c, c.getContext('2d')!] as const;
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.max(w / img.width, h / img.height);
  const iw = img.width * r, ih = img.height * r;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, '')}…`; }
  return lines;
}

function brand(ctx: CanvasRenderingContext2D, y = 120) {
  // The Ember app icon: red gradient tile with the white flame + play mark.
  const g = ctx.createLinearGradient(80, y - 44, 168, y + 44);
  g.addColorStop(0, '#ff5a68'); g.addColorStop(0.55, '#e5091f'); g.addColorStop(1, '#a0000f');
  ctx.fillStyle = g;
  roundRect(ctx, 80, y - 44, 88, 88, 20); ctx.fill();
  ctx.save();
  ctx.translate(80 + 88 * 0.17, y - 44 + 88 * 0.17); ctx.scale(88 * 0.66 / 100, 88 * 0.66 / 100);
  ctx.fillStyle = '#fff'; ctx.fill(new Path2D(FLAME_PATH), 'evenodd');
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.font = `800 64px ${DISPLAY}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('ember', 192, y + 2);
  ctx.textBaseline = 'alphabetic';
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, bg = RED) {
  ctx.font = `800 34px ${BODY}`;
  const w = ctx.measureText(text).width + 56;
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, 68, 34); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x + 28, y + 46);
  return w;
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not render image'))), 'image/png'));

export interface NowWatchingCard {
  title: string;
  subtitle?: string;
  poster?: string;
  background?: string;
  progress?: number;
  profileName?: string;
  live?: boolean;
}

export async function renderNowWatching(d: NowWatchingCard): Promise<Blob> {
  await fontsReady();
  const [c, ctx] = canvas();
  const [bg, poster] = await Promise.all([loadImage(d.background ?? d.poster), loadImage(d.poster ?? d.background)]);

  ctx.fillStyle = '#07070a'; ctx.fillRect(0, 0, W, H);
  if (bg) { ctx.save(); ctx.filter = 'blur(40px) saturate(1.3)'; cover(ctx, bg, -80, -80, W + 160, H + 160); ctx.restore(); }
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(7,7,10,.55)'); shade.addColorStop(0.55, 'rgba(7,7,10,.35)'); shade.addColorStop(1, 'rgba(7,7,10,.95)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.42, 50, W / 2, H * 0.42, 800);
  glow.addColorStop(0, 'rgba(229,9,31,.35)'); glow.addColorStop(1, 'rgba(229,9,31,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#fff';
  brand(ctx);

  // Poster card
  const pw = d.live ? 600 : 620, ph = d.live ? 600 : 930;
  const px = (W - pw) / 2, py = 260;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 30;
  roundRect(ctx, px, py, pw, ph, 44); ctx.fillStyle = '#181820'; ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 44); ctx.clip();
  if (poster) {
    if (d.live) { ctx.fillStyle = '#121219'; ctx.fillRect(px, py, pw, ph); const r = Math.min((pw - 120) / poster.width, (ph - 120) / poster.height); ctx.drawImage(poster, px + (pw - poster.width * r) / 2, py + (ph - poster.height * r) / 2, poster.width * r, poster.height * r); }
    else cover(ctx, poster, px, py, pw, ph);
  } else {
    const g = ctx.createLinearGradient(px, py, px + pw, py + ph);
    g.addColorStop(0, '#840d1b'); g.addColorStop(1, '#181820');
    ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 3; roundRect(ctx, px, py, pw, ph, 44); ctx.stroke();

  // Text block
  let y = py + ph + 110;
  const label = d.live ? '● WATCHING LIVE' : 'NOW WATCHING';
  ctx.font = `800 34px ${BODY}`;
  const lw = ctx.measureText(label).width + 56;
  pill(ctx, label, (W - lw) / 2, y - 60);
  y += 70;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = `800 84px ${DISPLAY}`;
  for (const line of wrap(ctx, d.title, W - 160, 2)) { ctx.fillText(line, W / 2, y + 40); y += 96; }
  if (d.subtitle) { ctx.font = `500 40px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(wrap(ctx, d.subtitle, W - 200, 1)[0], W / 2, y + 30); y += 70; }
  if (d.progress && d.progress > 0.01 && !d.live) {
    const bw = 520, bx = (W - bw) / 2;
    ctx.fillStyle = 'rgba(255,255,255,.2)'; roundRect(ctx, bx, y + 20, bw, 14, 7); ctx.fill();
    ctx.fillStyle = RED; roundRect(ctx, bx, y + 20, Math.max(14, bw * Math.min(1, d.progress)), 14, 7); ctx.fill();
  }

  ctx.font = `600 38px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillText(d.profileName ? `${d.profileName} is streaming on Ember` : 'Streaming on Ember', W / 2, H - 120);
  ctx.textAlign = 'left';
  return toBlob(c);
}

/** The Replay logo (same shapes as components/BrandIcons) drawn in white. */
function drawReplayMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = 2.2; ctx.stroke(new Path2D(REPLAY_PATHS.ring));
  ctx.lineWidth = 0.8; const arrow = new Path2D(REPLAY_PATHS.arrow); ctx.fill(arrow); ctx.stroke(arrow);
  ctx.fill(new Path2D(REPLAY_PATHS.play));
  ctx.restore();
}

export async function renderReplayCard(s: ReplayStats, profileName?: string): Promise<Blob> {
  await fontsReady();
  const [c, ctx] = canvas();
  const top = s.topTitles[0];
  const [hero, actor] = await Promise.all([loadImage(top?.poster ?? top?.background), loadImage(s.topActors[0]?.photo)]);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#c10418'); bg.addColorStop(0.45, '#5a0612'); bg.addColorStop(1, '#07070a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // Decorative circles
  ctx.globalAlpha = 0.18; ctx.fillStyle = '#ff9aa2';
  ctx.beginPath(); ctx.arc(W - 60, 300, 340, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(80, H - 380, 260, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#fff';
  brand(ctx);
  drawReplayMark(ctx, W - 80 - 120, 70, 120);
  ctx.font = `700 40px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.fillText(`${profileName ? `${profileName}’s ` : 'My '}${s.isYear ? 'year' : 'month'} on Ember`, 80, 270);
  ctx.font = `800 104px ${DISPLAY}`; ctx.fillStyle = '#fff';
  ctx.fillText(`${s.label} Replay`.length > 18 ? s.label : `${s.label} Replay`, 80, 390);

  // Big number
  ctx.font = `800 190px ${DISPLAY}`;
  const hours = s.minutes >= 120;
  ctx.fillText((hours ? Math.round(s.minutes / 60) : s.minutes).toLocaleString(), 80, 610);
  ctx.font = `700 46px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillText(hours ? 'hours watched' : 'minutes watched', 86, 680);

  // Top title poster
  let y = 780;
  if (top) {
    ctx.save(); roundRect(ctx, 80, y, 300, 450, 28); ctx.clip();
    if (hero) cover(ctx, hero, 80, y, 300, 450); else { ctx.fillStyle = '#23232e'; ctx.fillRect(80, y, 300, 450); }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `700 34px ${BODY}`;
    ctx.fillText('#1 MOST WATCHED', 430, y + 60);
    ctx.fillStyle = '#fff'; ctx.font = `800 66px ${DISPLAY}`;
    let ty = y + 140;
    for (const line of wrap(ctx, top.name, 570, 3)) { ctx.fillText(line, 430, ty); ty += 76; }
    ctx.font = `600 38px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText(fmtMinutes(top.minutes), 430, ty + 10);
    y += 520;
  }

  // Two columns: top shows/movies, top actor + genre
  const list = (title: string, items: string[], x: number, yy: number, from: number) => {
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = `700 32px ${BODY}`;
    ctx.fillText(title, x, yy);
    ctx.fillStyle = '#fff'; ctx.font = `700 42px ${BODY}`;
    items.slice(0, 3).forEach((t, i) => ctx.fillText(`${i + from}  ${wrap(ctx, t, 380, 1)[0]}`, x, yy + 70 + i * 62));
  };
  if (s.topTitles.length > 1) list('ALSO IN YOUR TOP 5', s.topTitles.slice(1).map((t) => t.name), 80, y + 20, 2);
  if (s.topActors[0]) {
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = `700 32px ${BODY}`;
    ctx.fillText('TOP STAR', 580, y + 20);
    ctx.save(); ctx.beginPath(); ctx.arc(650, y + 120, 70, 0, Math.PI * 2); ctx.clip();
    if (actor) cover(ctx, actor, 580, y + 50, 140, 140); else { ctx.fillStyle = '#23232e'; ctx.fillRect(580, y + 50, 140, 140); }
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = `700 40px ${BODY}`;
    wrap(ctx, s.topActors[0].name, 420, 2).forEach((l, i) => ctx.fillText(l, 580, y + 250 + i * 48));
  }

  // Persona
  const py = H - 330;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; roundRect(ctx, 80, py, W - 160, 180, 36); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `700 30px ${BODY}`;
  ctx.fillText(`YOUR VIBE${s.topGenres[0] ? ` · ${s.topGenres[0].name.toUpperCase()}` : ''}`, 120, py + 64);
  ctx.fillStyle = '#fff'; ctx.font = `800 60px ${DISPLAY}`;
  ctx.fillText(s.persona.title, 120, py + 136);

  ctx.font = `600 36px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.textAlign = 'center';
  ctx.fillText('Get your Replay on Ember', W / 2, H - 80);
  ctx.textAlign = 'left';
  return toBlob(c);
}
