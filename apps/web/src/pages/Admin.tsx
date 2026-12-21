import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, CheckCircle2, Clock, Download, HardDrive, Loader2, Play, RefreshCw, Server, ShieldAlert, Users, XCircle, Table2, BarChart3 } from 'lucide-react';
import { useAuth } from '../store/auth';
import { socialBase } from '../lib/social';

interface Overview {
  generatedAt: number;
  admins: string[];
  users: { total: number; new1: number; new7: number; new30: number; active1: number; active7: number; active30: number; follows: number;
    recent: { username: string; name: string; avatar: string; joined: number; lastSeen: number | null; hours: number }[] };
  watch: { hoursToday: number; hours7: number; hours30: number; hoursAll: number;
    daily: { day: string; hours: number; users: number; signups: number }[];
    top: { id: string; type: string; name: string; poster: string | null; hours: number; viewers: number }[];
    now: { username: string; avatar: string; name: string; type: string; episode: string | null; position: number; duration: number; startedAt: number }[] };
  server: { uptime: number; node: string; commit: string | null; memory: { rss: number; heapUsed: number; systemTotal: number; systemFree: number };
    load: number[]; cpus: number; catalogs: string | null;
    torrents: { name: string; peers: number; down: number; up: number; progress: number }[];
    errors: { at: number; message: string }[] };
}
interface Check { name: string; ok: boolean; status: number; ms: number; error?: string }
interface Downloads { releases: { tag: string; published: string; assets: { name: string; downloads: number; size: number }[] }[]; totals: { windows: number; android: number } }

