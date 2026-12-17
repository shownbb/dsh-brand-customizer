/**
 * Host half of the brand customizer bundle.
 *
 * The Client module owns every seat in the page: this half declares the
 * volatile configuration the settings forms expose, rewrites the served index
 * document so the configured page title and tab icon survive a reload before
 * any Client code runs, and copies the configured desktop icon into the
 * desktop shell's own resources when the form writes it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import Schema from './vendor/node_modules/@deepseek-ai/schemastery/lib/index.mjs'

/** Profile row id of this bundle; the settings namespace uses the same name. */
export const ENTRY_ID = 'brand-customizer'

/**
 * Brand fields. Every field is volatile so the Settings forms can edit it in
 * place (a non-volatile field would restart this plugin on each write) and so
 * the Client reads the current value through `config.<field>.get()`.
 *
 * Empty strings mean "use the shipped artwork" for that surface. The brand
 * word carries letters only — its font and size are the shell's, by design.
 */
export const Config = Schema.object({
  /** Sidebar brand mark, a `data:image/...;base64,...` URL. */
  sidebarMark: Schema.string().default('').volatile(),
  /** Sidebar brand wordmark text; empty keeps the shipped wordmark. */
  sidebarName: Schema.string().default('').volatile(),
  /** How the suffix after the word renders; `original` is the shipped badge. */
  suffixStyle: Schema.string().default('original').volatile(),
  /** Suffix letters for the `text` and `pill` styles. */
  suffixText: Schema.string().default('HARNESS').volatile(),
  /** Blank-home hero mark, a `data:image/...;base64,...` URL. */
  heroMark: Schema.string().default('').volatile(),
  /** Blank-home headline; empty keeps the shipped headline and its badge. */
  heroHeadline: Schema.string().default('').volatile(),
  /** Tab icon, a `data:image/...;base64,...` URL. */
  favicon: Schema.string().default('').volatile(),
  /** Browser and window title; empty keeps the built title. */
  title: Schema.string().default('').volatile(),
  /** Keep the shell's own title projection rewritten to {@link title} (window, taskbar, tab). */
  syncTitle: Schema.boolean().default(true).volatile(),
  /** Desktop (system tray) icon as an ICO data URL; empty keeps the shipped icon. */
  desktopIcon: Schema.string().default('').volatile(),
  /** Product name behind the tray tooltip, welcome window and About box; empty keeps the shipped name. */
  shellProduct: Schema.string().default('').volatile(),
  /** Display name for the desktop and Start Menu shortcuts; empty follows the title, then keeps the shipped name. */
  shortcutName: Schema.string().default('').volatile(),
})

/** Only base64 image data URLs reach the index document. */
const IMAGE_DATA_URL = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/

/** Longest title the index rewrite accepts. */
const MAX_TITLE = 200

/** Files the desktop shell reads for its own artwork, and their backups. */
const TRAY_ICON = 'tray.ico'
const ABOUT_ICON = 'icon.png'
const BACKUP_SUFFIX = '.dsh-brand-backup'
/** Record of the shortcut icon locations this plugin replaced. */
const SHORTCUT_RECORD = 'dsh-brand-shortcuts.json'
/** Record of the shell product-name patch: offsets, widths and originals. */
const SHELL_RECORD = 'dsh-brand-shell.json'
/** The product-name assignment the shell ships with, key and value. */
const PRODUCT_KEY = 'aboutProduct: "'
/** Electron fuse wire marker, used to refuse the patch when validation is on. */
const FUSE_MARKER = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'

/**
 * Escape text for an HTML text node or attribute value.
 * @param text - untrusted title text.
 * @returns the escaped text.
 */
function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Apply the configured title and tab icon to one rendered index document.
 * Exported so the rewrite can be checked against the real index document
 * without writing profile configuration.
 * @param html - the index document this request serves.
 * @param config - this entry's volatile configuration.
 * @returns the document with the configured brand, or unchanged when unset.
 */
