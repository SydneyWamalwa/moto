import { useAddons } from '../store/addons';
import { useSettings } from '../store/settings';
import { loadAddons, type LoadedAddon } from '../lib/addons';
import { useAsync } from './useAsync';

/** Installed + enabled addons with their manifests loaded. */
export function useLoadedAddons() {
  const installed = useAddons((s) => s.installed);
  const server = useSettings((s) => s.serverUrl);
  const { data, loading } = useAsync<LoadedAddon[]>(() => loadAddons(), [installed, server]);
  return { addons: data ?? [], loading };
}
