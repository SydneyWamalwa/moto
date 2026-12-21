// Minimal typings for webtorrent v2 (the published @types target v1).
declare module 'webtorrent' {
  import type { EventEmitter } from 'node:events';
  import type { Readable } from 'node:stream';

  export interface TorrentFile {
    name: string;
    path: string;
    length: number;
    downloaded: number;
    progress: number;
    offset: number;
    select(priority?: number): void;
    deselect(): void;
    createReadStream(opts?: { start?: number; end?: number }): Readable;
  }

  export interface Torrent extends EventEmitter {
    infoHash: string;
    magnetURI: string;
    name: string;
    files: TorrentFile[];
    pieces: unknown[];
    pieceLength: number;
    length: number;
    ready: boolean;
    progress: number;
    downloaded: number;
    downloadSpeed: number;
    uploadSpeed: number;
    numPeers: number;
    timeRemaining: number;
    path: string;
    critical(start: number, end: number): void;
    select(start: number, end: number, priority?: number): void;
    deselect(start: number, end: number): void;
    destroy(opts?: { destroyStore?: boolean }, cb?: (err?: Error) => void): void;
    addPeer(peer: string): boolean;
  }

  export interface Options { maxConns?: number; dht?: boolean | object; utp?: boolean; lsd?: boolean; webSeeds?: boolean; tracker?: boolean | object; downloadLimit?: number; uploadLimit?: number }
  export interface AddOptions { path?: string; announce?: string[]; deselect?: boolean; strategy?: 'sequential' | 'rarest' }

  export default class WebTorrent extends EventEmitter {
    constructor(opts?: Options);
    torrents: Torrent[];
    downloadSpeed: number;
    add(id: string | Buffer, opts?: AddOptions, cb?: (t: Torrent) => void): Torrent;
    get(id: string): Promise<Torrent | null>;
    remove(id: string | Torrent, opts?: { destroyStore?: boolean }, cb?: (err?: Error) => void): Promise<void>;
    destroy(cb?: (err?: Error) => void): void;
  }
}

declare module 'parse-torrent' {
  export default function parseTorrent(input: string | Uint8Array): Promise<{ infoHash?: string; name?: string }>;
}