export function applyBrandIndex(html, config) {
  const title = config.title.get()
  const icon = config.favicon.get()
  if (typeof title === 'string' && title.trim() !== '') {
    const safe = escapeHtml(title.slice(0, MAX_TITLE))
    const current = /<title([^>]*)>([\s\S]*?)<\/title>/.exec(html)
    if (current) {
      // Keep the shipped title on the element so the Client can restore it
      // without guessing what the build called this page. A document that has
      // already been rewritten keeps the attribute it already carries.
      const attributes = /data-dsh-brand-original=/.test(current[1])
        ? current[1]
        : `${current[1]} data-dsh-brand-original="${escapeHtml(current[2])}"`
      html = html.replace(current[0], `<title${attributes}>${safe}</title>`)
    } else html = html.replace('</head>', `<title>${safe}</title></head>`)
  }
  if (typeof icon === 'string' && IMAGE_DATA_URL.test(icon)) {
    // Override the shipped light and dark icon links in place, remembering
    // each original href so a restore can put it back.
    let overridden = 0
    html = html.replace(/<link rel="icon"([^>]*)>/g, (match, attrs) => {
      const href = /href="([^"]*)"/.exec(attrs)
      if (href === null) return match
      overridden += 1
      const rest = attrs.replace(/\s*href="[^"]*"/, '')
      // A link that already remembers its shipped href keeps that one; the
      // href in front of us on a second pass is the configured value.
      const original = /data-dsh-brand-original-href=/.test(attrs)
        ? ''
        : ` data-dsh-brand-original-href="${escapeHtml(href[1])}"`
      return `<link rel="icon" href="${icon}"${original}${rest}>`
    })
    if (overridden === 0) html = html.replace('</head>', `<link rel="icon" href="${icon}" />\n  </head>`)
  }
  return html
}

/* ------------------------------------------------------------ desktop icon */

/**
 * Decode one base64 image data URL.
 * @param value - the configured data URL.
 * @returns its media type and bytes.
 */
function decodeDataUrl(value) {
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(value)
  if (match === null) throw new Error('the stored icon is not a base64 data URL')
  return { mime: match[1].toLowerCase(), bytes: Buffer.from(match[2], 'base64') }
}

/**
 * The desktop shell's resource folder, or null when this host has none.
 * A web, npm or headless host runs from a Node executable without a
 * sibling `resources` folder and simply opts out of desktop artwork.
 * @returns the folder holding `tray.ico`, or null.
 */
function iconDirectory() {
  try {
    const dir = path.join(path.dirname(process.execPath), 'resources')
    return fs.existsSync(path.join(dir, TRAY_ICON)) ? dir : null
  } catch (_error) {
    return null
  }
}

/**
 * Pull the PNG image out of an ICO that stores one (what this plugin writes).
 * @param bytes - the ICO payload.
 * @returns the PNG bytes, or null when the ICO stores bitmap data instead.
 */
function pngBytesFromIco(bytes) {
  if (bytes.length < 30 || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 1 || bytes[3] !== 0) return null
  const entries = bytes.readUInt16LE(4)
  if (entries < 1) return null
  const offset = bytes.readUInt32LE(18) // first directory entry's image offset
  if (offset <= 0 || offset + 8 > bytes.length) return null
  const magic = bytes.subarray(offset, offset + 8).toString('hex')
  return magic === '89504e470d0a1a0a' ? bytes.subarray(offset) : null
}

/**
 * Put one file back the way the installation shipped it.
 * @param target - the file to restore.
 * @returns whether a backup existed and was applied.
 */
function restoreBackup(target) {
  const backup = `${target}${BACKUP_SUFFIX}`
  if (!fs.existsSync(backup)) return false
  fs.copyFileSync(backup, target)
  fs.unlinkSync(backup)
  return true
}

/**
 * Write one desktop file, keeping the shipped bytes as a one-time backup.
 * @param target - the file to replace.
 * @param bytes - the new contents.
 */
function replaceWithBackup(target, bytes) {
  const backup = `${target}${BACKUP_SUFFIX}`
  if (!fs.existsSync(backup)) fs.copyFileSync(target, backup)
  fs.writeFileSync(target, bytes)
}

