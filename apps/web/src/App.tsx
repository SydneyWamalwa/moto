import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Layout } from './components/Layout';
import { useProfiles } from './store/profiles';
import Home from './pages/Home';
import { ShortcutsHelp } from './components/ShortcutsHelp';
import { AuthGate } from './components/AuthGate';
import { UpdatePrompt } from './components/UpdatePrompt';

const Discover = lazy(() => import('./pages/Discover'));
const Admin = lazy(() => import('./pages/Admin'));
const Detail = lazy(() => import('./pages/Detail'));
const Player = lazy(() => import('./pages/Player'));
const LiveTV = lazy(() => import('./pages/LiveTV'));
const Library = lazy(() => import('./pages/Library'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Addons = lazy(() => import('./pages/Addons'));
const Search = lazy(() => import('./pages/Search'));
const Settings = lazy(() => import('./pages/Settings'));
const Profiles = lazy(() => import('./pages/Profiles'));
const People = lazy(() => import('./pages/People'));
const Person = lazy(() => import('./pages/Person'));
const Friends = lazy(() => import('./pages/Friends'));
const UserProfile = lazy(() => import('./pages/UserProfile'));
const OpenPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.OpenPage })));
const More = lazy(() => import('./pages/More'));
const ReplayStory = lazy(() => import('./pages/Replay'));
const ReplayIndex = lazy(() => import('./pages/Replay').then((m) => ({ default: m.ReplayIndex })));

function RequireProfile({ children }: { children: ReactNode }) {
  const active = useProfiles((s) => s.profiles.some((p) => p.id === s.activeId));
  return active ? <>{children}</> : <Navigate to="/profiles" replace />;
}

const Fallback = () => <div className="grid h-[60vh] place-items-center"><Loader2 className="h-8 w-8 animate-spin text-moto-500" /></div>;

export default function App() {
  return (
    // Hash routing works everywhere: web, Electron (file://) and Capacitor.
    <HashRouter>
      {/* Above the sign-in gate, so an old app hears about updates on every screen */}
      <UpdatePrompt />
      <AuthGate>
      <Suspense fallback={<Fallback />}>
        <Routes>
          <Route path="/profiles" element={<Profiles />} />
          <Route path="/watch" element={<RequireProfile><Player /></RequireProfile>} />
          <Route path="/replay/:period" element={<RequireProfile><ReplayStory /></RequireProfile>} />
          <Route element={<RequireProfile><Layout /></RequireProfile>}>
            <Route index element={<Home />} />
            <Route path="discover" element={<Discover />} />
            <Route path="title/:type/:id" element={<Detail />} />
            <Route path="live" element={<LiveTV />} />
            <Route path="library" element={<Library />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="addons" element={<Addons />} />
            <Route path="search" element={<Search />} />
            <Route path="settings" element={<Settings />} />
            <Route path="open" element={<OpenPage />} />
            <Route path="people" element={<People />} />
            <Route path="person/:id" element={<Person />} />
            <Route path="replay" element={<ReplayIndex />} />
            <Route path="friends" element={<Friends />} />
            <Route path="u/:username" element={<UserProfile />} />
            <Route path="more" element={<More />} />
            <Route path="admin" element={<Admin />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <ShortcutsHelp />
      </AuthGate>
    </HashRouter>
  );
}
