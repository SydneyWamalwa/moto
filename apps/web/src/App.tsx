import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Layout } from './components/Layout';
import { useProfiles } from './store/profiles';
import Home from './pages/Home';

const Discover = lazy(() => import('./pages/Discover'));
const Detail = lazy(() => import('./pages/Detail'));
const Player = lazy(() => import('./pages/Player'));
const LiveTV = lazy(() => import('./pages/LiveTV'));
const Library = lazy(() => import('./pages/Library'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Addons = lazy(() => import('./pages/Addons'));
const Search = lazy(() => import('./pages/Search'));
const Settings = lazy(() => import('./pages/Settings'));
const Profiles = lazy(() => import('./pages/Profiles'));

function RequireProfile({ children }: { children: ReactNode }) {
  const active = useProfiles((s) => s.profiles.some((p) => p.id === s.activeId));
  return active ? <>{children}</> : <Navigate to="/profiles" replace />;
}

const Fallback = () => <div className="grid h-[60vh] place-items-center"><Loader2 className="h-8 w-8 animate-spin text-moto-500" /></div>;

export default function App() {
  return (
    // Hash routing works everywhere: web, Electron (file://) and Capacitor.
    <HashRouter>
      <Suspense fallback={<Fallback />}>
        <Routes>
          <Route path="/profiles" element={<Profiles />} />
          <Route path="/watch" element={<RequireProfile><Player /></RequireProfile>} />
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
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}
