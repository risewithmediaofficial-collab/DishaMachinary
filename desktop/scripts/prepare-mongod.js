const fs = require('fs');
const path = require('path');

async function prepareMongod() {
  const targetDir = path.resolve(__dirname, '../vendor/mongodb');
  const targetExe = path.join(targetDir, 'mongod.exe');

  if (fs.existsSync(targetExe)) {
    console.log('✅ Bundled mongod.exe already present at:', targetExe);
    return;
  }

  fs.mkdirSync(targetDir, { recursive: true });
  console.log('⬇️ Downloading portable MongoDB (mongod.exe) for Windows x64...');

  const { MongoBinary } = require('mongodb-memory-server-core');
  const binaryPath = await MongoBinary.getPath({
    version: '6.0.14',
    platform: 'win32',
    arch: 'x64',
  });

  if (!binaryPath || !fs.existsSync(binaryPath)) {
    throw new Error('Failed to locate downloaded mongod.exe binary');
  }

  fs.copyFileSync(binaryPath, targetExe);
  console.log('✅ Copied portable mongod.exe to:', targetExe);
}

prepareMongod().catch((err) => {
  console.error('❌ prepare-mongod failed:', err.message);
  process.exit(1);
});
