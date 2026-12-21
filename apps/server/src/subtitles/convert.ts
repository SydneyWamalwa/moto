/** Subtitle helpers: decode legacy encodings and convert SRT to WebVTT (what browsers render). */

export function decodeSubtitle(buf: Buffer): string {
  // Strip a UTF-8 BOM; fall back to Windows-1252 when the bytes aren't valid UTF-8.
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

export function srtToVtt(text: string): string {
  const body = text.replace(/\r\n?/g, '\n').trim();
  if (body.startsWith('WEBVTT')) return body;
  const converted = body
    // 00:01:02,345 --> 00:01:04,000  →  00:01:02.345 --> 00:01:04.000
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
    // drop SSA positioning tags like {\an8}
    .replace(/\{\\[^}]*\}/g, '')
    // cue numbers on their own line are allowed in VTT, but strip them for cleanliness
    .replace(/^\d+\n(?=\d{2}:\d{2})/gm, '');
  return `WEBVTT\n\n${converted}\n`;
}
