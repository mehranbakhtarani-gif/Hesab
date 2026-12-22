import {
  MAX_MESH_RECORD_LIFECYCLE_EVENTS,
  mergeMeshRecordLifecycleEvents,
  validateMeshRecordLifecycleEvents,
  type MeshRecordLifecycleEvent,
} from './meshRecordLifecycle';

export { MAX_MESH_RECORD_LIFECYCLE_EVENTS };

export interface MeshLifecycleRetentionPlan {
  accepted: boolean;
  currentEventCount: number;
  incomingUniqueEventCount: number;
  resultingEventCount: number;
  compactedEventIds: string[];
  events: MeshRecordLifecycleEvent[];
  reason: 'within-capacity' | 'checkpoint-required';
}

/**
 * Compute a fail-closed retention plan.
 *
 * The current wire protocol has no causal checkpoint or per-peer checkpoint
 * acknowledgement. Therefore no historical event is safe to prune: a peer may
 * be offline and later replay an event whose ancestry would be lost. Once the
 * cap is reached, new unique lifecycle events are rejected until a future,
 * versioned checkpoint protocol proves every paired peer has advanced.
 */
export function planMeshRecordLifecycleRetention(
  existing: readonly MeshRecordLifecycleEvent[],
  incoming: readonly MeshRecordLifecycleEvent[],
): MeshLifecycleRetentionPlan {
  validateMeshRecordLifecycleEvents(existing);
  validateMeshRecordLifecycleEvents(incoming);

  const existingIds = new Set(existing.map((event) => event.id));
  const incomingUniqueEventCount = new Set(
    incoming.filter((event) => !existingIds.has(event.id)).map((event) => event.id),
  ).size;
  const resultingEventCount = existingIds.size + incomingUniqueEventCount;

  if (resultingEventCount > MAX_MESH_RECORD_LIFECYCLE_EVENTS) {
    return {
      accepted: false,
      currentEventCount: existingIds.size,
      incomingUniqueEventCount,
      resultingEventCount,
      compactedEventIds: [],
      events: [],
      reason: 'checkpoint-required',
    };
  }

  return {
    accepted: true,
    currentEventCount: existingIds.size,
    incomingUniqueEventCount,
    resultingEventCount,
    compactedEventIds: [],
    events: mergeMeshRecordLifecycleEvents(existing, incoming),
    reason: 'within-capacity',
  };
}
