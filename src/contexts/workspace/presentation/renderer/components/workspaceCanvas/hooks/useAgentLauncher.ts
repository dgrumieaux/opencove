import { useCallback, useState } from 'react'
import type { Node } from '@xyflow/react'
import { useTranslation } from '@app/renderer/i18n'
import {
  resolveAgentModel,
  type AgentSettings,
  type StandardWindowSizeBucket,
} from '@contexts/settings/domain/agentSettings'
import { resolveSpaceWorkingDirectory } from '@contexts/space/application/resolveSpaceWorkingDirectory'
import type { AgentNodeData, Point, TerminalNodeData, WorkspaceSpaceState } from '../../../types'
import { clearResumeSessionBinding } from '../../../utils/agentResumeBinding'
import { resolveNodePlacementAnchorFromViewportCenter, toErrorMessage } from '../helpers'
import type { ContextMenuState, CreateNodeInput, ShowWorkspaceCanvasMessage } from '../types'
import type { AgentSubfolderPickerState } from '../view/AgentSubfolderPickerDialog'
import {
  assignNodeToSpaceAndExpand,
  findContainingSpaceByAnchor,
} from './useInteractions.spaceAssignment'
import { resolveDefaultAgentLaunchGeometry } from './agentLaunchGeometry'
import { joinMountSubfolder, normalizeRelativeSubfolder } from './agentLaunchSubfolder'
import {
  buildMergedAgentLaunchEnv,
  launchWorkspaceAgentSession,
  resolveAgentExecutableOverride,
  resolveWorkspaceAgentLaunchBinding,
} from './useWorkspaceAgentLaunch.shared'

interface UseAgentLauncherParams {
  agentSettings: AgentSettings
  workspaceId: string
  workspacePath: string
  environmentVariables?: Record<string, string>
  nodesRef: React.MutableRefObject<Node<TerminalNodeData>[]>
  setNodes: (
    updater: (prevNodes: Node<TerminalNodeData>[]) => Node<TerminalNodeData>[],
    options?: { syncLayout?: boolean },
  ) => void
  spacesRef: React.MutableRefObject<WorkspaceSpaceState[]>
  onSpacesChange: (spaces: WorkspaceSpaceState[]) => void
  onRequestPersistFlush?: () => void
  onShowMessage?: ShowWorkspaceCanvasMessage
  contextMenu: ContextMenuState | null
  setContextMenu: (next: ContextMenuState | null) => void
  createNodeForSession: (input: CreateNodeInput) => Promise<Node<TerminalNodeData> | null>
  standardWindowSizeBucket: StandardWindowSizeBucket
  buildAgentNodeTitle: (
    provider: AgentNodeData['provider'],
    effectiveModel: string | null,
  ) => string
}

