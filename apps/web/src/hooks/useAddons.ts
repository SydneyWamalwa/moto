import { useAddons } from '../store/addons';
import { useSettings } from '../store/settings';
import { loadAddons, type LoadedAddon } from '../lib/addons';
import { useAsync } from './useAsync';

const NONE: LoadedAddon[] = [];

/** Installed + enabled addons with their manifests loaded. */
export function useLoadedAddons() {
  const installed = useAddons((s) => s.installed);
  const server = useSettings((s) => s.serverUrl);
  const { data, loading } = useAsync<LoadedAddon[]>(() => loadAddons(), [installed, server]);
  return { addons: data ?? NONE /* stable while loading, so effects that depend on it don't loop */, loading };
}
