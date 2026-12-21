/**
 * Community addon directory shown on the Addons page.
 * Anyone can propose an addon by opening a pull request against docs/community-addons.json;
 * this list mirrors it so the app works offline.
 */
export interface DirectoryEntry { name: string; url: string; description: string; tags: string[] }

export const COMMUNITY_ADDONS: DirectoryEntry[] = [
  { name: 'Cinemeta', url: 'https://v3-cinemeta.strem.io/manifest.json', description: 'Movie and series metadata (IMDb-based). Works without any API key.', tags: ['metadata', 'catalogs'] },
  { name: 'OpenSubtitles v3', url: 'https://opensubtitles-v3.strem.io/manifest.json', description: 'Subtitles in dozens of languages, including Swahili, French, Arabic and Portuguese.', tags: ['subtitles'] },
  { name: 'WatchHub', url: 'https://watchhub.strem.io/manifest.json', description: 'Links to the official streaming services where a title is available.', tags: ['streams', 'official'] },
  { name: "Public Domain Movies", url: "https://caching.stremio.net/publicdomainmovies.now.sh/manifest.json", description: "More than 500 public-domain feature films, streamed over BitTorrent. Free to watch and share.", tags: ["streams", "catalogs", "movies"] },
  { name: "Anime Kitsu", url: "https://anime-kitsu.strem.fun/manifest.json", description: "Anime catalogs and details from Kitsu: trending, popular, top rated and airing now. Adds an Anime tab to Discover.", tags: ["catalogs", "metadata", "anime"] },
];
