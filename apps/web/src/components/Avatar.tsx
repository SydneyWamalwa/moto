import type { Profile } from '../store/profiles';

export function Avatar({ profile, size = 40 }: { profile: Pick<Profile, 'avatar' | 'color'>; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full ring-2 ring-white/10"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${profile.color}, ${profile.color}99)`, fontSize: size * 0.5 }}>
      {profile.avatar}
    </span>
  );
}
