/** Where to watch a title legally: a search link on each streaming service's own site. */
const SEARCH: [RegExp, (q: string) => string][] = [
  [/netflix/i, (q) => `https://www.netflix.com/search?q=${q}`],
  [/showmax/i, (q) => `https://www.showmax.com/search?q=${q}`],
  [/prime|amazon/i, (q) => `https://www.primevideo.com/search/ref=atv_nb_sug?phrase=${q}`],
  [/disney/i, (q) => `https://www.disneyplus.com/search?q=${q}`],
  [/apple/i, (q) => `https://tv.apple.com/search?term=${q}`],
  [/hbo|max\b/i, (q) => `https://play.max.com/search?q=${q}`],
  [/hulu/i, (q) => `https://www.hulu.com/search?q=${q}`],
  [/paramount/i, (q) => `https://www.paramountplus.com/search/?q=${q}`],
  [/peacock/i, (q) => `https://www.peacocktv.com/search?q=${q}`],
  [/bbc/i, (q) => `https://www.bbc.co.uk/iplayer/search?q=${q}`],
  [/itv/i, (q) => `https://www.itv.com/watch/search?q=${q}`],
  [/channel 4/i, (q) => `https://www.channel4.com/search?q=${q}`],
  [/sky|now\b/i, (q) => `https://www.nowtv.com/search?q=${q}`],
  [/youtube/i, (q) => `https://www.youtube.com/results?search_query=${q}`],
  [/crunchyroll/i, (q) => `https://www.crunchyroll.com/search?q=${q}`],
  [/tubi/i, (q) => `https://tubitv.com/search/${q}`],
  [/pluto/i, (q) => `https://pluto.tv/search/details?query=${q}`],
  [/dstv/i, (q) => `https://now.dstv.com/search?q=${q}`],
];

export function providerUrl(provider: string, title: string): string | undefined {
  const q = encodeURIComponent(title);
  return SEARCH.find(([re]) => re.test(provider))?.[1](q);
}

/** Pull the info hash and trackers out of a magnet link. */
export function parseMagnet(magnet: string): { infoHash: string; sources: string[] } | null {
  const m = magnet.trim().match(/xt=urn:btih:([a-z0-9]{32,40})/i);
  if (!m) return null;
  let infoHash = m[1].toLowerCase();
  if (infoHash.length === 32) infoHash = base32ToHex(infoHash);
  const sources = [...magnet.matchAll(/[?&]tr=([^&]+)/g)].map((t) => `tracker:${decodeURIComponent(t[1])}`);
  return { infoHash, sources };
}

function base32ToHex(s: string): string {
  const alpha = 'abcdefghijklmnopqrstuvwxyz234567';
  let bits = '';
  for (const c of s.toLowerCase()) bits += alpha.indexOf(c).toString(2).padStart(5, '0');
  let hex = '';
  for (let i = 0; i + 4 <= bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}
