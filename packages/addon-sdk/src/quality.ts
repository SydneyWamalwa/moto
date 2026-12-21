import type { Quality, Stream } from './types.js';

const RULES: [RegExp, Quality][] = [
  [/\b(2160p|4k|uhd)\b/i, '4K'],
  [/\b1080p?\b|full ?hd|\bfhd\b/i, '1080p'],
  [/\b720p?\b|\bhd\b/i, '720p'],
  [/\b(480p|576p|dvdrip)\b/i, '480p'],
  [/\b(360p|240p|sd|cam|ts)\b/i, 'SD'],
  [/\blive\b/i, 'Live'],
];

/** Best-effort quality detection from a stream's name/title. */
export function detectQuality(s: Pick<Stream, 'name' | 'title' | 'description' | 'quality'>): Quality {
  if (s.quality) return s.quality;
  const text = [s.name, s.title, s.description].filter(Boolean).join(' ');
  for (const [re, q] of RULES) if (re.test(text)) return q;
  return 'Unknown';
}

export const QUALITY_ORDER: Quality[] = ['4K', '1080p', '720p', '480p', 'SD', 'Live', 'Unknown'];
