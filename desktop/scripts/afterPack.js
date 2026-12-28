const path = require('path');
const fs = require('fs');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve(__dirname, '../icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;

  try {
    const rceditMod = require('rcedit');
    const rcedit = typeof rceditMod === 'function' ? rceditMod : rceditMod.rcedit;
    await rcedit(exePath, {
      icon: iconPath,
      'version-string': {
        ProductName: 'Disha Machinery ERP',
        FileDescription: 'Disha Machinery Offline-First ERP & Billing',
        CompanyName: 'Disha Machinery',
      },
    });
    console.log('✅ Applied Disha Machinery icon to:', exePath);
  } catch (err) {
    console.warn('⚠️ rcedit icon warning:', err.message);
  }
};
