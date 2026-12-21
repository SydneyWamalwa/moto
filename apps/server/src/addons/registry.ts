import type { Addon } from '@moto/addon-sdk';
import { discoverAddon } from './discover.js';
import { liveAddon } from './live.js';
import { openCinemaAddon } from './opencinema.js';
import { myStreamsAddon } from './mystreams.js';

/** First-party addons, served by this server at /addons/<slug>/manifest.json */
export const officialAddons: Record<string, Addon> = {
  discover: discoverAddon,
  live: liveAddon,
  opencinema: openCinemaAddon,
  mystreams: myStreamsAddon,
};
