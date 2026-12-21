import { Router } from 'express';

/**
 * "Import from Stremio": signs in to the user's Stremio account just long enough to read the list of
 * addons they installed there, then signs out. Credentials are never stored or logged.
 */
const API = (process.env.STREMIO_API_URL ?? 'https://api.strem.io').replace(/\/+$/, '');

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${API}/api/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({})) as { result?: T; error?: { message?: string } | string };
  if (!r.ok || data.error || !data.result) {
    const msg = typeof data.error === 'string' ? data.error : data.error?.message;
    throw new Error(msg || `Stremio answered ${r.status}`);
  }
  return data.result;
}

interface StremioAddon { transportUrl: string; manifest?: { id?: string; name?: string; description?: string; logo?: string; types?: string[] }; flags?: { official?: boolean; protected?: boolean } }

export const stremioRouter = Router();

const hits = new Map<string, number[]>();
stremioRouter.post('/addons', async (req, res) => {
  const ip = req.ip ?? 'x';
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Too many tries. Wait a minute.' });
  hits.set(ip, [...recent, now]);

  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return res.status(400).json({ error: 'Enter your Stremio email and password.' });
  let authKey: string | undefined;
  try {
    ({ authKey } = await call<{ authKey: string }>('login', { type: 'Login', email, password, facebook: false }));
    const { addons } = await call<{ addons: StremioAddon[] }>('addonCollectionGet', { type: 'AddonCollectionGet', authKey, update: true });
    res.json({
      addons: addons
        .filter((a) => typeof a.transportUrl === 'string' && /^https?:\/\//.test(a.transportUrl))
        .map((a) => ({ url: a.transportUrl, name: a.manifest?.name ?? a.transportUrl, description: a.manifest?.description ?? '', logo: a.manifest?.logo, types: a.manifest?.types ?? [] })),
    });
  } catch (e) {
    const msg = (e as Error).message;
    res.status(/pass|user|email|auth/i.test(msg) ? 401 : 502).json({ error: /pass|user|email|auth/i.test(msg) ? 'Stremio didn’t accept that email and password.' : `Couldn’t reach Stremio: ${msg}` });
  } finally {
    if (authKey) void call('logout', { type: 'Logout', authKey }).catch(() => {});
  }
});
