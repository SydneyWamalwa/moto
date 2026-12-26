import type {
  Manifest, CatalogHandler, MetaHandler, StreamHandler, SubtitlesHandler,
} from './types.js';

export interface Addon {
  manifest: Manifest;
  /** Resolve a protocol path such as `/catalog/movie/top/genre=Drama.json`. */
  handle(path: string): Promise<{ status: number; body: unknown; cacheMaxAge?: number }>;
}

/**
 * Fluent builder for Ember / Stremio-protocol addons.
 *
 * ```ts
 * const addon = new AddonBuilder(manifest)
 *   .catalog(async ({ id }) => ({ metas: [] }))
 *   .stream(async ({ id }) => ({ streams: [] }))
 *   .build();
 * ```
 */
export class AddonBuilder {
  private handlers: { catalog?: CatalogHandler; meta?: MetaHandler; stream?: StreamHandler; subtitles?: SubtitlesHandler } = {};
  constructor(private manifest: Manifest) {}

  catalog(h: CatalogHandler) { this.handlers.catalog = h; return this; }
  meta(h: MetaHandler) { this.handlers.meta = h; return this; }
  stream(h: StreamHandler) { this.handlers.stream = h; return this; }
  subtitles(h: SubtitlesHandler) { this.handlers.subtitles = h; return this; }

  build(): Addon {
    const manifest = this.manifest;
    const handlers = this.handlers;
    return {
      manifest,
      async handle(path) {
        const clean = path.replace(/^\/+/, '').replace(/\.json$/, '');
        if (clean === 'manifest') return { status: 200, body: manifest, cacheMaxAge: 3600 };
        const [resource, type, rawId, rawExtra] = clean.split('/');
        if (!resource || !type || !rawId) return { status: 404, body: { err: 'not found' } };
        const id = decodeURIComponent(rawId);
        const extra: Record<string, string> = {};
        if (rawExtra) for (const [k, v] of new URLSearchParams(rawExtra)) extra[k] = v;
        try {
          switch (resource) {
            case 'catalog': {
              if (!handlers.catalog) break;
              const r = await handlers.catalog({ type, id, extra });
              return { status: 200, body: r, cacheMaxAge: r.cacheMaxAge };
            }
            case 'meta': {
              if (!handlers.meta) break;
              const r = await handlers.meta({ type, id });
              return { status: 200, body: r, cacheMaxAge: r.cacheMaxAge };
            }
            case 'stream': {
              if (!handlers.stream) break;
              const r = await handlers.stream({ type, id });
              return { status: 200, body: r, cacheMaxAge: r.cacheMaxAge };
            }
            case 'subtitles': {
              if (!handlers.subtitles) break;
              return { status: 200, body: await handlers.subtitles({ type, id }) };
            }
          }
          return { status: 404, body: { err: `resource ${resource} not supported` } };
        } catch (e) {
          return { status: 500, body: { err: (e as Error).message } };
        }
      },
    };
  }
}
