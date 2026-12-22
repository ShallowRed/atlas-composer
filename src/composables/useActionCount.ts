import type { AudienceAction } from '@/core/telemetry/audience'
import { useAtlasStore } from '@/stores/atlas'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useTelemetryStore } from '@/stores/telemetry'

// Counts an action on the open map
export function useActionCount() {
  const atlasStore = useAtlasStore()
  const presetDefaults = usePresetDefaultsStore()
  const telemetryStore = useTelemetryStore()

  function countAction(action: AudienceAction): void {
    telemetryStore.countAction(action, { atlasId: atlasStore.selectedAtlasId, presetId: presetDefaults.presetId })
  }

  return { countAction }
}
