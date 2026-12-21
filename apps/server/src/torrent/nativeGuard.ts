/**
 * Must be imported before 'webtorrent'.
 *
 * WebTorrent's disk store (random-access-file) optionally loads `fs-native-extensions` for file
 * locking and sparse files. On Windows that native module crashes Node outright (a segfault, not an
 * error it could catch), which kills the streaming server on start. We register it as "not available"
 * there, so random-access-file falls back to plain fs, which it already supports.
 */
import { createRequire } from 'node:module';

if (process.platform === 'win32') {
  try {
    const require = createRequire(import.meta.url);
    const fromRaf = createRequire(require.resolve('random-access-file'));
    const path = fromRaf.resolve('fs-native-extensions');
    require.cache[path] = { id: path, filename: path, loaded: true, exports: null } as unknown as NodeJS.Module;
  } catch { /* not installed: nothing to guard */ }
}
