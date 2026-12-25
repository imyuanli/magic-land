const { execFileSync } = require('node:child_process')
const { cpSync, mkdtempSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { name, productName, main, version } = require('../package.json')
const electronVersion = require('electron/package.json').version

if (process.platform !== 'darwin') throw new Error('请在 macOS 上构建 Mac Demo')
const stage = mkdtempSync('dist/mac-stage-')
for (const part of ['dist/main', 'dist/ui', 'node_modules/koffi', 'node_modules/@koromix/koffi-darwin-' + process.arch]) {
  cpSync(part, join(stage, part), { recursive: true })
}
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name, productName, main, version }))
execFileSync(require('electron'), ['scripts/icon.cjs'], { stdio: 'inherit' })
const args = [
  '--yes', '@electron/packager@20.3.1', stage, productName, '--out=dist/workspace-release/'+version,
  '--app-bundle-id=dev.imyuanli.magicland', '--electron-version=' + electronVersion,
  '--icon=dist/Magicland.icns', '--no-prune', '--overwrite',
]
if (process.env.ELECTRON_ZIP_DIR) args.push('--electron-zip-dir=' + process.env.ELECTRON_ZIP_DIR)
execFileSync('npx', args, { stdio: 'inherit' })
const bundle = 'dist/workspace-release/'+version+'/Magicland-darwin-' + process.arch + '/Magicland.app'
execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'inherit' })
execFileSync('codesign', ['--verify', '--deep', '--strict', bundle], { stdio: 'inherit' })
console.log(bundle)