/**
 * Build the PowerShell that repoints every shortcut aimed at this executable
 * at the configured icon, renames it to the configured display name, or puts
 * both back.
 *
 * Shortcuts are the one desktop surface a plugin can change safely: the
 * shortcut carries its own `IconLocation` and its own file name, so the signed
 * executable is never touched. The first pass records each shortcut's
 * directory with its original file name and icon, so a restore puts back
 * exactly what was there — even though the file has been renamed since.
 * @param options - executable, icon, display name, mode, record file, roots.
 * @returns the PowerShell source.
 */
export function shortcutScript(options) {
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`
  // Windows file names cannot contain \ / : * ? " < > | and must not end in
  // a dot or a space; anything else would make the rename silently fail.
  const name = String(options.name ?? '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[. ]+$/g, '')
    .slice(0, 80)
    .trim()
  // Each default root is appended by its own statement: an array literal of
  // `Join-Path …, Join-Path …` makes PowerShell parse the comma as part of the
  // previous command's arguments and the whole script fails to parse.
  const rootLines = options.roots !== undefined && options.roots.length > 0
    ? [`$roots = @(${options.roots.map(quote).join(', ')})`]
    : [
      '$roots = @()',
      '$roots += [Environment]::GetFolderPath(\'Desktop\')',
      '$roots += (Join-Path $env:APPDATA \'Microsoft\\Windows\\Start Menu\\Programs\')',
      '$roots += (Join-Path $env:ProgramData \'Microsoft\\Windows\\Start Menu\\Programs\')',
    ]
  return [
    '$ErrorActionPreference = \'SilentlyContinue\'',
    `$exe = ${quote(options.exe)}`,
    `$icon = ${quote(options.icon)}`,
    `$name = ${quote(name)}`,
    `$mode = ${quote(options.mode)}`,
    `$record = ${quote(options.record)}`,
    '$exeFull = [IO.Path]::GetFullPath($exe)',
    ...rootLines,
    '$sh = New-Object -ComObject WScript.Shell',
    '$map = @{}',
    // Only the object-shaped entries count: an older record stored plain icon
    // strings keyed by file path, and keeping those would mix two formats.
    'if (Test-Path $record) { try { (Get-Content $record -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { if ($_.Value -isnot [string]) { $map[[string]$_.Name] = $_.Value } } } catch {} }',
    // Collect first: renaming a file while Get-ChildItem enumerates it would
    // either skip it or throw.
    '$matched = @()',
    'foreach ($d in $roots) {',
    '  if ([string]::IsNullOrWhiteSpace($d) -or -not (Test-Path $d)) { continue }',
    '  Get-ChildItem -Path $d -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {',
    '    $link = $sh.CreateShortcut($_.FullName)',
    '    $target = [string]$link.TargetPath',
    '    if ([string]::IsNullOrWhiteSpace($target)) { return }',
    '    $targetFull = try { [IO.Path]::GetFullPath($target) } catch { $target }',
    '    if ($targetFull -ine $exeFull) { return }',
    '    $matched += $_.FullName',
    '  }',
    '}',
    // Renaming is only safe when the folder holds a single matched shortcut:
    // two of them would end up competing for one name.
    '$counts = @{}',
    'foreach ($p in $matched) { $d = [IO.Path]::GetDirectoryName($p); $counts[$d] = 1 + [int]$counts[$d] }',
    '$changed = 0',
    '$renamed = 0',
    'foreach ($path in $matched) {',
    '  $link = $sh.CreateShortcut($path)',
    '  $dir = [IO.Path]::GetDirectoryName($path)',
    '  $file = [IO.Path]::GetFileName($path)',
    '  if ($mode -eq \'set\') {',
    // Never remember our own icon as "the original": a second apply would
    // otherwise record our file and a restore would point at it instead of the
    // executable. Anything already pointing at our file is corrected too.
    '    $recorded = [string]$link.IconLocation',
    '    if ([string]::IsNullOrWhiteSpace($recorded) -or $recorded -ieq "$icon,0") { $recorded = "$exe,0" }',
    '    $stored = $map[$dir]',
    '    if ($null -eq $stored -or $stored -is [string]) { $map[$dir] = @{ name = $file; icon = $recorded } }',
    '    elseif ([string]::IsNullOrWhiteSpace([string]$stored.icon) -or [string]$stored.icon -ieq "$icon,0") { $stored.icon = "$exe,0"; $map[$dir] = $stored }',
    '    $link.IconLocation = "$icon,0"',
    '    $link.Save()',
    '    if (-not [string]::IsNullOrWhiteSpace($name) -and [IO.Path]::GetFileNameWithoutExtension($file) -ine $name) {',
    '      $newFile = $name + \'.lnk\'',
    '      $newPath = Join-Path $dir $newFile',
    '      if (Test-Path $newPath) {',
    // A leftover with no target is useless and would block the rename forever;
    // only such a broken file is removed, never one that still points somewhere.
    '        $existing = $sh.CreateShortcut($newPath)',
    '        if ([string]::IsNullOrWhiteSpace([string]$existing.TargetPath)) { Remove-Item -LiteralPath $newPath -Force | Out-Null }',
    '      }',
    '      if ($counts[$dir] -eq 1 -and -not (Test-Path $newPath)) { Rename-Item -LiteralPath $path -NewName $newFile | Out-Null; $renamed++ }',
    '    }',
    '  } else {',
    '    $entry = $map[$dir]',
    '    if ($null -ne $entry -and $entry -isnot [string]) {',
    '      $link.IconLocation = [string]$entry.icon',
    '      $link.Save()',
    // Only rename back when the folder held one shortcut, matching the set
    // path: with two, renaming both to one recorded name would collide.
    '      if ($counts[$dir] -eq 1 -and [IO.Path]::GetFileName($path) -ine [string]$entry.name) { Rename-Item -LiteralPath $path -NewName ([string]$entry.name) | Out-Null }',
    '    } else {',
    '      $link.IconLocation = "$exe,0"',
    '      $link.Save()',
    '    }',
    '  }',
    '  $changed++',
    '}',
    // Always persist on set: a record left in the older string-valued format is
    // rewritten into the current one (or cleared) the moment anything matches.
    'if ($mode -eq \'set\') {',
    '  [pscustomobject]$map | ConvertTo-Json -Depth 4 | Set-Content -Path $record -Encoding UTF8',
    '} elseif (Test-Path $record) { Remove-Item -Path $record -Force }',
    'Write-Output ("shortcuts=" + $changed + " renamed=" + $renamed)',
  ].join('\n')
}

/**
 * Windows PowerShell, resolved from the system folder and falling back to PATH.
 * @returns the executable to spawn.
 */
function powershellPath() {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows'
  const candidate = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  try {
    return fs.existsSync(candidate) ? candidate : 'powershell.exe'
  } catch (_error) {
    return 'powershell.exe'
  }
}

/**
 * Shortcuts are edited by a spawned PowerShell, and a plugin reload unloads
 * (restore) and re-applies (set) within a moment of each other. Chaining every
 * run through one queue keeps the two scripts off the same `.lnk` files at the
 * same time instead of letting them interleave.
 */
let shortcutJob = Promise.resolve()

/**
 * Append one shortcut script run to the queue.
 * @param job - the run to execute after the previous one settles.
 * @returns the queue tail.
 */
function queueShortcut(job) {
  shortcutJob = shortcutJob.then(job, job)
  return shortcutJob
}

/**
 * Repoint the desktop and Start Menu shortcuts, reporting the outcome.
 * @param mode - `set` points them at the configured icon, `restore` puts back
 * the recorded locations.
 * @param iconPath - the icon file the shortcuts should show.
 * @param name - the display name to give them; empty keeps their names.
 * @param recordPath - where the original locations are recorded.
 * @param roots - optional root overrides, used by the test harness.
 * @param log - one-line reporter for the outcome.
 */
export function syncShortcutIcons(mode, iconPath, name, recordPath, roots, log) {
  // A restore only has work to do when this plugin changed something.
  if (mode === 'restore') {
    try {
      if (!fs.existsSync(recordPath)) return
    } catch (_error) {
      return
    }
  }
  const script = shortcutScript({ exe: process.execPath, icon: iconPath, name, mode, record: recordPath, roots })
  let settled = false
  const done = (message) => {
    if (settled) return
    settled = true
    log(message)
  }
  queueShortcut(() => new Promise((resolve) => {
    try {
      execFile(
        powershellPath(),
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { timeout: 30000, windowsHide: true },
        (error, stdout, stderr) => {
          if (error !== null) {
            const detail = (stderr || error.message || '').trim().split('\n')[0]
            done(`shortcut icon ${mode} failed: ${detail}`)
            resolve()
            return
          }
          done(`shortcut icons ${mode}: ${(stdout || '').trim() || 'no shortcut matched'}`)
          resolve()
        },
      )
    } catch (error) {
      done(`shortcut icon ${mode} failed: ${error instanceof Error ? error.message : String(error)}`)
      resolve()
    }
  }))
}

/**
 * Copy the configured desktop icon into the shell's resources, or put the
 * shipped icons back when the configuration clears. The tray reads its icon
 * once at startup, so the change shows after DSH restarts.
 * @param config - this entry's volatile configuration.
 * @param log - one-line reporter for the outcome.
 */
export function syncDesktopIcon(config, log) {
  const dir = iconDirectory()
  if (dir === null) return
  const value = config.desktopIcon.get()
  const tray = path.join(dir, TRAY_ICON)
  const about = path.join(dir, ABOUT_ICON)
  const record = path.join(dir, SHORTCUT_RECORD)
  try {
    if (typeof value !== 'string' || value === '') {
      const restored = [restoreBackup(tray), restoreBackup(about)].some(Boolean)
      if (restored) log('desktop icon restored to the shipped artwork')
      syncShortcutIcons('restore', tray, '', record, undefined, log)
      return
    }
    if (!fs.existsSync(tray)) throw new Error(`${TRAY_ICON} is not next to the running executable`)
    const { bytes } = decodeDataUrl(value)
    if (bytes.length < 22 || bytes.length > 4 * 1024 * 1024) throw new Error('the icon payload is out of range')
    // Only an ICO container may replace tray.ico: a renamed image would leave
    // the tray without an icon until a restore.
    if (bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 1 || bytes[3] !== 0) {
      throw new Error('the stored icon is not an ICO file')
    }
    replaceWithBackup(tray, bytes)
    // A PNG stored inside the ICO also feeds the shell's About artwork, which
    // is the file a manual swap replaces today.
    const png = pngBytesFromIco(bytes)
    if (png !== null && fs.existsSync(about)) replaceWithBackup(about, png)
    // The desktop and Start Menu shortcuts read their icon from this file, so
    // repointing them is what changes the icon a double-click shows; their
    // display name follows the dedicated field, then the page title.
    const shortcutName = String(config.shortcutName.get() || config.title.get() || '').trim()
    syncShortcutIcons('set', tray, shortcutName, record, undefined, log)
    log(`desktop icon written (${String(bytes.length)} bytes); restart DSH to see it`)
  } catch (error) {
    log(`desktop icon failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * The desktop shell's archive, next to the running executable.
 * @returns the path, or null when this host has none.
 */
function shellAsarPath() {
  try {
    const candidate = path.join(path.dirname(process.execPath), 'resources', 'app.asar')
    return fs.existsSync(candidate) ? candidate : null
  } catch (_error) {
    return null
  }
}

/**
 * Whether this build validates archive integrity at load time. The fuse block
 * sits in the executable behind a fixed marker; `enableEmbeddedAsarIntegrityValidation`
 * is its fifth flag. Patching is only safe while that validation is off, so an
 * unknown reading refuses rather than gambling with the application's ability
 * to start.
 * @param exePath - the executable to read.
 * @returns true when validation is on, false when it is off, null when unknown.
 */
function asarValidationEnabled(exePath) {
  let fd
  try {
    const stat = fs.statSync(exePath)
    fd = fs.openSync(exePath, 'r')
    const marker = Buffer.from(FUSE_MARKER, 'ascii')
    const CHUNK = 8 * 1024 * 1024
    const buf = Buffer.alloc(CHUNK + marker.length)
    let carry = Buffer.alloc(0)
    let pos = 0
    while (pos < stat.size) {
      const len = Math.min(CHUNK, stat.size - pos)
      fs.readSync(fd, buf, 0, len, pos)
      const hay = Buffer.concat([carry, buf.subarray(0, len)])
      const at = hay.indexOf(marker)
      if (at !== -1) {
        const head = Buffer.alloc(16)
        fs.readSync(fd, head, 0, 16, pos - carry.length + at + marker.length)
        const printable = (bytes) => bytes.every((c) => c === 0x30 || c === 0x31 || c === 0x72)
        let flags = null
        if (head[0] === 1 && head[1] > 0 && head[1] <= 16 && printable([...head.subarray(2, 2 + head[1])])) {
          flags = head.subarray(2, 2 + head[1])
        } else if (printable([...head.subarray(1, 9)])) {
          flags = head.subarray(1, 9)
        }
        if (flags === null) return null
        return flags.length > 4 && flags[4] === 0x31
      }
      carry = hay.subarray(Math.max(0, hay.length - (marker.length - 1)))
      pos += len
    }
    // No fuse block at all: this is not a build this code recognises, so
    // refuse rather than assume validation is off and risk an unbootable app.
    return null
  } catch (_error) {
    return null
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch (_error) { /* already closed */ }
    }
  }
}

