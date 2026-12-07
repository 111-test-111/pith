/**
 * Path formatting for transcript attachments, tool output and changed files.
 */

export function normalizeSlashes(path: string): string {
  return path.replace(/\\/g, '/')
}

export function isAbsolutePath(path: string): boolean {
  return path.startsWith('/') || /^[A-Za-z]:\//.test(path)
}

/** A leading marker needs the host's home directory; an embedded ~ is literal. */
export function isHomePath(path: string): boolean {
  return path === '~' || path.startsWith('~/')
}

/** Resolves `.` / `..` segments in an already-slashed absolute path. */
export function collapseSegments(path: string): string {
  const root = /^(?:\/\/[^/]+\/[^/]+|[a-z]:\/|\/)/i.exec(path)?.[0] ?? ''
  const segments: string[] = []
  for (const segment of path.slice(root.length).split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') segments.pop()
    else segments.push(segment)
  }
  const tail = segments.join('/')
  return root.startsWith('//') && tail ? `${root}/${tail}` : root + tail
}

/** Make tool paths uniform; preserve a leading ~ for main to expand before IO. */
export function resolveFromCwd(rawPath: string, cwd: string | null | undefined): string {
  const path = normalizeSlashes(rawPath)
  if (isHomePath(path)) return path
  if (isAbsolutePath(path)) return collapseSegments(path)
  if (!cwd) return path
  const base = normalizeSlashes(cwd).replace(/\/+$/, '')
  return collapseSegments(`${base}/${path}`)
}

/** The path as the user should read it: shortened to the workspace when it can be. */
export function relativize(filePath: string, cwd: string | null | undefined): string {
  if (!cwd) return filePath
  const prefix = `${normalizeSlashes(cwd).replace(/\/+$/, '')}/`
  return filePath.startsWith(prefix) ? filePath.slice(prefix.length) : filePath
}

/** Keep a short label for a known project file and show the full path outside it. */
export function fileTooltipLabel(path: string, cwd: string | null | undefined, label = path): string {
  if (!path) return label
  const absolute = resolveFromCwd(path, cwd)
  const relative = relativize(absolute, cwd)
  return relative !== absolute && !normalizeSlashes(label).split('/').includes('..') ? label : relative
}

/** The directory portion of a slashed path, `''` when the path has none. */
function dirname(slashedPath: string): string {
  const index = slashedPath.lastIndexOf('/')
  if (index < 0) return ''
  if (index === 0) return '/'
  return slashedPath.slice(0, index)
}

/**
 * The directory a tool call's target file lives in, as the transcript should
 * render it beside the filename: relative to the session cwd when the file
 * lies inside it, absolute otherwise (a relative spelling of an outside-cwd
 * directory is not resolvable by the reader). Empty when that directory IS the
 * cwd root — there the filename alone already says everything.
 */
export function displayToolDir(rawPath: string, cwd: string | null | undefined): string {
  if (!rawPath) return ''
  const absolute = resolveFromCwd(rawPath, cwd)
  if (cwd) {
    const base = normalizeSlashes(cwd).replace(/\/+$/, '')
    if (base && absolute.startsWith(`${base}/`)) return dirname(absolute.slice(base.length + 1))
  }
  return dirname(absolute)
}
