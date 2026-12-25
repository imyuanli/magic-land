// Cross-package Windows x64 on macOS. Use a verified local runtime when provided.
const { execFileSync } = require('node:child_process')
const { cpSync, mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { createHash } = require('node:crypto')
const { name, productName, main, version } = require('../package.json')
const arch = 'win32-x64'
const electronVersion = require('electron/package.json').version
const runtime = resolve('dist/win-runtime')
mkdirSync(runtime, { recursive: true })
const zip = 'electron-v' + electronVersion + '-' + arch + '.zip'
if (existsSync(join(runtime, zip))) {
  const digest = createHash('sha256')
    .update(readFileSync(join(runtime, zip)))
    .digest('hex')
  if (digest !== require('../node_modules/electron/checksums.json')[zip])
    throw Error('Electron checksum mismatch')
}
const stage = mkdtempSync('dist/win-stage-')
for (const part of ['dist/main', 'dist/ui', 'node_modules/koffi'])
  cpSync(part, join(stage, part), { recursive: true })
const native = '@koromix/koffi-' + arch
const target = join(stage, 'node_modules', native)
const dep = require('../package-lock.json').packages['node_modules/' + native]
const tgz = join(runtime, 'koromix-koffi-' + arch + '-' + dep.version + '.tgz')
if (!existsSync(tgz))
  execFileSync('npm', ['pack', native + '@' + dep.version, '--ignore-scripts', '--pack-destination', runtime])
if ('sha512-' + createHash('sha512').update(readFileSync(tgz)).digest('base64') !== dep.integrity)
  throw Error('Koffi checksum mismatch')
mkdirSync(target, { recursive: true })
execFileSync('tar', ['-xf', tgz, '-C', target, '--strip-components=1'])
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name, productName, main, version }))
const args = [
  '--yes',
  '@electron/packager@20.3.1',
  stage,
  productName,
  '--out=dist/workspace-release/'+version,
  '--platform=win32',
  '--arch=x64',
  '--no-prune',
  '--overwrite',
  '--electron-version=' + electronVersion,
]
if (existsSync(join(runtime, zip))) args.push('--electron-zip-dir=' + runtime)
execFileSync('npx', args, { stdio: 'inherit' })
