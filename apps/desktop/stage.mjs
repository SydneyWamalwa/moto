// Builds the Moto desktop installers.
//
// npm workspaces link @moto/server and @moto/addon-sdk into node_modules as symlinks to folders
// outside this app, which electron-builder refuses to package. So we assemble a self-contained copy
// of the app in a temporary folder (real copies of the server and SDK, a normal production
// `npm install`), and package that.
//
//   npm run build            (at the repo root: SDK, server and web)
//   npm run dist -w apps/desktop -- --win     (or --mac / --linux; extra args go to electron-builder)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const root = resolve(here, '../..');
const stage = join(tmpdir(), 'moto-desktop-stage');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

for (const need of ['apps/server/dist/index.js', 'packages/addon-sdk/dist/index.js', 'apps/web/dist/index.html']) {
  if (!existsSync(join(root, need))) throw new Error(`Missing ${need}: run "npm run build" at the repo root first`);
}

const desktop = read(join(here, 'package.json'));
const server = read(join(root, 'apps/server/package.json'));
const sdk = read(join(root, 'packages/addon-sdk/package.json'));

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const f of ['main.cjs', 'preload.cjs', 'build']) cpSync(join(here, f), join(stage, f), { recursive: true });

// The server's own dependencies, minus the workspace packages (copied in below)
const deps = Object.fromEntries(Object.entries({ ...server.dependencies, ...desktop.dependencies }).filter(([n]) => !n.startsWith('@moto/')));
writeFileSync(join(stage, 'package.json'), JSON.stringify({
  name: 'moto-desktop',
  productName: 'Moto',
  version: desktop.version,
  description: desktop.description,
  author: desktop.author,
  main: 'main.cjs',
  dependencies: deps,
  optionalDependencies: desktop.optionalDependencies,
  build: {
    ...desktop.build,
    directories: { output: join(here, 'out'), buildResources: 'build' },
    extraResources: [{ from: join(root, 'apps/web/dist'), to: 'web' }],
    // stamps Moto's icon into Moto.exe (runs from the repo, where rcedit is installed)
    afterPack: join(here, 'afterPack.cjs'),
    win: { ...desktop.build.win, icon: 'build/icon.ico' },
    nsis: { installerIcon: 'build/icon.ico', uninstallerIcon: 'build/icon.ico', installerHeaderIcon: 'build/icon.ico', shortcutName: 'Moto' },
  },
}, null, 2));

console.log('Installing production dependencies in', stage);
execSync('npm install --omit=dev --no-audit --no-fund', { cwd: stage, stdio: 'inherit' });

// Workspace packages as real folders
for (const [pkg, dir] of [[server, 'apps/server'], [sdk, 'packages/addon-sdk']]) {
  const dest = join(stage, 'node_modules', pkg.name);
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, 'package.json'), JSON.stringify({ ...pkg, devDependencies: undefined, scripts: undefined }, null, 2));
  cpSync(join(root, dir, 'dist'), join(dest, 'dist'), { recursive: true });
}

const args = process.argv.slice(2).join(' ');
execSync(`npx electron-builder --projectDir "${stage}" --publish never ${args}`, { cwd: root, stdio: 'inherit' });
console.log('Installers are in', join(here, 'out'));