const adminBase = () => socialBase().replace(/\/api\/social$/, '/api/admin');
const fmtN = (n: number) => n.toLocaleString();
const fmtH = (h: number) => (h >= 10 ? `${Math.round(h).toLocaleString()} h` : h >= 1 ? `${h.toFixed(1)} h` : `${Math.round(h * 60)} min`);
const fmtMB = (b: number) => `${Math.round(b / 1048576).toLocaleString()} MB`;
const ago = (t: number | null) => {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
};
const dur = (s: number) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Platform dashboard for admins (ADMIN_USERS on the server, or the first account). */
export default function Admin() {
  const token = useAuth((s) => s.token);
  const [data, setData] = useState<Overview | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [downloads, setDownloads] = useState<Downloads | null>(null);
  const [err, setErr] = useState<{ status: number; message: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const get = async <T,>(path: string) => {
      const r = await fetch(`${adminBase()}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error ?? `HTTP ${r.status}`), { status: r.status });
      return j as T;
    };
    try {
      setData(await get<Overview>('/overview'));
      setErr(null);
      void get<{ checks: Check[] }>('/checks').then((c) => setChecks(c.checks)).catch(() => {});
      void get<Downloads>('/downloads').then(setDownloads).catch(() => {});
    } catch (e) {
      setErr({ status: (e as { status?: number }).status ?? 0, message: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  if (!token) return <Gate icon={<ShieldAlert className="h-6 w-6" />} title="Admin" text="Sign in with your admin account to see the dashboard."><Link to="/settings" className="btn-primary">Go to sign in</Link></Gate>;
  if (err && !data) return <Gate icon={<ShieldAlert className="h-6 w-6" />} title={err.status === 403 ? 'Not an admin' : 'Can’t load the dashboard'} text={err.message}><button onClick={() => void load()} className="btn-ghost"><RefreshCw className="h-4 w-4" />Try again</button></Gate>;
  if (!data) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-8 w-8 animate-spin text-ink-400" /></div>;

  const { users, watch, server } = data;
  const memPct = server.memory.rss / server.memory.systemTotal;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-16 pt-2 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Platform</h1>
          <p className="text-sm text-ink-400">Updated {new Date(data.generatedAt).toLocaleTimeString()} · refreshes every 30 s · admins: {data.admins.join(', ')}</p>
        </div>
        <button onClick={() => void load()} className="btn-ghost" disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Refresh</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={<Users className="h-4 w-4" />} label="Accounts" value={fmtN(users.total)} sub={`+${users.new7} this week · +${users.new1} today`} />
        <Stat icon={<Activity className="h-4 w-4" />} label="Active watchers" value={fmtN(users.active7)} sub={`7 days · ${users.active1} today · ${users.active30} in 30 days`} />
        <Stat icon={<Clock className="h-4 w-4" />} label="Watch time" value={fmtH(watch.hours7)} sub={`7 days · ${fmtH(watch.hoursToday)} today · ${fmtH(watch.hoursAll)} all time`} />
        <Stat icon={<Play className="h-4 w-4" />} label="Watching now" value={fmtN(watch.now.length)} sub={`${server.torrents.length} torrents on the server`} live={watch.now.length > 0} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Watch time per day" sub="Last 30 days">
          <Bars data={watch.daily.map((d) => ({ label: d.day, value: d.hours, extra: `${d.users} watcher${d.users === 1 ? '' : 's'}` }))} format={fmtH} unit="Hours watched" />
        </Panel>
        <Panel title="New accounts per day" sub={`Last 30 days · ${users.new30} total`}>
          <Bars data={watch.daily.map((d) => ({ label: d.day, value: d.signups }))} format={(n) => `${n} new`} unit="New accounts" />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Watching now" sub="Live from the apps' heartbeats" className="lg:col-span-1">
          {watch.now.length ? (
            <ul className="space-y-3">
              {watch.now.map((n, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-lg">{n.avatar}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{n.name}{n.episode && <span className="font-normal text-ink-400"> · {n.episode}</span>}</p>
                    <p className="text-xs text-ink-400">@{n.username} · started {ago(n.startedAt)}</p>
                    {n.duration > 0 && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-moto-500" style={{ width: `${Math.min(100, (n.position / n.duration) * 100)}%` }} /></div>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty text="Nobody is watching right now." />}
        </Panel>

        <Panel title="Most watched" sub="Last 7 days" className="lg:col-span-2">
          {watch.top.length ? (
            <ol className="grid gap-2 sm:grid-cols-2">
              {watch.top.map((t, i) => (
                <li key={t.id}>
                  <Link to={`/title/${t.type}/${t.id}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/5">
                    <span className="w-5 text-right text-sm font-bold tabular-nums text-ink-400">{i + 1}</span>
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-ink-800">{t.poster && <img src={t.poster} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{t.name}</p>
                      <p className="text-xs text-ink-400">{fmtH(t.hours)} · {t.viewers} viewer{t.viewers === 1 ? '' : 's'}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
          ) : <Empty text="No watch activity this week yet." />}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent accounts" sub={`${users.follows} follows between members`} className="lg:col-span-2">
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider text-ink-400"><th className="px-2 pb-2 font-semibold">Member</th><th className="px-2 pb-2 font-semibold">Joined</th><th className="px-2 pb-2 font-semibold">Last watched</th><th className="px-2 pb-2 text-right font-semibold">Watch time</th></tr></thead>
              <tbody>
                {users.recent.map((u) => (
                  <tr key={u.username} className="border-t border-white/5">
                    <td className="px-2 py-2"><Link to={`/u/${u.username}`} className="flex items-center gap-2 hover:text-moto-400"><span className="text-lg">{u.avatar}</span><span className="font-semibold">{u.name}</span><span className="text-ink-400">@{u.username}</span></Link></td>
                    <td className="px-2 py-2 text-ink-300">{ago(u.joined)}</td>
                    <td className="px-2 py-2 text-ink-300">{ago(u.lastSeen)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-ink-300">{fmtH(u.hours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="App downloads" sub="From GitHub releases">
          {downloads ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <MiniStat label="Windows" value={fmtN(downloads.totals.windows)} />
                <MiniStat label="Android" value={fmtN(downloads.totals.android)} />
              </div>
              <ul className="mt-4 space-y-2 text-sm">
                {downloads.releases.slice(0, 4).map((r) => (
                  <li key={r.tag}>
                    <p className="font-semibold">{r.tag} <span className="font-normal text-ink-400">· {new Date(r.published).toLocaleDateString()}</span></p>
                    {r.assets.map((a) => <p key={a.name} className="flex justify-between text-xs text-ink-400"><span className="truncate">{a.name} · {fmtMB(a.size)}</span><span className="tabular-nums text-ink-300">{fmtN(a.downloads)}</span></p>)}
                  </li>
                ))}
              </ul>
            </>
          ) : <Loading />}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Services" sub="Checked from the server · cached 1 min">
          {checks ? (
            <ul className="space-y-2">
              {checks.map((c) => (
                <li key={c.name} className="flex items-center gap-2 text-sm">
                  {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-moto-500" />}
                  <span className="min-w-0 flex-1 truncate" title={c.error}>{c.name}{!c.ok && <span className="text-ink-400"> · {c.error ?? `HTTP ${c.status}`}</span>}</span>
                  <span className={`tabular-nums text-xs ${c.ms > 3000 ? 'text-amber-300' : 'text-ink-400'}`}>{c.ok ? 'Up' : 'Down'} · {c.ms} ms</span>
                </li>
              ))}
            </ul>
          ) : <Loading />}
        </Panel>

        <Panel title="Server" sub={`${server.node}${server.commit ? ` · build ${server.commit}` : ''}`}>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item icon={<Server className="h-4 w-4" />} k="Up for" v={dur(server.uptime)} />
            <Item icon={<Activity className="h-4 w-4" />} k="CPU load" v={`${server.load[0].toFixed(2)} on ${server.cpus} core${server.cpus === 1 ? '' : 's'}`} warn={server.load[0] > server.cpus} />
            <Item icon={<HardDrive className="h-4 w-4" />} k="Memory" v={`${fmtMB(server.memory.rss)} (${Math.round(memPct * 100)}%)`} warn={memPct > 0.8} />
            <Item icon={<Download className="h-4 w-4" />} k="Catalogs" v={server.catalogs ? server.catalogs.toUpperCase() : 'off'} warn={!server.catalogs} />
          </dl>
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-ink-400">Torrents on the server</p>
          {server.torrents.length ? (
            <ul className="space-y-1.5 text-xs">
              {server.torrents.slice(0, 6).map((t, i) => (
                <li key={i} className="flex justify-between gap-2"><span className="truncate text-ink-300">{t.name}</span><span className="shrink-0 tabular-nums text-ink-400">{t.peers} peers · {(t.down / 1e6).toFixed(1)} MB/s</span></li>
              ))}
            </ul>
          ) : <p className="text-xs text-ink-400">None right now.</p>}
        </Panel>

        <Panel title="Recent errors" sub="Since the server last started">
          {server.errors.length ? (
            <ul className="max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
              {server.errors.map((e, i) => (
                <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" /><span className="min-w-0 flex-1 break-words text-ink-300">{e.message}<span className="block text-ink-400">{ago(e.at)}</span></span></li>
              ))}
            </ul>
          ) : <Empty text="No errors. All quiet." />}
        </Panel>
      </div>
    </div>
  );
}

function Gate({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="grid min-h-[60vh] place-items-center px-4">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-moto-600/15 text-moto-400">{icon}</div>
        <h1 className="font-display text-2xl font-extrabold">{title}</h1>
        <p className="mb-5 mt-2 text-sm text-ink-300">{text}</p>
        {children}
      </div>
    </div>
  );
}

function Panel({ title, sub, className = '', children }: { title: string; sub?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-ink-850 p-5 ${className}`}>
      <h2 className="font-display text-base font-bold">{title}</h2>
      {sub && <p className="mb-4 text-xs text-ink-400">{sub}</p>}
      {children}
    </section>
  );
}

function Stat({ icon, label, value, sub, live }: { icon: React.ReactNode; label: string; value: string; sub: string; live?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-ink-850 p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-400">{icon}{label}{live && <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-moto-500" />}</p>
      <p className="mt-2 font-display text-3xl font-extrabold tabular-nums tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-ink-400">{sub}</p>
    </div>
  );
}

const MiniStat = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-ink-400">{label}</p><p className="font-display text-2xl font-extrabold tabular-nums">{value}</p></div>
);
const Item = ({ icon, k, v, warn }: { icon: React.ReactNode; k: string; v: string; warn?: boolean }) => (
  <div><dt className="flex items-center gap-1.5 text-xs text-ink-400">{icon}{k}</dt><dd className={`mt-0.5 font-semibold tabular-nums ${warn ? 'text-amber-300' : ''}`}>{v}</dd></div>
);
const Empty = ({ text }: { text: string }) => <p className="py-6 text-center text-sm text-ink-400">{text}</p>;
const Loading = () => <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>;

/** One-series daily bar chart: thin bars, 2px gaps, rounded tops on a shared baseline, hover tooltip, table view. */
function Bars({ data, format, unit }: { data: { label: string; value: number; extra?: string }[]; format: (n: number) => string; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(...data.map((d) => d.value), 0);
  const total = data.reduce((s, d) => s + d.value, 0);
  const h = hover !== null ? data[hover] : null;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm"><span className="font-display text-xl font-extrabold tabular-nums">{format(total)}</span><span className="text-ink-400"> in 30 days</span></p>
        <button onClick={() => setTable(!table)} className="btn-icon h-8 w-8 bg-transparent text-ink-400 hover:text-white" aria-label={table ? 'Show chart' : 'Show as table'} title={table ? 'Show chart' : 'Show as table'}>
          {table ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
        </button>
      </div>
      {table ? (
        <div className="max-h-56 overflow-y-auto text-sm">
          <table className="w-full"><thead><tr className="text-left text-xs text-ink-400"><th className="pb-1 font-semibold">Day</th><th className="pb-1 text-right font-semibold">{unit}</th></tr></thead>
            <tbody>{[...data].reverse().map((d) => <tr key={d.label} className="border-t border-white/5"><td className="py-1 text-ink-300">{shortDay(d.label)}</td><td className="py-1 text-right tabular-nums">{format(d.value)}{d.extra ? <span className="text-ink-400"> · {d.extra}</span> : null}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          {/* recessive guide at the top value */}
          <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-white/10" />
          {max > 0 && <span className="pointer-events-none absolute -top-2 right-0 bg-ink-850 pl-1 text-[10px] tabular-nums text-ink-400">{format(max)}</span>}
          <div className="flex h-40 items-end gap-[2px] border-b border-white/15" onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => (
              <div key={d.label} className="flex h-full flex-1 cursor-default items-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                aria-label={`${shortDay(d.label)}: ${format(d.value)}`}>
                <div className={`w-full rounded-t-[4px] transition-colors ${hover === i ? 'bg-moto-400' : 'bg-moto-500'}`}
                  style={{ height: d.value > 0 && max > 0 ? `${Math.max(2, (d.value / max) * 100)}%` : '0' }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-ink-400"><span>{shortDay(data[0].label)}</span><span>Today</span></div>
          {h && hover !== null && (
            <div className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-ink-900 px-2.5 py-1.5 text-xs shadow-xl"
              style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}>
              <p className="font-semibold">{shortDay(h.label)}</p>
              <p className="tabular-nums text-ink-300">{format(h.value)}{h.extra ? ` · ${h.extra}` : ''}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
