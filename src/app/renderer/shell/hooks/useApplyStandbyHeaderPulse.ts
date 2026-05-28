import { useEffect } from 'react'

export function useApplyStandbyHeaderPulse(enabled: boolean): void {
  useEffect(() => {
    const root = document.documentElement
    const nextValue = enabled ? 'on' : undefined
    if (root.dataset.coveStandbyPulse === nextValue) {
      return
    }

    if (nextValue === undefined) {
      delete root.dataset.coveStandbyPulse
    } else {
      root.dataset.coveStandbyPulse = nextValue
    }
  }, [enabled])
}
