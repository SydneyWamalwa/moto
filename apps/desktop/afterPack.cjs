// electron-builder afterPack hook (Windows): put Ember's icon and name into Ember.exe.
//
// electron-builder normally does this itself, but on Windows its tool for it ships in an archive
// that needs symlink rights to unpack (Developer Mode or admin), so we turned that step off
// (signAndEditExecutable: false) and do it here with rcedit instead. Without this the desktop
// shortcut, the taskbar and Alt-Tab show the Electron logo.
const path = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const rcedit = require('rcedit');
  const info = context.packager.appInfo;
  const exe = path.join(context.appOutDir, `${info.productFilename}.exe`);
  await rcedit(exe, {
    icon: path.join(__dirname, 'build', 'icon.ico'),
    'version-string': {
      ProductName: info.productName,
      FileDescription: info.productName,
      CompanyName: info.companyName || 'Ember',
      LegalCopyright: `© ${new Date().getFullYear()} Ember`,
      OriginalFilename: `${info.productFilename}.exe`,
    },
    'file-version': info.version,
    'product-version': info.version,
  });
  console.log(`  • Ember icon and name set on ${path.basename(exe)}`);
};