/**
 * Find every `aboutProduct: "…"` assignment in the archive.
 * @param fd - the open archive.
 * @param size - its size in bytes.
 * @returns the absolute offsets and values of every occurrence.
 */
function scanProduct(fd, size) {
  const needle = Buffer.from(PRODUCT_KEY, 'utf8')
  const hits = []
  const CHUNK = 8 * 1024 * 1024
  const buf = Buffer.alloc(CHUNK)
  let carry = Buffer.alloc(0)
  let pos = 0
  while (pos < size) {
    const len = Math.min(CHUNK, size - pos)
    fs.readSync(fd, buf, 0, len, pos)
    const hay = Buffer.concat([carry, buf.subarray(0, len)])
    let at = hay.indexOf(needle)
    while (at !== -1) {
      const keyAt = pos - carry.length + at
      const valueStart = keyAt + needle.length
      const probe = Buffer.alloc(1)
      let end = valueStart
      while (end < size && end - valueStart < 128) {
        fs.readSync(fd, probe, 0, 1, end)
        if (probe[0] === 0x22) break
        end += 1
      }
      const value = Buffer.alloc(end - valueStart)
      fs.readSync(fd, value, 0, value.length, valueStart)
      hits.push({ keyAt, valueStart, valueEnd: end, value: value.toString('utf8'), valueBytes: value.length })
      at = hay.indexOf(needle, at + 1)
    }
    carry = hay.subarray(Math.max(0, hay.length - (needle.length - 1)))
    pos += len
  }
  return hits
}

