import type { LoadedAddon } from './addons';

/** Addons that provide people (actors, actresses, directors): catalogs of type "person". */
export const peopleAddons = (addons: LoadedAddon[]) => addons.filter((a) => a.manifest.catalogs.some((c) => c.type === 'person'));
export const browseCatalog = (a: LoadedAddon) => a.manifest.catalogs.find((c) => c.type === 'person' && !c.extra?.some((e) => e.isRequired));
export const searchCatalog = (a: LoadedAddon) => a.manifest.catalogs.find((c) => c.type === 'person' && c.extra?.some((e) => e.name === 'search'));
