// sets the application icon and version information inside Market Watch.exe (pure JavaScript, no Wine needed on the build machine)
const fs = require('fs'), path = require('path'), ResEdit = require('resedit');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe'), ver = ctx.packager.appInfo.version;
  const data = fs.readFileSync(exe), pe = ResEdit.NtExecutable.from(data, { ignoreCert: true }), res = ResEdit.NtExecutableResource.from(pe);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'build', 'icon.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const gid = groups.length ? groups[0].id : 1, lang = groups.length ? groups[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, ico.icons.map(i => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] || ResEdit.Resource.VersionInfo.createEmpty();
  const [a, b, c] = ver.split('.').map(Number);
  vi.setFileVersion(a, b, c, 0, 1033);
  vi.setProductVersion(a, b, c, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    FileDescription: 'Market Watch (دیده‌بان بازار)',
    ProductName: 'Market Watch',
    CompanyName: 'Amir Darvishi',
    OriginalFilename: 'Market Watch.exe',
    InternalName: 'Market Watch',
    FileVersion: ver,
    ProductVersion: ver,
    LegalCopyright: 'Amir Darvishi'
  });
  vi.outputToResourceEntries(res.entries); res.outputResource(pe); fs.writeFileSync(exe, Buffer.from(pe.generate()));
  console.log('  • afterPack: icon and version set in', path.basename(exe));
};
