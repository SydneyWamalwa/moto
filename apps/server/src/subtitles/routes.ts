import { Router } from 'express';
import { decodeSubtitle, srtToVtt } from './convert.js';
import { engine } from '../torrent/engine.js';

/**
 * Subtitles in any language:
 *  - /api/subtitles/convert?url=…       → any SRT/VTT URL (e.g. from the OpenSubtitles addon) as WebVTT with CORS
 *  - /api/subtitles/torrent/:hash        → subtitle files shipped inside a torrent (.srt/.vtt)
 *  - /api/subtitles/torrent/:hash/:idx.vtt → one of those files as WebVTT
 */
export const subtitlesRouter = Router();
const MAX = 5 * 1024 * 1024;
const SUB_EXT = /\.(srt|vtt)$/i;

const send = (res: import('express').Response, vtt: string) => {
  res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(vtt);
};

subtitlesRouter.get('/convert', async (req, res) => {
  const url = String(req.query.url ?? '');
  if (!/^https?:\/\//.test(url)) return res.status(400).end();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Ember/0.1' } });
    if (!r.ok) return res.status(502).end();
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX) return res.status(413).end();
    send(res, srtToVtt(decodeSubtitle(buf)));
  } catch {
    res.status(502).end();
  }
});

/** Guess a language from names like "Movie.2020.French.srt", "eng.srt" or "Subs/2_English.srt". */
function guessLang(name: string) {
  const base = name.toLowerCase();
  const table: [RegExp, string][] = [
    [/\b(eng|english|en)\b/, 'eng'], [/\b(fre|fra|french|fr)\b/, 'fre'], [/\b(spa|spanish|es)\b/, 'spa'], [/\b(por|portuguese|pt|pob|brazilian)\b/, 'por'],
    [/\b(ara|arabic|ar)\b/, 'ara'], [/\b(swa|swahili|sw)\b/, 'swa'], [/\b(ger|deu|german|de)\b/, 'ger'], [/\b(ita|italian|it)\b/, 'ita'],
    [/\b(amh|amharic)\b/, 'amh'], [/\b(hau|hausa)\b/, 'hau'], [/\b(yor|yoruba)\b/, 'yor'], [/\b(zul|zulu)\b/, 'zul'], [/\b(som|somali)\b/, 'som'],
  ];
  return table.find(([re]) => re.test(base.replace(/[._\-/]/g, ' ')))?.[1] ?? 'und';
}

subtitlesRouter.get('/torrent/:hash', async (req, res) => {
  try {
    const t = await engine.get(req.params.hash);
    res.json(t.files.map((f, i) => ({ index: i, name: f.name, path: f.path, size: f.length }))
      .filter((f) => SUB_EXT.test(f.name) && f.size < MAX)
      .map((f) => ({ ...f, lang: guessLang(f.path) })));
  } catch (e) {
    res.status(504).json({ error: (e as Error).message });
  }
});

subtitlesRouter.get('/torrent/:hash/:idx.vtt', async (req, res) => {
  try {
    const t = await engine.get(req.params.hash);
    const f = t.files[Number(req.params.idx)];
    if (!f || !SUB_EXT.test(f.name) || f.length > MAX) return res.status(404).end();
    f.select();
    const chunks: Buffer[] = [];
    for await (const c of f.createReadStream()) chunks.push(c as Buffer);
    send(res, srtToVtt(decodeSubtitle(Buffer.concat(chunks))));
  } catch {
    res.status(504).end();
  }
});
