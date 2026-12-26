/**
 * Ember addon protocol types.
 * These follow the open Stremio addon protocol so that any community addon
 * that speaks it can be installed into Ember by URL, and Ember addons work there too.
 */

export type ContentType = 'movie' | 'series' | 'tv' | 'channel' | 'person' | (string & {});

export type Quality = '4K' | '1080p' | '720p' | '480p' | 'SD' | 'Live' | 'Unknown';

export interface ExtraField {
  name: 'search' | 'genre' | 'skip' | 'country' | 'provider' | (string & {});
  isRequired?: boolean;
  options?: string[];
  optionsLimit?: number;
}

export interface CatalogDef {
  type: ContentType;
  id: string;
  name: string;
  extra?: ExtraField[];
  /** Ember extension: group catalogs together in the UI (e.g. "Streaming platforms"). */
  group?: string;
}

export type ResourceName = 'catalog' | 'meta' | 'stream' | 'subtitles';

export interface ResourceDef {
  name: ResourceName;
  types: ContentType[];
  idPrefixes?: string[];
}

export interface Manifest {
  id: string;
  version: string;
  name: string;
  description: string;
  logo?: string;
  background?: string;
  types: ContentType[];
  catalogs: CatalogDef[];
  resources: (ResourceName | ResourceDef)[];
  idPrefixes?: string[];
  behaviorHints?: { configurable?: boolean; configurationRequired?: boolean; adult?: boolean; p2p?: boolean };
  /** Ember extension: marks first-party addons in the UI. */
  official?: boolean;
  /**
   * Ember extension: this addon forwards to these Stremio-protocol addons (base URLs). The app asks
   * them directly from the viewer's browser, and uses this addon as a fallback.
   */
  upstreams?: string[];
}

export interface MetaPreview {
  id: string;
  type: ContentType;
  name: string;
  poster?: string;
  posterShape?: 'poster' | 'square' | 'landscape';
  background?: string;
  logo?: string;
  description?: string;
  releaseInfo?: string;
  imdbRating?: string;
  /** Ember extension: where `imdbRating` really comes from when it isn't IMDb (e.g. "TMDB", "Trakt"). */
  ratingSource?: string;
  genres?: string[];
  /** Ember extension: country code for live channels. */
  country?: string;
}

export interface Video {
  id: string;
  title: string;
  released?: string;
  season?: number;
  episode?: number;
  thumbnail?: string;
  overview?: string;
}

export interface Meta extends MetaPreview {
  released?: string;
  runtime?: string;
  cast?: string[];
  director?: string[];
  trailers?: { source: string; type: 'Trailer' | 'Clip' }[];
  videos?: Video[];
  links?: { name: string; category: string; url: string }[];
  /** Ember extension: upcoming air date for the next episode. */
  nextAirDate?: string;
  /** Ember extension: platforms the title is available on (Netflix, Showmax...). */
  providers?: { name: string; logo?: string }[];
  /** Ember extension: cast with ids and photos (ids open person pages, e.g. "tmdbperson:123"). */
  castFull?: CastMember[];
  /** Ember extension (type "person"): filmography. */
  credits?: Credit[];
  /** Ember extension (type "person"). */
  birthday?: string;
  deathday?: string;
  placeOfBirth?: string;
  knownFor?: string;
}

export interface CastMember { id?: string; name: string; character?: string; photo?: string }
export interface Credit extends MetaPreview { character?: string; job?: string; popularity?: number }

export interface Stream {
  /** Direct HTTP(S) URL (mp4, mkv, HLS m3u8, DASH). */
  url?: string;
  /** Ember extension: URL of a .torrent file (resolved by the streaming server). */
  torrentUrl?: string;
  /** BitTorrent info hash. */
  infoHash?: string;
  /** File index within the torrent. */
  fileIdx?: number;
  /** Extra trackers / DHT sources, e.g. "tracker:udp://..." */
  sources?: string[];
  ytId?: string;
  externalUrl?: string;
  name?: string;
  title?: string;
  description?: string;
  behaviorHints?: {
    notWebReady?: boolean;
    bingeGroup?: string;
    filename?: string;
    videoSize?: number;
    proxyHeaders?: { request?: Record<string, string> };
  };
  /** Ember extension: explicit quality tag (otherwise parsed from name/title). */
  quality?: Quality;
}

export interface Subtitle { id: string; url: string; lang: string }

export interface CatalogArgs { type: string; id: string; extra: Record<string, string> }
export interface MetaArgs { type: string; id: string }
export interface StreamArgs { type: string; id: string }

export type CatalogHandler = (a: CatalogArgs) => Promise<{ metas: MetaPreview[]; cacheMaxAge?: number }>;
export type MetaHandler = (a: MetaArgs) => Promise<{ meta: Meta | null; cacheMaxAge?: number }>;
export type StreamHandler = (a: StreamArgs) => Promise<{ streams: Stream[]; cacheMaxAge?: number }>;
export type SubtitlesHandler = (a: StreamArgs) => Promise<{ subtitles: Subtitle[] }>;
