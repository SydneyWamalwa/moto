/**
 * TV mode: Ember on Android TV, Google TV, Fire TV and TV boxes, driven by a remote.
 * The arrow keys move focus to the nearest control in that direction (spatial navigation),
 * OK/Enter presses it, and the remote's Back goes back. Focus is drawn large and red so it
 * can be seen from the sofa.
 */
const KEY = 'moto.tv';

type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string };
const capacitor = () => (window as unknown as { Capacitor?: Cap }).Capacitor;

export function isTv(): boolean {
  const forced = new URLSearchParams(location.search).get('tv');
  if (forced === '1' || forced === '0') localStorage.setItem(KEY, forced);
  const saved = localStorage.getItem(KEY);
  if (saved) return saved === '1';
  const ua = navigator.userAgent;
  if (/\b(AFT\w*|BRAVIA|GoogleTV|Android TV|SmartTV|SMART-TV|Tizen|Web0S|webOS|HbbTV|CrKey)\b/i.test(ua)) return true;
  // The Android app on a device with no touchscreen and no mouse is a TV or a box
  const android = capacitor()?.isNativePlatform?.() && capacitor()?.getPlatform?.() === 'android';
  return Boolean(android && matchMedia('(pointer: none)').matches && !('ontouchstart' in window && navigator.maxTouchPoints > 0));
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), video[controls]';

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && !el.closest('[aria-hidden="true"], [inert]');
}

type Dir = 'left' | 'right' | 'up' | 'down';

/** The best candidate in a direction: close along the axis, with sideways drift penalised. */
function nearest(from: DOMRect, dir: Dir, scope: ParentNode): HTMLElement | null {
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of scope.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el === document.activeElement || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    let along: number;
    let across: number;
    switch (dir) {
      case 'right': along = r.left - from.right; across = Math.abs(y - cy); if (x <= cx + 1) continue; break;
      case 'left': along = from.left - r.right; across = Math.abs(y - cy); if (x >= cx - 1) continue; break;
      case 'down': along = r.top - from.bottom; across = Math.abs(x - cx); if (y <= cy + 1) continue; break;
      default: along = from.top - r.bottom; across = Math.abs(x - cx); if (y >= cy - 1) continue;
    }
    // Overlapping in the cross axis (same row/column) is strongly preferred
    const overlap = dir === 'left' || dir === 'right'
      ? Math.min(r.bottom, from.bottom) - Math.max(r.top, from.top)
      : Math.min(r.right, from.right) - Math.max(r.left, from.left);
    const score = Math.max(along, 0) + across * (overlap > 0 ? 0.3 : 2.5);
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}

/** Dialogs and drawers keep focus inside them. */
const scopeFor = (el: Element | null): ParentNode => (el?.closest('[role="dialog"], [aria-modal="true"]') as ParentNode | null) ?? document;

const DIRS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

function onKey(e: KeyboardEvent) {
  const dir = DIRS[e.key];
  if (!dir || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const active = document.activeElement as HTMLElement | null;
  const typing = active && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range'].includes((active as HTMLInputElement).type)));
  if (typing && (dir === 'left' || dir === 'right')) return; // moving the text cursor
  if (active?.tagName === 'INPUT' && (active as HTMLInputElement).type === 'range' && (dir === 'left' || dir === 'right')) return;
  if (active?.tagName === 'SELECT') return;
  // In the player with nothing focused, the arrows seek and change the volume (its own shortcuts)
  if (location.pathname === '/watch' && (!active || active === document.body)) return;

  const hasFocus = active && active !== document.body && visible(active);
  const from = hasFocus ? active!.getBoundingClientRect() : new DOMRect(innerWidth / 2, dir === 'up' ? innerHeight : 0, 0, 0);
  const next = nearest(from, dir, scopeFor(hasFocus ? active : null));
  if (!next) return;
  e.preventDefault();
  e.stopPropagation();
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  // Rows scroll sideways: keep the focused card away from the edges
  const row = next.closest('.scroll-row');
  if (row) next.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

export function setupTv() {
  if (!isTv()) return false;
  document.documentElement.classList.add('tv');
  // Capture phase, so it runs before page shortcuts; the player keeps its own keys (see above)
  window.addEventListener('keydown', onKey, true);
  // Something to start from: the first control in the main content
  const first = () => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const el = [...document.querySelectorAll<HTMLElement>(`main ${FOCUSABLE}`)].find(visible);
    el?.focus({ preventScroll: true });
  };
  window.setTimeout(first, 2500);
  return true;
}