/**
 * Pad a brand to the exact byte width the shell's own string occupies, so the
 * replacement changes no offsets anywhere in the archive.
 * @param text - the configured product name.
 * @param width - the shipped value's length in UTF-8 bytes.
 * @returns the padded text, or null when it does not fit.
 */
function padProduct(text, width) {
  const bytes = Buffer.byteLength(text, 'utf8')
  if (bytes === 0 || bytes > width) return null
  return text + ' '.repeat(width - bytes)
}

/**
 * Run one synchronous block with Electron's asar interception switched off.
 *
 * The host process runs under Electron, whose fs shim treats any path
 * containing `.asar` as an archive and fails to open it as a plain file — the
 * reason the shell's product name never changed. Every operation here is
 * synchronous, so no other code can observe the flag while it is set.
 * @param operation - the block to run.
 * @returns whatever the block returns.
 */
function withRawAsar(operation) {
  const previous = process.noAsar
  process.noAsar = true
  try {
    return operation()
  } finally {
    process.noAsar = previous
  }
}

/**
 * Replace the shell's product name — the text behind the tray tooltip, the
 * welcome window and the About box — with the configured brand.
 *
 * The archive is patched in place at byte-identical length: no offsets move,
 * the integrity header is left alone, and this build does not validate it (the
 * executable's fuse is off, which is checked before every write). The change
 * takes effect the next time DSH starts, because the shell reads these files
 * into memory at startup.
 * @param config - this entry's volatile configuration.
 * @param log - one-line reporter for the outcome.
 */
