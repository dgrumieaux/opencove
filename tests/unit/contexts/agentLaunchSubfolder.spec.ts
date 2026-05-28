import { describe, expect, it } from 'vitest'
import {
  joinMountSubfolder,
  normalizeRelativeSubfolder,
} from '../../../src/contexts/workspace/presentation/renderer/components/workspaceCanvas/hooks/agentLaunchSubfolder'

describe('normalizeRelativeSubfolder', () => {
  it('returns the empty string for blank input', () => {
    expect(normalizeRelativeSubfolder('')).toBe('')
    expect(normalizeRelativeSubfolder('   ')).toBe('')
    expect(normalizeRelativeSubfolder('/')).toBe('')
  })

  it('strips leading and trailing slashes', () => {
    expect(normalizeRelativeSubfolder('/src/')).toBe('src')
    expect(normalizeRelativeSubfolder('src/backend/')).toBe('src/backend')
  })

  it('normalizes backslashes', () => {
    expect(normalizeRelativeSubfolder('src\\backend')).toBe('src/backend')
  })

  it('rejects parent-directory traversal', () => {
    expect(normalizeRelativeSubfolder('..')).toBeNull()
    expect(normalizeRelativeSubfolder('src/../secrets')).toBeNull()
    expect(normalizeRelativeSubfolder('./src')).toBeNull()
  })

  it('rejects empty segments from doubled slashes', () => {
    expect(normalizeRelativeSubfolder('src//backend')).toBeNull()
  })
})

describe('joinMountSubfolder', () => {
  it('returns the mount root when the subfolder is empty', () => {
    expect(joinMountSubfolder('/home/me/project', '')).toBe('/home/me/project')
  })

  it('joins posix paths', () => {
    expect(joinMountSubfolder('/home/me/project', 'src/backend')).toBe(
      '/home/me/project/src/backend',
    )
  })

  it('strips a trailing slash before joining', () => {
    expect(joinMountSubfolder('/home/me/project/', 'src')).toBe('/home/me/project/src')
  })

  it('joins windows-style backslashed roots', () => {
    expect(joinMountSubfolder('C:\\Users\\me\\project', 'src/backend')).toBe(
      'C:\\Users\\me\\project\\src\\backend',
    )
  })
})
