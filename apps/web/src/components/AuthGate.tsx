import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, Loader2, Server } from 'lucide-react';
import { useAuth } from '../store/auth';
import { useProfiles, AVATARS, COLORS } from '../store/profiles';
import { useSocial } from '../store/social';
import { useSettings } from '../store/settings';
import { checkServer, serverUrl } from '../lib/server';
import { social, socialBase, SocialError } from '../lib/social';
import type { SocialUser } from '../store/social';
import { startSync } from '../lib/sync';
import { MotoMark } from './Logo';

/**
 * Everyone signs in to an Ember account before using the app, so profiles, watchlists and progress
 * are saved on the server and follow them to any device. If the server has no account storage
 * (a bare self-hosted server), Ember runs without accounts.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const token = useAuth((s) => s.token);
  const [mode, setMode] = useState<'checking' | 'auth' | 'local'>(token ? 'auth' : 'checking');
  const server = useSettings((s) => s.serverUrl);

  // Signed in: check the session is still valid, then keep data in sync.
  useEffect(() => {
    if (!token) return;
    let alive = true;
    social<SocialUser>('/me', { token })
      .then((u) => { if (alive) { useAuth.getState().setUser(u); void startSync(token).catch(() => {}); } })
      .catch((e) => { if (alive && e instanceof SocialError && e.status === 401) useAuth.getState().clear(); else void startSync(token).catch(() => {}); });
    return () => { alive = false; };
  }, [token]);

  // Make the signed-in account the Friends identity of the first profile.
  const profiles = useProfiles((s) => s.profiles);
  const accounts = useSocial((s) => s.accounts);
  const user = useAuth((s) => s.user);
  useEffect(() => {
    if (!token || !user || !profiles.length) return;
    if (profiles.some((p) => accounts[p.id]?.user.username === user.username)) return;
    const first = profiles.find((p) => !accounts[p.id]);
    if (first) useSocial.getState().link(first.id, token, user);
  }, [token, user, profiles, accounts]);

  // Not signed in: does this server offer accounts?
  useEffect(() => {
    if (token) return;
    let alive = true;
    setMode('checking');
    checkServer().then((h) => { if (alive) setMode(h && h.social === false ? 'local' : 'auth'); });
    return () => { alive = false; };
  }, [token, server]);

  if (token || mode === 'local') return <>{children}</>;
  if (mode === 'checking') return <div className="grid min-h-screen place-items-center"><Loader2 className="h-8 w-8 animate-spin text-moto-500" /></div>;
  return <AuthScreen />;
}

function AuthScreen() {
  const [tab, setTab] = useState<'signin' | 'signup'>('signup');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const { serverUrl: customServer, setServerUrl } = useSettings();
  const [serverDraft, setServerDraft] = useState(customServer);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const body = tab === 'signup'
        ? { username: username.trim(), password, displayName: displayName.trim() || username.trim(), avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: COLORS[0] }
        : { username: username.trim(), password };
      const res = await social<{ token: string; user: SocialUser }>(tab === 'signup' ? '/register' : '/login', { method: 'POST', json: body, token: '' });
      await startSync(res.token);
      useAuth.getState().signIn(res.token, res.user, socialBase());
      if (!useProfiles.getState().profiles.length) window.location.hash = '#/profiles';
    } catch (x) {
      setErr(x instanceof SocialError ? x.message : `Can't reach the Ember server at ${serverUrl()}. Check your connection.`);
    } finally { setBusy(false); }
  };

  return (
    <div className="safe-top safe-bottom flex min-h-[100dvh] flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top,rgba(229,9,31,.25),transparent_60%)] px-5 py-10">
      <div className="w-full max-w-sm animate-fadeUp">
        <div className="mb-8 flex flex-col items-center text-center">
          <MotoMark size={64} />
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight">{tab === 'signup' ? 'Welcome to Ember' : 'Welcome back'}</h1>
          <p className="mt-2 text-sm text-ink-400">{tab === 'signup' ? 'Create your free account. Your profiles, watchlist and progress follow you to every device.' : 'Sign in to pick up where you left off.'}</p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-full bg-white/5 p-1">
          {(['signup', 'signin'] as const).map((t) => (
            <button key={t} type="button" onClick={() => { setTab(t); setErr(''); }}
              className={`rounded-full py-2 text-sm font-semibold transition ${tab === t ? 'bg-moto-600 text-white' : 'text-ink-300'}`}>{t === 'signup' ? 'Create account' : 'Sign in'}</button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-3">
          {tab === 'signup' && (
            <label className="block text-sm font-semibold">Your name
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} placeholder="e.g. Amani Otieno" autoComplete="name" className="input mt-1.5" />
            </label>
          )}
          <label className="block text-sm font-semibold">Username
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400">@</span>
              <input value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} required minLength={3} maxLength={24}
                autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="amani" className="input pl-8" />
            </div>
          </label>
          <label className="block text-sm font-semibold">Password
            <div className="relative mt-1.5">
              <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8}
                autoComplete={tab === 'signup' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" className="input pr-11" />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-ink-400 hover:text-white" aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
          {err && <p role="alert" className="rounded-xl bg-moto-600/15 px-3 py-2 text-sm text-moto-200">{err}</p>}
          <button className="btn-primary w-full justify-center py-3 text-base" disabled={busy}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : tab === 'signup' ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-ink-400">
          {tab === 'signup' ? <>Already have an account? <button onClick={() => setTab('signin')} className="font-semibold text-moto-400">Sign in</button></>
            : <>New to Ember? <button onClick={() => setTab('signup')} className="font-semibold text-moto-400">Create an account</button></>}
        </p>

        <div className="mt-8 text-center">
          <button onClick={() => setAdvanced(!advanced)} className="inline-flex items-center gap-1.5 text-xs text-ink-400 hover:text-white"><Server className="h-3.5 w-3.5" />Server: {serverUrl().replace(/^https?:\/\//, '')}</button>
          {advanced && (
            <form onSubmit={(e) => { e.preventDefault(); setServerUrl(serverDraft.trim()); }} className="mt-3 flex gap-2">
              <input value={serverDraft} onChange={(e) => setServerDraft(e.target.value)} placeholder="https://your-ember-server.onrender.com" className="input min-w-0 flex-1 text-sm" />
              <button className="btn-ghost px-4 text-sm">Use</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