export function syncShellProduct(config, log) {
  withRawAsar(() => applyShellProduct(config, log))
}

/**
 * The body of {@link syncShellProduct}, run with asar interception off.
 * @param config - this entry's volatile configuration.
 * @param log - one-line reporter for the outcome.
 */
function applyShellProduct(config, log) {
  const wanted = String(config.shellProduct.get() ?? '').trim()
  const asar = shellAsarPath()
  if (asar === null) return
  const record = path.join(path.dirname(asar), SHELL_RECORD)
  if (wanted === '') {
    restoreShellProduct(log)
    return
  }

  // Fast path: the record says we already applied exactly this text, and one
  // cheap read confirms it, so an ordinary start never scans the archive.
  try {
    if (fs.existsSync(record)) {
      const saved = JSON.parse(fs.readFileSync(record, 'utf8'))
      const padded = padProduct(wanted, saved.width)
      if (padded !== null && padded === saved.custom && saved.values.length > 0) {
        const fd = fs.openSync(asar, 'r+')
        const probe = Buffer.alloc(saved.width)
        fs.readSync(fd, probe, 0, saved.width, saved.values[0].valueStart)
        fs.closeSync(fd)
        if (probe.toString('utf8') === saved.custom) {
          log('shell product already applied')
          return
        }
      }
    }
  } catch (_error) { /* fall through and patch again */ }

  const enabled = asarValidationEnabled(process.execPath)
  if (enabled !== false) {
    log(enabled === true
      ? 'shell product skipped: this build validates archive integrity, patching could stop it starting'
      : 'shell product skipped: the executable fuse could not be read')
    return
  }

  let fd
  try {
    fd = fs.openSync(asar, 'r+')
    const size = fs.fstatSync(fd).size
    const hits = scanProduct(fd, size)
    if (hits.length === 0) {
      log('shell product not found: this DSH build no longer carries it')
      return
    }
    const widths = new Set(hits.map((hit) => hit.valueBytes))
    const originals = new Set(hits.map((hit) => hit.value))
    if (widths.size !== 1 || originals.size !== 1) {
      log('shell product skipped: the archive holds unexpected values')
      return
    }
    const width = hits[0].valueBytes
    const original = hits[0].value
    const padded = padProduct(wanted, width)
    if (padded === null) {
      log(`shell product too long: ${String(Buffer.byteLength(wanted, 'utf8'))} bytes, the shell allows ${String(width)}`)
      return
    }
    const replacement = Buffer.from(`${PRODUCT_KEY}${padded}"`, 'utf8')
    const values = []
    for (const hit of hits) {
      const current = Buffer.alloc(hit.valueBytes)
      fs.readSync(fd, current, 0, hit.valueBytes, hit.valueStart)
      if (current.toString('utf8') !== original) continue
      fs.writeSync(fd, replacement, 0, replacement.length, hit.keyAt)
      values.push({ keyAt: hit.keyAt, valueStart: hit.valueStart })
    }
    if (values.length === 0) {
      log('shell product skipped: nothing in the archive matched')
      return
    }
    fs.writeFileSync(record, JSON.stringify({ fileSize: size, width, original, custom: padded, values }, null, 2))
    log(`shell product applied in ${String(values.length)} places; restart DSH to see it`)
  } catch (error) {
    log(`shell product failed: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch (_error) { /* already closed */ }
    }
  }
}

/**
 * Put the shell's own product name back, using the recorded offsets.
 * @param log - one-line reporter for the outcome.
 */
export function restoreShellProduct(log) {
  withRawAsar(() => applyShellProductRestore(log))
}

/**
 * The body of {@link restoreShellProduct}, run with asar interception off.
 * @param log - one-line reporter for the outcome.
 */
function applyShellProductRestore(log) {
  const asar = shellAsarPath()
  if (asar === null) return
  const record = path.join(path.dirname(asar), SHELL_RECORD)
  let saved
  try {
    if (!fs.existsSync(record)) return
    saved = JSON.parse(fs.readFileSync(record, 'utf8'))
  } catch (error) {
    log(`shell product restore skipped: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  let fd
  try {
    fd = fs.openSync(asar, 'r+')
    if (saved.fileSize !== undefined && fs.fstatSync(fd).size !== saved.fileSize) {
      log('shell product restore skipped: the archive changed since it was patched')
      return
    }
    const original = Buffer.from(`${PRODUCT_KEY}${saved.original}"`, 'utf8')
    let restored = 0
    for (const entry of saved.values) {
      const current = Buffer.alloc(saved.width)
      fs.readSync(fd, current, 0, saved.width, entry.valueStart)
      if (current.toString('utf8') === saved.custom) {
        fs.writeSync(fd, original, 0, original.length, entry.keyAt)
        restored += 1
      }
    }
    if (restored > 0) log(`shell product restored in ${String(restored)} places; restart DSH to see it`)
    fs.unlinkSync(record)
  } catch (error) {
    log(`shell product restore failed: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch (_error) { /* already closed */ }
    }
  }
}

/**
 * Put every desktop surface this plugin changed back to the shipped files and
 * shortcut locations. Runs when the plugin unloads — disabling or removing the
 * bundle must leave no trace — and is idempotent: with nothing to restore it
 * does nothing at all.
 * @param log - one-line reporter for the outcome.
 */
export function restoreDesktopArtwork(log) {
  restoreShellProduct(log)
  const dir = iconDirectory()
  if (dir === null) return
  const tray = path.join(dir, TRAY_ICON)
  const about = path.join(dir, ABOUT_ICON)
  const record = path.join(dir, SHORTCUT_RECORD)
  try {
    const restored = [restoreBackup(tray), restoreBackup(about)].some(Boolean)
    if (restored) log('desktop icon restored (plugin unloaded)')
  } catch (error) {
    log(`desktop icon restore failed: ${error instanceof Error ? error.message : String(error)}`)
  }
  syncShortcutIcons('restore', tray, '', record, undefined, log)
}

/**
 * The desktop and shell values this process last pushed through. A form write
 * that changes none of them must not spawn PowerShell or touch the archive
 * again — otherwise every save costs a full shortcut scan for nothing.
 */
let applied = null

/**
 * Read the three values the desktop work depends on.
 * @param config - this entry's volatile configuration.
 * @returns the current desktop and shell settings.
 */
function currentDesktopValues(config) {
  return {
    desktopIcon: String(config.desktopIcon.get() ?? ''),
    shortcutName: String(config.shortcutName.get() ?? ''),
    shellProduct: String(config.shellProduct.get() ?? ''),
  }
}

/**
 * Install the index rewrite, the desktop artwork synchronisation, and the
 * matching restore on unload.
 * @param ctx - this plugin's context.
 * @param config - validated volatile configuration.
 */
export function apply(ctx, config) {
  const log = (message) => {
    try {
      ctx.logger.info(`brand-customizer: ${message}`)
    } catch (_error) { /* logging must never break the plugin */ }
  }
  syncDesktopIcon(config, log)
  syncShellProduct(config, log)
  applied = currentDesktopValues(config)
  // Disabling or removing the bundle disposes this context, so the tray icon,
  // the About artwork, every shortcut and the shell's own product name go back
  // to the shipped values here instead of staying custom with nothing left to
  // change them.
  ctx.effect(() => () => restoreDesktopArtwork(log))
  // Every form write to this entry announces itself. Only the parts whose
  // value actually changed do work again: an unrelated save must not spawn
  // PowerShell or rewrite the archive.
  ctx.effect(() => ctx.on('settings/document-updated', (ns) => {
    if (ns !== ENTRY_ID) return
    const next = currentDesktopValues(config)
    const previous = applied
    applied = next
    if (previous === null) {
      syncDesktopIcon(config, log)
      syncShellProduct(config, log)
      return
    }
    if (next.desktopIcon !== previous.desktopIcon || next.shortcutName !== previous.shortcutName) {
      syncDesktopIcon(config, log)
    }
    if (next.shellProduct !== previous.shellProduct) syncShellProduct(config, log)
  }))
  const web = ctx.get('webServer')
  if (web !== undefined && typeof web.tapIndex === 'function') {
    const off = web.tapIndex(html => applyBrandIndex(html, config))
    ctx.effect(() => off)
  }
}
