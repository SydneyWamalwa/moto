import type { LoadedAddon } from './addons';
import { serverUrl, streamUrl } from './server';

export interface Cue { start: number; end: number; text: string }
export interface SubTrack { id: string; lang: string; label: string; source: string; url?: string; hlsIndex?: number; cues?: Cue[] }

/** ISO 639-2 (used by OpenSubtitles) → ISO 639-1 for display names and matching preferences. */
const ISO3: Record<string, string> = {
  eng: 'en', fre: 'fr', fra: 'fr', spa: 'es', por: 'pt', pob: 'pt-BR', ara: 'ar', swa: 'sw', ger: 'de', deu: 'de', ita: 'it', dut: 'nl', nld: 'nl',
  rus: 'ru', chi: 'zh', zho: 'zh', jpn: 'ja', kor: 'ko', hin: 'hi', tur: 'tr', pol: 'pl', amh: 'am', hau: 'ha', yor: 'yo', ibo: 'ig', zul: 'zu',
  xho: 'xh', som: 'so', afr: 'af', kin: 'rw', lin: 'ln', orm: 'om', tir: 'ti', wol: 'wo', sna: 'sn', nya: 'ny', mlg: 'mg', ell: 'el', gre: 'el',
  heb: 'he', per: 'fa', fas: 'fa', urd: 'ur', ben: 'bn', ind: 'id', may: 'ms', msa: 'ms', vie: 'vi', tha: 'th', swe: 'sv', nor: 'no', dan: 'da',
  fin: 'fi', ces: 'cs', cze: 'cs', hun: 'hu', rum: 'ro', ron: 'ro', ukr: 'uk', bul: 'bg', hrv: 'hr', srp: 'sr', und: 'und',
};
export const toIso1 = (l: string) => ISO3[l.toLowerCase()] ?? l.toLowerCase().split(/[-_]/)[0];

const dn = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'language' }) : null;
export const languageName = (l: string) => {
  const code = toIso1(l);
  if (code === 'und') return 'Unknown language';
  try { return dn?.of(code) ?? l; } catch { return l; }
};

/** Languages offered in Settings (African languages first, then the most common worldwide). */
export const SUBTITLE_LANGUAGES = ['en', 'fr', 'ar', 'pt', 'sw', 'am', 'ha', 'yo', 'ig', 'zu', 'xh', 'so', 'af', 'rw', 'es', 'de', 'it', 'nl', 'ru', 'zh', 'ja', 'ko', 'hi', 'tr', 'pl'];

const ts = (s: string) => {
  const m = s.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/);
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
};

/** Parses WebVTT or SRT into cues. Strips styling tags; keeps line breaks and <i>/<b>. */
export function parseSubtitles(text: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split(/\n{2,}/);
  for (const b of blocks) {
    const lines = b.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, z] = lines[i].split('-->');
    const start = ts(a), end = ts(z);
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    const body = lines.slice(i + 1).join('\n')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/<(?!\/?[ib]>)[^>]+>/g, '')
      .trim();
    if (body) cues.push({ start, end, text: body });
  }
  return cues.sort((x, y) => x.start - y.start);
}

/** Cues visible at time t (seconds), with a user delay applied. */
export function activeCues(cues: Cue[], t: number, delay: number): Cue[] {
  const time = t - delay;
  // binary search for the first cue that could still be showing
  let lo = 0, hi = cues.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cues[mid].start <= time) lo = mid + 1; else hi = mid; }
  const out: Cue[] = [];
  for (let k = lo - 1; k >= 0 && k >= lo - 8; k--) if (cues[k].end >= time) out.unshift(cues[k]);
  return out;
}

const supportsSubs = (a: LoadedAddon, type: string, id: string) => a.manifest.resources.some((r) => {
  if (typeof r === 'string') return r === 'subtitles' && a.manifest.types.includes(type);
  return r.name === 'subtitles' && r.types.includes(type) && (!r.idPrefixes || r.idPrefixes.some((p) => id.startsWith(p)));
});

/** Subtitles from every installed subtitles addon (e.g. OpenSubtitles), converted to VTT by the Ember server. */
export async function fetchAddonSubtitles(addons: LoadedAddon[], type: string, id: string): Promise<SubTrack[]> {
  const results = await Promise.allSettled(addons.filter((a) => supportsSubs(a, type, id)).map(async (a) => {
    const r = await fetch(`${a.base}/subtitles/${type}/${encodeURIComponent(id)}.json`, { signal: AbortSignal.timeout(15000) });
    const j = (await r.json()) as { subtitles?: { id: string; url: string; lang: string }[] };
    return (j.subtitles ?? []).map((s, i) => ({
      id: `${a.manifest.id}:${s.id ?? i}`, lang: s.lang, label: languageName(s.lang), source: a.manifest.name,
      url: `${serverUrl()}/api/subtitles/convert?url=${encodeURIComponent(s.url)}`,
    }));
  }));
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

/** .srt / .vtt files shipped inside the torrent. */
export async function fetchTorrentSubtitles(infoHash: string): Promise<SubTrack[]> {
  try {
    const r = await fetch(`${streamUrl()}/api/subtitles/torrent/${infoHash}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    const files = (await r.json()) as { index: number; name: string; lang: string }[];
    return files.map((f) => ({ id: `torrent:${f.index}`, lang: f.lang, label: `${languageName(f.lang)} · ${f.name}`, source: 'In torrent', url: `${streamUrl()}/api/subtitles/torrent/${infoHash}/${f.index}.vtt` }));
  } catch { return []; }
}

export async function loadCues(track: SubTrack): Promise<Cue[]> {
  if (track.cues) return track.cues;
  const r = await fetch(track.url!, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('Could not load subtitles');
  return parseSubtitles(await r.text());
}

/** Sort: preferred language first, then by language name. */
export function sortTracks(tracks: SubTrack[], preferred: string) {
  const p = toIso1(preferred);
  return [...tracks].sort((a, b) => Number(toIso1(b.lang) === p) - Number(toIso1(a.lang) === p) || a.label.localeCompare(b.label));
}
