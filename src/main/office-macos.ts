import { execFile } from 'node:child_process'
import { copyFile, mkdir, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

const runFile = promisify(execFile)
const APP_INFO = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>app.pith.desktop.office-preview</string>
  <key>CFBundleName</key><string>Pith Office Preview</string>
  <key>CFBundleExecutable</key><string>soffice</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSBackgroundOnly</key><true/>
</dict></plist>`
const ENTITLEMENTS = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.disable-library-validation</key><true/>
</dict></plist>`

/**
 * Older LibreOffice releases register a regular AppKit application even with
 * --headless. Give only the temporary launcher a background-only bundle.
 * Its copied executable must be signed for the new Info.plist. The installed
 * libraries keep their signatures and load from their original absolute paths.
 */
export async function prepareMacOfficeLauncher(executable: string, work: string, signal: AbortSignal): Promise<string> {
  const installed = dirname(dirname(executable))
  const contents = join(work, 'Pith Office Preview.app', 'Contents')
  const launcher = join(contents, 'MacOS', 'soffice')
  const entitlements = join(work, 'launcher-entitlements.plist')
  await mkdir(dirname(launcher), { recursive: true })
  await copyFile(executable, launcher)
  await symlink(join(installed, 'Frameworks'), join(contents, 'Frameworks'))
  await symlink(join(installed, 'Resources'), join(contents, 'Resources'))
  await writeFile(join(contents, 'Info.plist'), APP_INFO)
  await writeFile(entitlements, ENTITLEMENTS)
  signal.throwIfAborted()
  await runFile('/usr/bin/codesign', ['--force', '--sign', '-', '--options', 'runtime',
    '--entitlements', entitlements, launcher], { signal })
  return launcher
}
