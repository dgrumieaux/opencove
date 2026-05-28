import { expect, test } from '@playwright/test'
import {
  clearAndSeedWorkspace,
  createTestUserDataDir,
  launchApp,
  removePathWithRetry,
} from './workspace-canvas.helpers'

test.describe('Workspace Canvas - Agent Standby Header Pulse', () => {
  test('toggling the pulse setting updates the document dataset attribute', async () => {
    const userDataDir = await createTestUserDataDir()

    try {
      const { electronApp, window } = await launchApp({
        windowMode: 'offscreen',
        userDataDir,
        cleanupUserDataDir: true,
      })

      try {
        await clearAndSeedWorkspace(window, [], {
          settings: {
            standbyBannerEnabled: true,
            standbyHeaderPulseEnabled: false,
          },
        })

        // Default state: feature off, dataset attribute absent.
        await expect
          .poll(() => window.evaluate(() => document.documentElement.dataset.coveStandbyPulse))
          .toBeUndefined()

        await window.locator('[data-testid="app-header-settings"]').click()
        await expect(window.locator('.settings-panel')).toBeVisible()
        await window.locator('[data-testid="settings-section-nav-notifications"]').click()
        await expect(window.locator('#settings-section-notifications')).toBeVisible()

        const pulseToggle = window.locator(
          '[data-testid="settings-standby-header-pulse"] input[type="checkbox"]',
        )
        await expect(pulseToggle).toBeVisible()
        await expect(pulseToggle).not.toBeDisabled()
        await pulseToggle.setChecked(true)

        await expect
          .poll(() => window.evaluate(() => document.documentElement.dataset.coveStandbyPulse))
          .toBe('on')

        // Turning the master banner toggle off must clear the pulse attribute too,
        // since the pulse is gated under the banner.
        const bannerToggle = window.locator(
          '[data-testid="settings-agent-standby-banner-enabled"]',
        )
        await bannerToggle.setChecked(false)

        await expect
          .poll(() => window.evaluate(() => document.documentElement.dataset.coveStandbyPulse))
          .toBeUndefined()

        await expect(pulseToggle).toBeDisabled()
      } finally {
        await electronApp.close()
      }
    } finally {
      await removePathWithRetry(userDataDir)
    }
  })

  test('a standby agent header carries the data-agent-status attribute', async () => {
    const userDataDir = await createTestUserDataDir()

    try {
      const { electronApp, window } = await launchApp({
        windowMode: 'offscreen',
        userDataDir,
        cleanupUserDataDir: true,
      })

      try {
        await clearAndSeedWorkspace(
          window,
          [
            {
              id: 'agent-pulse-target',
              title: 'Agent under test',
              position: { x: 200, y: 160 },
              width: 520,
              height: 320,
              kind: 'agent',
              status: 'standby',
            },
          ],
          {
            settings: {
              standbyBannerEnabled: true,
              standbyHeaderPulseEnabled: true,
            },
          },
        )

        const header = window
          .locator('.react-flow__node[data-id="agent-pulse-target"] .terminal-node__header')
          .first()
        await expect(header).toBeVisible()
        await expect(header).toHaveAttribute('data-agent-status', 'standby')

        await expect
          .poll(() => window.evaluate(() => document.documentElement.dataset.coveStandbyPulse))
          .toBe('on')
      } finally {
        await electronApp.close()
      }
    } finally {
      await removePathWithRetry(userDataDir)
    }
  })

  test('prefers-reduced-motion disables the pulse animation', async () => {
    const userDataDir = await createTestUserDataDir()

    try {
      const { electronApp, window } = await launchApp({
        windowMode: 'offscreen',
        userDataDir,
        cleanupUserDataDir: true,
      })

      try {
        await window.emulateMedia({ reducedMotion: 'reduce' })

        await clearAndSeedWorkspace(
          window,
          [
            {
              id: 'agent-pulse-reduced-motion',
              title: 'Agent reduced motion',
              position: { x: 200, y: 160 },
              width: 520,
              height: 320,
              kind: 'agent',
              status: 'standby',
            },
          ],
          {
            settings: {
              standbyBannerEnabled: true,
              standbyHeaderPulseEnabled: true,
            },
          },
        )

        const header = window
          .locator('.react-flow__node[data-id="agent-pulse-reduced-motion"] .terminal-node__header')
          .first()
        await expect(header).toBeVisible()

        const animationName = await header.evaluate(
          element => window.getComputedStyle(element).animationName,
        )
        expect(animationName).toBe('none')
      } finally {
        await electronApp.close()
      }
    } finally {
      await removePathWithRetry(userDataDir)
    }
  })
})
