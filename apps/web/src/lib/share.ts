/**
 * Sharing to stories and posts.
 *
 * - Phones (browser or app): the system share sheet with the image attached. WhatsApp
 *   (Status), Instagram (Stories/Feed), X, Facebook, TikTok, Snapchat… all appear there.
 * - Native app (Capacitor): the Share plugin, since Android WebViews lack navigator.share.
 * - Desktop: X and WhatsApp web intents with text and link, plus downloading the image.
 */
export type ShareTarget = 'system' | 'whatsapp' | 'x' | 'instagram' | 'download';

interface NativePlugins {
  Filesystem?: { writeFile: (o: { path: string; data: string; directory: string }) => Promise<{ uri: string }> };
  Share?: { share: (o: { title?: string; text?: string; url?: string; files?: string[] }) => Promise<unknown> };
}
interface CapacitorGlobal { isNativePlatform?: () => boolean; Plugins?: NativePlugins }
const cap = () => (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
const isNative = () => Boolean(cap()?.isNativePlatform?.() && cap()?.Plugins?.Share && cap()?.Plugins?.Filesystem);

export function canShareFiles() {
  if (isNative()) return true;
  try {
    const f = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' });
    return Boolean(navigator.canShare?.({ files: [f] }));
  } catch { return false; }
}

const blobToBase64 = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(b); });

export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Opens the system share sheet with the image. Returns false when the platform can't share files. */
export async function shareImage(blob: Blob, filename: string, text: string, url?: string): Promise<boolean> {
  if (isNative()) {
    // Native plugins (@capacitor/share, @capacitor/filesystem in apps/mobile), exposed by the Capacitor bridge.
    const { Filesystem, Share } = cap()!.Plugins!;
    const { uri } = await Filesystem!.writeFile({ path: filename, data: await blobToBase64(blob), directory: 'CACHE' });
    try { await Share!.share({ title: 'Ember', text, url, files: [uri] }); } catch { /* cancelled */ }
    return true;
  }
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: url ? `${text} ${url}` : text }); } catch { /* cancelled */ }
    return true;
  }
  return false;
}

export function shareLink(target: 'whatsapp' | 'x', text: string, url?: string) {
  const full = url ? `${text} ${url}` : text;
  const href = target === 'whatsapp'
    ? `https://wa.me/?text=${encodeURIComponent(full)}`
    : `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}${url ? `&url=${encodeURIComponent(url)}` : ''}&hashtags=WatchOnEmber`;
  window.open(href, '_blank', 'noopener');
}

/** A public link for a title, when there is one worth sharing. */
export function publicLink(id: string, type: string): string | undefined {
  if (/^tt\d+/.test(id)) return `https://www.imdb.com/title/${id.split(':')[0]}/`;
  if (id.startsWith('trakt:')) { const [, k, tid] = id.split(':'); return `https://trakt.tv/${k === 'movie' ? 'movies' : 'shows'}/${tid}`; }
  if (id.startsWith('tmdb:')) return `https://www.themoviedb.org/${type === 'series' ? 'tv' : 'movie'}/${id.split(':')[1]}`;
  if (/^https?:/.test(location.origin) && !/localhost|127\.0\.0\.1/.test(location.hostname)) return `${location.origin}${location.pathname}#/title/${type}/${encodeURIComponent(id)}`;
  return undefined;
}
