function stripTrailingSlash(value: string): string {
  return value.replace(/[\\/]+$/, '')
}

function toForwardSlashes(value: string): string {
  return value.replace(/\\/g, '/')
}

export function normalizeRelativeSubfolder(rawInput: string): string | null {
  const trimmed = rawInput.trim()
  if (trimmed.length === 0) {
    return ''
  }

  const slashed = toForwardSlashes(trimmed)
    .replace(/^[\\/]+/, '')
    .replace(/[\\/]+$/, '')
  if (slashed.length === 0) {
    return ''
  }

  const segments = slashed.split('/')
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      return null
    }
  }

  return segments.join('/')
}

export function joinMountSubfolder(mountRoot: string, relativeSubfolder: string): string {
  const root = stripTrailingSlash(mountRoot)
  if (relativeSubfolder.length === 0) {
    return mountRoot
  }

  const usesBackslashes = root.includes('\\') && !root.includes('/')
  const separator = usesBackslashes ? '\\' : '/'
  const segments = relativeSubfolder.split('/')
  return [root, ...segments].join(separator)
}
