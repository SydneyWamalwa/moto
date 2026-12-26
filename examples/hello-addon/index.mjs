/**
 * A minimal Ember community addon.
 * Run it:   node examples/hello-addon/index.mjs
 * Install:  paste http://127.0.0.1:7000/manifest.json on Ember's Addons page.
 */
import { AddonBuilder, serveHTTP } from '@moto/addon-sdk';

const manifest = {
  id: 'community.hello',
  version: '1.0.0',
  name: 'Hello Ember',
  description: 'An example addon with one catalog and a direct stream.',
  types: ['movie'],
  catalogs: [{ type: 'movie', id: 'hello', name: 'Hello picks' }],
  resources: ['catalog', 'meta', 'stream'],
  idPrefixes: ['hello:'],
};

const movie = {
  id: 'hello:tos',
  type: 'movie',
  name: 'Tears of Steel',
  releaseInfo: '2012',
  description: 'Blender Foundation open movie (CC-BY).',
};

const addon = new AddonBuilder(manifest)
  .catalog(async () => ({ metas: [movie] }))
  .meta(async ({ id }) => ({ meta: id === movie.id ? movie : null }))
  .stream(async ({ id }) => ({
    streams: id === movie.id
      ? [{ url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', name: 'Hello\nHLS', title: 'Adaptive HLS demo stream', quality: '1080p' }]
      : [],
  }))
  .build();

serveHTTP(addon, { port: Number(process.env.PORT ?? 7000) });
