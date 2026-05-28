import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, Folder } from 'lucide-react'
import { useTranslation } from '@app/renderer/i18n'
import type { FileSystemEntry } from '@shared/contracts/dto'
import { fromFileUri, toFileUri } from '@contexts/filesystem/domain/fileUri'
import { resolveFilesystemApiForMount } from '../../../utils/mountAwareFilesystemApi'
import { toErrorMessage } from '../helpers'

export interface AgentSubfolderPickerState {
  mountId: string | null
  mountRoot: string
  onSelect: (relativeSubfolder: string) => void
  onCancel: () => void
}

function sortEntries(a: FileSystemEntry, b: FileSystemEntry): number {
  return a.name.localeCompare(b.name)
}

function toForwardSlashes(value: string): string {
  return value.replace(/\\/g, '/')
}

function stripTrailingSlashes(value: string): string {
  return value.replace(/[\\/]+$/, '')
}

function relativizeFromRoot(rootForwardSlash: string, currentForwardSlash: string): string {
  if (currentForwardSlash === rootForwardSlash) {
    return ''
  }

  const prefix = rootForwardSlash.endsWith('/') ? rootForwardSlash : `${rootForwardSlash}/`
  if (currentForwardSlash.startsWith(prefix)) {
    return currentForwardSlash.slice(prefix.length)
  }

  return currentForwardSlash
}

export function AgentSubfolderPickerDialog({
  picker,
}: {
  picker: AgentSubfolderPickerState | null
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const requestCounterRef = useRef(0)
  const [currentPath, setCurrentPath] = useState<string>('')
  const [entries, setEntries] = useState<FileSystemEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [showHidden, setShowHidden] = useState(false)

  const filesystem = useMemo(
    () => (picker ? resolveFilesystemApiForMount(picker.mountId) : null),
    [picker],
  )

  const mountRootForwardSlash = useMemo(
    () => (picker ? stripTrailingSlashes(toForwardSlashes(picker.mountRoot)) : ''),
    [picker],
  )

  const loadDirectory = useCallback(
    async (absolutePath: string): Promise<void> => {
      if (!filesystem) {
        return
      }

      const requestId = (requestCounterRef.current += 1)
      setIsBusy(true)
      setError(null)

      try {
        const result = await filesystem.readDirectory({ uri: toFileUri(absolutePath) })

        if (requestCounterRef.current !== requestId) {
          return
        }

        const directories = (result.entries ?? [])
          .filter(entry => entry.kind === 'directory')
          .slice()
          .sort(sortEntries)
        setCurrentPath(absolutePath)
        setEntries(directories)
      } catch (caughtError) {
        if (requestCounterRef.current !== requestId) {
          return
        }
        setError(toErrorMessage(caughtError))
      } finally {
        if (requestCounterRef.current === requestId) {
          setIsBusy(false)
        }
      }
    },
    [filesystem],
  )

  useEffect(() => {
    if (!picker) {
      return
    }

    setCurrentPath(picker.mountRoot)
    setEntries([])
    setError(null)
    void loadDirectory(picker.mountRoot)
  }, [loadDirectory, picker])

  if (!picker || !document.body) {
    return null
  }

  const currentForwardSlash = stripTrailingSlashes(toForwardSlashes(currentPath))
  const isAtRoot = currentForwardSlash === mountRootForwardSlash
  const relativeSubfolder = relativizeFromRoot(mountRootForwardSlash, currentForwardSlash)
  const displayedEntries = showHidden
    ? entries
    : entries.filter(entry => !entry.name.startsWith('.'))

  const navigateUp = (): void => {
    if (isAtRoot) {
      return
    }
    const lastSlashIndex = currentForwardSlash.lastIndexOf('/')
    if (lastSlashIndex < 0) {
      return
    }
    const parent = currentForwardSlash.slice(0, lastSlashIndex)
    const parentNative = fromFileUri(toFileUri(parent)) ?? parent
    void loadDirectory(parentNative)
  }

  const navigateInto = (entry: FileSystemEntry): void => {
    const nativePath = fromFileUri(entry.uri)
    if (!nativePath) {
      return
    }
    void loadDirectory(nativePath)
  }

  return createPortal(
    <div
      className="cove-window-backdrop agent-subfolder-picker-backdrop"
      data-testid="agent-subfolder-picker-dialog"
      onClick={() => {
        picker.onCancel()
      }}
    >
      <section
        className="cove-window agent-subfolder-picker"
        onClick={event => {
          event.stopPropagation()
        }}
      >
        <header className="agent-subfolder-picker__header">
          <h3>{t('agentSubfolderPicker.title')}</h3>
          <p className="agent-subfolder-picker__meta" title={currentPath}>
            {isAtRoot
              ? t('agentSubfolderPicker.atRoot')
              : t('agentSubfolderPicker.currentSelection', { path: relativeSubfolder })}
          </p>
        </header>

        <div className="agent-subfolder-picker__toolbar">
          <button
            type="button"
            className="agent-subfolder-picker__nav"
            data-testid="agent-subfolder-picker-up"
            disabled={isAtRoot || isBusy}
            onClick={() => {
              navigateUp()
            }}
          >
            <ChevronLeft className="agent-subfolder-picker__nav-icon" aria-hidden="true" />
            <span>{t('agentSubfolderPicker.upOneLevel')}</span>
          </button>
          <label className="agent-subfolder-picker__hidden-toggle">
            <input
              type="checkbox"
              data-testid="agent-subfolder-picker-show-hidden"
              checked={showHidden}
              onChange={event => setShowHidden(event.target.checked)}
            />
            <span>{t('agentSubfolderPicker.showHidden')}</span>
          </label>
        </div>

        <div
          className="agent-subfolder-picker__list"
          data-testid="agent-subfolder-picker-list"
          role="list"
        >
          {isBusy ? (
            <div className="agent-subfolder-picker__empty">{t('agentSubfolderPicker.loading')}</div>
          ) : displayedEntries.length === 0 ? (
            <div className="agent-subfolder-picker__empty">{t('agentSubfolderPicker.empty')}</div>
          ) : (
            displayedEntries.map(entry => (
              <button
                key={entry.uri}
                type="button"
                className="agent-subfolder-picker__entry"
                data-testid={`agent-subfolder-picker-entry-${entry.name}`}
                onClick={() => {
                  navigateInto(entry)
                }}
              >
                <Folder className="agent-subfolder-picker__entry-icon" aria-hidden="true" />
                <span className="agent-subfolder-picker__entry-name">{entry.name}</span>
              </button>
            ))
          )}
        </div>

        {error ? <p className="cove-window__error agent-subfolder-picker__error">{error}</p> : null}

        <div className="cove-window__actions agent-subfolder-picker__actions">
          <button
            type="button"
            className="cove-window__action cove-window__action--ghost"
            data-testid="agent-subfolder-picker-cancel"
            onClick={() => {
              picker.onCancel()
            }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="cove-window__action cove-window__action--primary"
            data-testid="agent-subfolder-picker-confirm"
            disabled={isBusy || isAtRoot}
            onClick={() => {
              picker.onSelect(relativeSubfolder)
            }}
          >
            {t('agentSubfolderPicker.confirm')}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  )
}
