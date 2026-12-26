import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, Trash2, Baby } from 'lucide-react';
import { AVATARS, COLORS, newProfile, useProfiles, type Profile } from '../store/profiles';
import { Avatar } from '../components/Avatar';
import { Logo } from '../components/Logo';
import { BackButton } from '../components/BackButton';
import { useAuth } from '../store/auth';

export default function Profiles() {
  const { profiles, select, create, update, remove, activeId } = useProfiles();
  const nav = useNavigate();
  const [managing, setManaging] = useState(false);
  const [editing, setEditing] = useState<Profile | 'new' | null>(profiles.length ? null : 'new');

  const choose = (id: string) => { select(id); nav('/'); };

  return (
    <div className="safe-top relative flex min-h-screen flex-col items-center bg-[radial-gradient(ellipse_at_top,rgba(229,9,31,.18),transparent_60%)] px-4 py-10">
      {!editing && activeId && profiles.some((p) => p.id === activeId) && <BackButton fallback="/" className="absolute left-4 top-4 sm:left-6 sm:top-6" />}
      <Logo />
      {editing ? (
        <ProfileEditor initial={editing === 'new' ? undefined : editing} canCancel={profiles.length > 0}
          onCancel={() => setEditing(null)}
          onDelete={editing !== 'new' ? () => { remove(editing.id); setEditing(null); } : undefined}
          onSave={(p) => {
            if (editing === 'new') { const np = newProfile(p.name, p.avatar, p.color, p.kids); create(np); if (!activeId) choose(np.id); }
            else update(editing.id, p);
            setEditing(null);
          }} />
      ) : (
        <>
          <h1 className="mt-14 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{managing ? 'Manage profiles' : 'Who’s watching?'}</h1>
          <div className="mt-10 flex max-w-3xl flex-wrap justify-center gap-6 sm:gap-8">
            {profiles.map((p) => (
              <button key={p.id} onClick={() => (managing ? setEditing(p) : choose(p.id))} className="group flex w-24 flex-col items-center gap-3 sm:w-32">
                <span className="relative rounded-full transition group-hover:scale-105 group-hover:ring-4 group-hover:ring-moto-500/70">
                  <Avatar profile={p} size={typeof window !== 'undefined' && window.innerWidth < 640 ? 88 : 120} />
                  {managing && <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50"><Pencil /></span>}
                  {p.kids && <span className="absolute -bottom-1 right-0 rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold">KIDS</span>}
                </span>
                <span className="truncate text-sm font-medium text-ink-300 group-hover:text-white">{p.name}</span>
              </button>
            ))}
            {profiles.length < 8 && (
              <button onClick={() => setEditing('new')} className="group flex w-24 flex-col items-center gap-3 sm:w-32">
                <span className="grid h-[88px] w-[88px] place-items-center rounded-full border-2 border-dashed border-white/20 text-ink-400 transition group-hover:border-moto-500 group-hover:text-white sm:h-[120px] sm:w-[120px]"><Plus className="h-8 w-8" /></span>
                <span className="text-sm font-medium text-ink-400">Add profile</span>
              </button>
            )}
          </div>
          {profiles.length > 0 && <button onClick={() => setManaging((m) => !m)} className="btn-ghost mt-12">{managing ? 'Done' : 'Manage profiles'}</button>}
        </>
      )}
    </div>
  );
}

function ProfileEditor({ initial, onSave, onCancel, onDelete, canCancel }: {
  initial?: Profile; canCancel: boolean; onCancel: () => void; onDelete?: () => void;
  onSave: (p: Pick<Profile, 'name' | 'avatar' | 'color' | 'kids'>) => void;
}) {
  const authName = useAuth((s) => s.user?.displayName);
  const [name, setName] = useState(initial?.name ?? (canCancel ? '' : authName?.split(' ')[0] ?? ''));
  const [avatar, setAvatar] = useState(initial?.avatar ?? AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  const [color, setColor] = useState(initial?.color ?? COLORS[0]);
  const [kids, setKids] = useState(initial?.kids ?? false);

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave({ name: name.trim(), avatar, color, kids }); }}
      className="card mt-12 w-full max-w-md p-6 animate-fadeUp">
      <h1 className="font-display text-2xl font-bold">{initial ? 'Edit profile' : canCancel ? 'Add a profile' : 'Welcome to Ember'}</h1>
      {!canCancel && <p className="mt-1 text-sm text-ink-400">Create your profile to start. Each profile gets its own watchlist, favourites, history and calendar.</p>}
      <div className="mt-6 flex justify-center"><Avatar profile={{ avatar, color }} size={104} /></div>
      <label className="mt-6 block text-sm font-semibold">Name
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="e.g. Amani" className="input mt-2" />
      </label>
      <p className="mt-5 text-sm font-semibold">Avatar</p>
      <div className="mt-2 grid grid-cols-6 gap-2">
        {AVATARS.map((a) => <button type="button" key={a} onClick={() => setAvatar(a)} className={`grid aspect-square place-items-center rounded-xl text-2xl transition ${avatar === a ? 'bg-moto-600/30 ring-2 ring-moto-500' : 'bg-white/5 hover:bg-white/10'}`}>{a}</button>)}
      </div>
      <p className="mt-5 text-sm font-semibold">Colour</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {COLORS.map((c) => <button type="button" key={c} onClick={() => setColor(c)} aria-label={c} className={`h-8 w-8 rounded-full transition ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-ink-850' : ''}`} style={{ background: c }} />)}
      </div>
      <label className="mt-5 flex cursor-pointer items-center justify-between rounded-xl bg-white/5 p-3">
        <span className="flex items-center gap-3"><Baby className="h-5 w-5 text-sky-400" /><span><span className="block text-sm font-semibold">Kids profile</span><span className="block text-xs text-ink-400">Family and animation only, kids’ TV channels.</span></span></span>
        <input type="checkbox" checked={kids} onChange={(e) => setKids(e.target.checked)} className="h-5 w-5 accent-moto-600" />
      </label>
      <div className="mt-6 flex gap-3">
        <button className="btn-primary flex-1" disabled={!name.trim()}>{initial ? 'Save' : 'Create profile'}</button>
        {canCancel && <button type="button" onClick={onCancel} className="btn-ghost">Cancel</button>}
        {onDelete && <button type="button" onClick={onDelete} className="btn-icon h-11 w-11 hover:bg-moto-600" aria-label="Delete profile"><Trash2 className="h-4 w-4" /></button>}
      </div>
    </form>
  );
}
