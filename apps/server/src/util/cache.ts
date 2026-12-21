/** Tiny in-memory TTL cache with request de-duplication. */
export class TTLCache<T> {
  private store = new Map<string, { at: number; value: Promise<T> }>();
  constructor(private ttlMs: number, private max = 500) {}

  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.store.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;
    const value = load().catch((e) => { this.store.delete(key); throw e; });
    this.store.set(key, { at: Date.now(), value });
    if (this.store.size > this.max) this.store.delete(this.store.keys().next().value!);
    return value;
  }
}

export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    // "fetch failed" alone says nothing: add the network cause (ENOTFOUND, ECONNRESET, EMFILE…)
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    throw new Error(`${(e as Error).message}${cause ? ` (${cause.code ?? cause.message})` : ''} for ${new URL(url).host}`);
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url.replace(/api_key=[^&]+/, 'api_key=***')}`);
  return res.json() as Promise<T>;
}
