import { Router, type Request, type Response } from 'express';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { engine } from './engine.js';
import { config } from '../config.js';

const MIME: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime',
  avi: 'video/x-msvideo', ts: 'video/mp2t', mp3: 'audio/mpeg', srt: 'text/plain', vtt: 'text/vtt',
};
/** Containers that browsers can play natively. Others go through the ffmpeg remux endpoint. */
const WEB_READY = /\.(mp4|m4v|webm)$/i;

let ffmpegAvailable: boolean | null = null;
function hasFfmpeg(): Promise<boolean> {
  if (ffmpegAvailable !== null) return Promise.resolve(ffmpegAvailable);
  return new Promise((resolve) => {
    const p = spawn(config.ffmpeg, ['-version']);
    p.on('error', () => resolve((ffmpegAvailable = false)));
    p.on('exit', (code) => resolve((ffmpegAvailable = code === 0)));
  });
}

const sources = (req: Request) => ([] as string[]).concat((req.query.tr as string | string[] | undefined) ?? []).map((t) => `tracker:${t}`);
const fileIdx = (v: string | undefined) => (v === undefined || v === '' || v === '-1' ? undefined : Number(v));

export const torrentRouter = Router();

/** Add a torrent (magnet, info hash or .torrent URL) and list its files. */
torrentRouter.post('/', async (req, res) => {
  try {
    const t = await engine.add(req.body ?? {});
    res.json(engine.stats(t));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

torrentRouter.get('/', (_req, res) => res.json(engine.list()));

/**
 * Warm up a torrent before the user presses play: connect to peers and fetch the head of the
 * file. Called by the UI when a details page opens, so "Play" is near-instant.
 */
torrentRouter.post('/:hash/:idx/prefetch', async (req, res) => {
  res.status(202).json({ ok: true });
  try {
    const t = await engine.get(req.params.hash, sources(req));
    const { file } = engine.pickFile(t, fileIdx(req.params.idx));
    engine.focus(t, file);
  } catch { /* best effort */ }
});

torrentRouter.get('/:hash/:idx/stats', async (req, res) => {
  try {
    const t = await engine.get(req.params.hash, sources(req));
    const { file, index } = engine.pickFile(t, fileIdx(req.params.idx));
    res.json({ ...engine.stats(t, file), fileIndex: index, fileName: file.name, webReady: WEB_READY.test(file.name), canRemux: await hasFfmpeg() });
  } catch (e) {
    res.status(504).json({ error: (e as Error).message });
  }
});

/** HTTP range streaming of a file inside a torrent. Works with <video>, VLC, mpv, Chromecast… */
torrentRouter.get('/:hash/:idx', async (req: Request, res: Response) => {
  let t, file;
  try {
    t = await engine.get(req.params.hash, sources(req));
    file = engine.pickFile(t, fileIdx(req.params.idx)).file;
    engine.focus(t, file);
  } catch (e) {
    return res.status(504).json({ error: (e as Error).message });
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  // DLNA TVs (Samsung, LG…) ask for these before they play a video cast to them
  if (req.headers['getcontentfeatures.dlna.org']) {
    res.setHeader('transferMode.dlna.org', 'Streaming');
    res.setHeader('contentFeatures.dlna.org', 'DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000');
  }
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);

  const size = file.length;
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  let start = 0;
  let end = size - 1;
  if (range) {
    if (range[1]) start = Number(range[1]);
    if (range[2]) end = Math.min(Number(range[2]), size - 1);
    else if (!range[1]) start = size - Number(range[2] || 0); // suffix range
    if (start > end || start >= size) {
      res.setHeader('Content-Range', `bytes */${size}`);
      return res.status(416).end();
    }
    res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD') return res.end();

  const stream = file.createReadStream({ start, end });
  stream.once('data', () => engine.firstByte(t));
  const closeReader = engine.reading(t);
  res.on('close', closeReader);
  stream.on('close', closeReader);
  req.on('close', () => stream.destroy());
  const dbg = process.env.DEBUG_STREAM ? { at: Date.now(), sent: 0 } : null;
  if (dbg) stream.on('data', (c: Buffer) => { dbg.sent += c.length; });
  try { await pipeline(stream, res); } catch (e) { if (dbg) console.log(`[stream] ${t.infoHash.slice(0, 8)} ${start}-${end}: ${(e as Error).message} after ${dbg.sent} B, ${Date.now() - dbg.at} ms`); }
  if (dbg) console.log(`[stream] ${t.infoHash.slice(0, 8)} ${start}-${end} done: ${dbg.sent} B of ${end - start + 1}, ${Date.now() - dbg.at} ms`);
});

/** Media info via ffprobe, used to show duration when remuxing. */
torrentRouter.get('/:hash/:idx/probe', async (req, res) => {
  if (!(await hasFfmpeg())) return res.status(501).json({ error: 'ffmpeg not installed' });
  const input = `http://127.0.0.1:${config.port}/api/torrent/${req.params.hash}/${req.params.idx}`;
  const p = spawn(config.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', input]);
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.on('exit', () => {
    try {
      const j = JSON.parse(out);
      const v = j.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
      type S = { codec_type: string; codec_name?: string; channels?: number; tags?: { language?: string; title?: string }; disposition?: { default?: number } };
      const audios = (j.streams as S[]).filter((s) => s.codec_type === 'audio');
      const a = audios[0];
      res.json({
        duration: Number(j.format.duration) || 0, videoCodec: v?.codec_name, pixFmt: v?.pix_fmt, audioCodec: a?.codec_name, height: v?.height,
        // every audio track (dubs, commentary…): `index` is what /remux?a= takes
        audio: audios.map((s, index) => ({ index, lang: s.tags?.language ?? '', title: s.tags?.title ?? '', codec: s.codec_name ?? '', channels: s.channels ?? 0, default: Boolean(s.disposition?.default) })),
      });
    } catch {
      res.status(500).json({ error: 'probe failed' });
    }
  });
});

/**
 * On-the-fly remux to fragmented MP4 for files browsers can't play (MKV, AVI, HEVC…).
 * By default the video is copied (near-zero CPU); `?v=transcode` converts it to H.264 for codecs the
 * browser can't decode (the player decides, from ffprobe's codec and what the browser supports).
 * `?t=<seconds>` starts at an offset so seeking stays responsive.
 */
torrentRouter.get('/:hash/:idx/remux', async (req, res) => {
  if (!(await hasFfmpeg())) return res.status(501).json({ error: 'ffmpeg not installed' });
  const input = `http://127.0.0.1:${config.port}/api/torrent/${req.params.hash}/${req.params.idx}`;
  const t = Math.max(0, Number(req.query.t) || 0);
  const copyVideo = req.query.v !== 'transcode';
  // which audio track (language) to play: index among the file's audio tracks, from /probe
  const audio = Math.min(63, Math.max(0, Math.floor(Number(req.query.a) || 0)));
  const args = [
    '-hide_banner', '-loglevel', 'error',
    ...(t ? ['-ss', String(t)] : []),
    '-i', input,
    '-map', '0:v:0', '-map', `0:a:${audio}?`,
    // Transcoding (HEVC, AV1, 10-bit, XviD…): 8-bit H.264, at most 720p so it keeps up in real time
    // `tag=hvc1`: label copied HEVC the way Chrome and Safari require (ffmpeg writes hev1 by default)
    ...(copyVideo ? ['-c:v', 'copy', ...(req.query.tag === 'hvc1' ? ['-tag:v', 'hvc1'] : [])] : ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '23', '-vf', "scale=-2:'min(720,ih)'", '-pix_fmt', 'yuv420p', '-threads', '0']),
    '-c:a', 'aac', '-ac', '2', '-b:a', '160k',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-f', 'mp4', 'pipe:1',
  ];
  const ff = spawn(config.ffmpeg, args);
  res.setHeader('Content-Type', 'video/mp4');
  ff.stdout.pipe(res);
  ff.on('error', () => res.end());
  req.on('close', () => ff.kill('SIGKILL'));
});

torrentRouter.delete('/:hash', async (req, res) => {
  await engine.remove(req.params.hash);
  res.json({ ok: true });
});
