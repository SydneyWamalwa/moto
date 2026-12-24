/** Plays a video on a DLNA TV (Samsung, LG, Sony…) through its AVTransport service. */
import type { CastDevice } from './discover.js';
import { decodeXml } from './discover.js';
import type { CastStatus, MediaInfo } from './session.js';

const AVT = 'urn:schemas-upnp-org:service:AVTransport:1';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function soap(d: CastDevice, action: string, args: string): Promise<string> {
  const body = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${AVT}"><InstanceID>0</InstanceID>${args}</u:${action}></s:Body></s:Envelope>`;
  const res = await fetch(d.controlUrl!, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${AVT}#${action}"` },
    body,
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`The TV refused ${action} (${/<errorDescription>([^<]*)/i.exec(text)?.[1] ?? res.status})`);
  return text;
}

const hms = (s: number) => {
  s = Math.max(0, Math.floor(s));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const secs = (t?: string) => {
  const m = /^(\d+):(\d+):(\d+)/.exec(t ?? '');
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
};

export async function dlnaPlay(d: CastDevice, media: MediaInfo) {
  const didl = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="0" parentID="-1" restricted="1"><dc:title>${esc(media.title)}</dc:title><upnp:class>object.item.videoItem.movie</upnp:class><res protocolInfo="http-get:*:${media.contentType}:*">${esc(media.url)}</res></item></DIDL-Lite>`;
  await soap(d, 'Stop', '').catch(() => {}); // some TVs refuse a new video while one is loaded
  await soap(d, 'SetAVTransportURI', `<CurrentURI>${esc(media.url)}</CurrentURI><CurrentURIMetaData>${esc(didl)}</CurrentURIMetaData>`);
  await soap(d, 'Play', '<Speed>1</Speed>');
  if (media.startAt > 5) void seekWhenPlaying(d, media.startAt);
}

/** Most TVs only accept a seek once the video is playing. */
async function seekWhenPlaying(d: CastDevice, t: number) {
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const s = await dlnaStatus(d).catch(() => null);
    if (s?.state === 'playing') { await dlnaSeek(d, t).catch(() => {}); return; }
  }
}

export const dlnaPause = (d: CastDevice) => soap(d, 'Pause', '').then(() => {});
export const dlnaResume = (d: CastDevice) => soap(d, 'Play', '<Speed>1</Speed>').then(() => {});
export const dlnaStop = (d: CastDevice) => soap(d, 'Stop', '').then(() => {});
export const dlnaSeek = (d: CastDevice, t: number) => soap(d, 'Seek', `<Unit>REL_TIME</Unit><Target>${hms(t)}</Target>`).then(() => {});

export async function dlnaStatus(d: CastDevice): Promise<CastStatus> {
  const [pos, info] = await Promise.all([soap(d, 'GetPositionInfo', ''), soap(d, 'GetTransportInfo', '')]);
  const tag = (name: string, s: string) => decodeXml(new RegExp(`<${name}>([^<]*)</${name}>`, 'i').exec(s)?.[1] ?? '');
  const state = tag('CurrentTransportState', info);
  return {
    state: state === 'PLAYING' ? 'playing' : state === 'PAUSED_PLAYBACK' ? 'paused' : state === 'TRANSITIONING' ? 'loading' : 'idle',
    time: secs(tag('RelTime', pos)),
    duration: secs(tag('TrackDuration', pos)) || undefined,
  };
}
