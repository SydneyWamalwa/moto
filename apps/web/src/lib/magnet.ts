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