export function useWorkspaceCanvasAgentLauncher({
  agentSettings,
  workspaceId,
  workspacePath,
  environmentVariables,
  nodesRef,
  setNodes,
  spacesRef,
  onSpacesChange,
  onRequestPersistFlush,
  onShowMessage,
  contextMenu,
  setContextMenu,
  createNodeForSession,
  standardWindowSizeBucket,
  buildAgentNodeTitle,
}: UseAgentLauncherParams): {
  openAgentLauncher: () => void
  openAgentLauncherForProvider: (provider: AgentNodeData['provider']) => void
  openAgentLauncherForProviderWithSubfolder: (provider: AgentNodeData['provider']) => void
  agentSubfolderPicker: AgentSubfolderPickerState | null
} {
  const { t } = useTranslation()
  const [agentSubfolderPicker, setAgentSubfolderPicker] =
    useState<AgentSubfolderPickerState | null>(null)

  const launchAgentForProvider = useCallback(
    async (
      provider: AgentNodeData['provider'],
      cursorAnchor: Point,
      anchorSpace: WorkspaceSpaceState | null,
      relativeSubfolder: string,
    ): Promise<void> => {
      try {
        const launchGeometry = resolveDefaultAgentLaunchGeometry({
          bucket: standardWindowSizeBucket,
          provider,
          terminalFontSize: agentSettings.terminalFontSize,
        })
        const anchor = resolveNodePlacementAnchorFromViewportCenter(
          cursorAnchor,
          launchGeometry.frameSize,
        )
        const model = resolveAgentModel(agentSettings, provider)
        const executablePathOverride = resolveAgentExecutableOverride(agentSettings, provider)
        const mergedEnv = buildMergedAgentLaunchEnv(agentSettings, provider, environmentVariables)
        let initialBinding: Awaited<ReturnType<typeof resolveWorkspaceAgentLaunchBinding>>
        try {
          initialBinding = await resolveWorkspaceAgentLaunchBinding({
            workspaceId,
            workspacePath,
            currentMountId: anchorSpace?.targetMountId ?? null,
            executionDirectory: resolveSpaceWorkingDirectory(anchorSpace, workspacePath),
            targetSpace: anchorSpace,
            spacesRef,
            onSpacesChange,
            onRequestPersistFlush,
            mountQueryFailurePolicy: anchorSpace ? 'ignore' : 'throw',
          })
        } catch (error) {
          onShowMessage?.(
            t('messages.mountListFailed', { message: toErrorMessage(error) }),
            'error',
          )
          return
        }

        const launchExecutionDirectory =
          relativeSubfolder.length > 0
            ? joinMountSubfolder(initialBinding.executionDirectory, relativeSubfolder)
            : initialBinding.executionDirectory

        const launched = await launchWorkspaceAgentSession({
          mountId: initialBinding.mountId,
          executionDirectory: launchExecutionDirectory,
          prompt: '',
          provider,
          mode: 'new',
          model,
          executablePathOverride,
          mergedEnv,
          agentSettings,
          launchGeometry,
          retryResolveMountBinding: async failedMountId => {
            const nextBinding = await resolveWorkspaceAgentLaunchBinding({
              workspaceId,
              workspacePath,
              currentMountId: null,
              executionDirectory: launchExecutionDirectory,
              targetSpace: anchorSpace,
              spacesRef,
              onSpacesChange,
              onRequestPersistFlush,
              mountQueryFailurePolicy: anchorSpace ? 'ignore' : 'throw',
            })
            return nextBinding.mountId && nextBinding.mountId !== failedMountId ? nextBinding : null
          },
        })

        const modelLabel = launched.effectiveModel ?? model

        const created = await createNodeForSession({
          sessionId: launched.sessionId,
          profileId: launched.profileId,
          runtimeKind: launched.runtimeKind as CreateNodeInput['runtimeKind'],
          terminalGeometry: launchGeometry.terminalGeometry,
          title: buildAgentNodeTitle(provider, modelLabel),
          anchor,
          kind: 'agent',
          placement: {
            targetSpaceRect: anchorSpace?.rect ?? null,
          },
          agent: {
            provider,
            prompt: '',
            model,
            effectiveModel: launched.effectiveModel,
            launchMode: 'new',
            ...clearResumeSessionBinding(),
            executionDirectory: launched.executionDirectory,
            expectedDirectory: launched.executionDirectory,
            directoryMode: relativeSubfolder.length > 0 ? 'custom' : 'workspace',
            customDirectory: relativeSubfolder.length > 0 ? relativeSubfolder : null,
            shouldCreateDirectory: false,
            taskId: null,
          },
        })

        if (!created) {
          return
        }

        if (!anchorSpace) {
          return
        }

        assignNodeToSpaceAndExpand({
          createdNodeId: created.id,
          targetSpaceId: anchorSpace.id,
          spacesRef,
          nodesRef,
          setNodes,
          onSpacesChange,
        })

        onRequestPersistFlush?.()
      } catch (error) {
        onShowMessage?.(
          t('messages.agentLaunchFailed', { message: toErrorMessage(error) }),
          'error',
        )
      }
    },
    [
      agentSettings,
      buildAgentNodeTitle,
      createNodeForSession,
      environmentVariables,
      nodesRef,
      onRequestPersistFlush,
      onShowMessage,
      onSpacesChange,
      setNodes,
      spacesRef,
      standardWindowSizeBucket,
      t,
      workspaceId,
      workspacePath,
    ],
  )

  const openAgentLauncherForProvider = useCallback(
    (provider: AgentNodeData['provider']) => {
      if (!contextMenu || contextMenu.kind !== 'pane') {
        return
      }

      const cursorAnchor: Point = {
        x: contextMenu.flowX,
        y: contextMenu.flowY,
      }
      const anchorSpace = findContainingSpaceByAnchor(spacesRef.current, cursorAnchor)
      setContextMenu(null)

      void launchAgentForProvider(provider, cursorAnchor, anchorSpace, '')
    },
    [contextMenu, launchAgentForProvider, setContextMenu, spacesRef],
  )

  const openAgentLauncherForProviderWithSubfolder = useCallback(
    (provider: AgentNodeData['provider']) => {
      if (!contextMenu || contextMenu.kind !== 'pane') {
        return
      }

      const cursorAnchor: Point = {
        x: contextMenu.flowX,
        y: contextMenu.flowY,
      }
      const anchorSpace = findContainingSpaceByAnchor(spacesRef.current, cursorAnchor)
      setContextMenu(null)

      void (async () => {
        let binding: Awaited<ReturnType<typeof resolveWorkspaceAgentLaunchBinding>>
        try {
          binding = await resolveWorkspaceAgentLaunchBinding({
            workspaceId,
            workspacePath,
            currentMountId: anchorSpace?.targetMountId ?? null,
            executionDirectory: resolveSpaceWorkingDirectory(anchorSpace, workspacePath),
            targetSpace: anchorSpace,
            spacesRef,
            onSpacesChange,
            onRequestPersistFlush,
            mountQueryFailurePolicy: anchorSpace ? 'ignore' : 'throw',
          })
        } catch (error) {
          onShowMessage?.(
            t('messages.mountListFailed', { message: toErrorMessage(error) }),
            'error',
          )
          return
        }

        setAgentSubfolderPicker({
          mountId: binding.mountId,
          mountRoot: binding.executionDirectory,
          onSelect: (rawSubfolder: string) => {
            const normalized = normalizeRelativeSubfolder(rawSubfolder)
            setAgentSubfolderPicker(null)
            if (normalized === null) {
              onShowMessage?.(t('messages.agentLaunchSubfolderInvalid'), 'error')
              return
            }
            void launchAgentForProvider(provider, cursorAnchor, anchorSpace, normalized)
          },
          onCancel: () => {
            setAgentSubfolderPicker(null)
          },
        })
      })()
    },
    [
      contextMenu,
      launchAgentForProvider,
      onRequestPersistFlush,
      onShowMessage,
      onSpacesChange,
      setContextMenu,
      spacesRef,
      t,
      workspaceId,
      workspacePath,
    ],
  )

  const openAgentLauncher = useCallback(() => {
    openAgentLauncherForProvider(agentSettings.defaultProvider)
  }, [agentSettings.defaultProvider, openAgentLauncherForProvider])

  return {
    openAgentLauncher,
    openAgentLauncherForProvider,
    openAgentLauncherForProviderWithSubfolder,
    agentSubfolderPicker,
  }
}
