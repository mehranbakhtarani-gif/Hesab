import {
  resolveMeshRecordLifecycle,
  validateMeshRecordLifecycleEvents,
  type MeshRecordLifecycleEvent,
  type MeshRecordLifecycleKind,
  type MeshRecordLifecycleResolution,
} from './meshRecordLifecycle';

/**
 * Schema-v2 lifecycle ordering primitives.
 *
 * This module deliberately does not enable compaction. It establishes strict
 * per-origin sequence validation for the next wire version while schema-v1
 * remains readable. Persistence must allocate the sequence in the same
 * IndexedDB transaction as the lifecycle event, business mutation, audit row,
 * and outbox item before callers may emit v2 events.
 */

export interface MeshRecordLifecycleEventV2 {
  id: string;
  schemaVersion: 2;
  originDeviceId: string;
  originEpoch: string;
  originSequence: number;
  storageKey: string;
  recordId: string;
  kind: MeshRecordLifecycleKind;
  supersedes: string[];
}

export interface MeshLifecycleOriginFrontier {
  originDeviceId: string;
  originEpoch: string;
  coveredThroughSequence: number;
}

function isSafeIdentifier(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

/** Validate a single v2 event before it enters a merge or persistence path. */
export function validateMeshRecordLifecycleEventV2(
  value: unknown,
): asserts value is MeshRecordLifecycleEventV2 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid schema-v2 lifecycle event.');
  }
  const event = value as Record<string, unknown>;
  if (event.schemaVersion !== 2 ||
      !isSafeIdentifier(event.id, 256) ||
      !isSafeIdentifier(event.originDeviceId, 128) ||
      !isSafeIdentifier(event.originEpoch, 128) ||
      !Number.isSafeInteger(event.originSequence) || (event.originSequence as number) < 1 ||
      !isSafeIdentifier(event.storageKey, 200) ||
      !isSafeIdentifier(event.recordId, 256) ||
      (event.kind !== 'delete' && event.kind !== 'restore') ||
      !Array.isArray(event.supersedes) || event.supersedes.length > 5000 ||
      event.supersedes.some((id) => !isSafeIdentifier(id, 256)) ||
      new Set(event.supersedes).size !== event.supersedes.length ||
      event.supersedes.includes(event.id)) {
    throw new Error('Invalid schema-v2 lifecycle event.');
  }
}

/**
 * Validate an unordered batch. Sequence reuse is corruption even when event
 * UUIDs differ. Gaps are allowed during ordinary delivery; checkpoint
 * frontiers must use the separate contiguous-prefix validator below.
 */
export function validateMeshRecordLifecycleEventsV2(
  input: unknown,
): asserts input is MeshRecordLifecycleEventV2[] {
  if (!Array.isArray(input) || input.length > 5000) {
    throw new Error('Invalid schema-v2 lifecycle event collection.');
  }
  const byId = new Map<string, MeshRecordLifecycleEventV2>();
  const bySequence = new Map<string, string>();
  for (const candidate of input) {
    validateMeshRecordLifecycleEventV2(candidate);
    const prior = byId.get(candidate.id);
    if (prior) {
      if (JSON.stringify(prior) !== JSON.stringify(candidate)) {
        throw new Error('Conflicting schema-v2 lifecycle event ID.');
      }
      throw new Error('Duplicate schema-v2 lifecycle event ID.');
    }
    const sequenceKey = JSON.stringify([
      candidate.originDeviceId, candidate.originEpoch, candidate.originSequence,
    ]);
    const priorId = bySequence.get(sequenceKey);
    if (priorId && priorId !== candidate.id) {
      throw new Error('Lifecycle origin sequence was reused by another event.');
    }
    byId.set(candidate.id, candidate);
    bySequence.set(sequenceKey, candidate.id);
  }

  for (const event of byId.values()) {
    for (const predecessorId of event.supersedes) {
      const predecessor = byId.get(predecessorId);
      if (predecessor && (
        predecessor.storageKey !== event.storageKey ||
        predecessor.recordId !== event.recordId
      )) {
        throw new Error('Lifecycle event cannot supersede a different record.');
      }
      if (predecessor && predecessor.originDeviceId === event.originDeviceId &&
          predecessor.originEpoch === event.originEpoch &&
          predecessor.originSequence >= event.originSequence) {
        throw new Error('Lifecycle event supersedes a non-ancestor origin sequence.');
      }
    }
  }
}


/**
 * V2 is initially transported as a shadow beside the v1 event that drives
 * current record resolution. Requiring a one-to-one immutable match prevents
 * mixed-version peers from interpreting different lifecycle histories.
 */
export function assertMeshLifecycleV2MatchesV1(
  v1Events: readonly MeshRecordLifecycleEvent[],
  v2Events: readonly MeshRecordLifecycleEventV2[],
): void {
  validateMeshRecordLifecycleEvents([...v1Events]);
  validateMeshRecordLifecycleEventsV2([...v2Events]);
  if (v1Events.length !== v2Events.length) {
    throw new Error('Schema-v2 lifecycle shadow must match every schema-v1 event.');
  }
  const v2ById = new Map(v2Events.map((event) => [event.id, event]));
  for (const event of v1Events) {
    const shadow = v2ById.get(event.id);
    if (!shadow || shadow.originDeviceId !== event.originDeviceId ||
        shadow.storageKey !== event.storageKey || shadow.recordId !== event.recordId ||
        shadow.kind !== event.kind ||
        JSON.stringify([...shadow.supersedes].sort()) !== JSON.stringify([...event.supersedes].sort())) {
      throw new Error('Schema-v2 lifecycle shadow does not match its schema-v1 event.');
    }
  }
}

/** Fail closed if receiver v2 history changed after packet validation began. */
export function assertMeshLifecycleV2MetadataBaseline(
  existing: ReadonlyArray<{ key: string; value: unknown }>,
  baseline: ReadonlyArray<{ key: string; value: unknown }>,
): void {
  const sort = (rows: ReadonlyArray<{ key: string; value: unknown }>) =>
    rows.slice().sort((left, right) => left.key.localeCompare(right.key));
  const actual = sort(existing.filter((entry) => entry.key.startsWith('meshLifecycleV2:event:')));
  const expected = sort(baseline);
  const stable = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(',')}}`;
    return JSON.stringify(value) ?? String(value);
  };
  if (actual.length !== expected.length || actual.some((entry, index) =>
    entry.key !== expected[index]?.key || stable(entry.value) !== stable(expected[index]?.value))) {
    throw new Error('Schema-v2 lifecycle history changed concurrently; retry the peer operation.');
  }
}

function stableLifecycleV2Event(event: MeshRecordLifecycleEventV2): string {
  return JSON.stringify({
    id: event.id,
    schemaVersion: event.schemaVersion,
    originDeviceId: event.originDeviceId,
    originEpoch: event.originEpoch,
    originSequence: event.originSequence,
    storageKey: event.storageKey,
    recordId: event.recordId,
    kind: event.kind,
    supersedes: [...event.supersedes].sort(),
  });
}

/**
 * Idempotently union receiver history with an incoming v2 batch. Validation
 * runs over the complete union so cross-batch sequence collisions, causal
 * scope violations, and same-origin sequence inversions cannot slip through.
 */
export function mergeMeshRecordLifecycleEventsV2(
  existing: readonly MeshRecordLifecycleEventV2[],
  incoming: readonly MeshRecordLifecycleEventV2[],
): MeshRecordLifecycleEventV2[] {
  validateMeshRecordLifecycleEventsV2(existing);
  validateMeshRecordLifecycleEventsV2(incoming);
  const merged = new Map<string, MeshRecordLifecycleEventV2>();
  for (const event of [...existing, ...incoming]) {
    const prior = merged.get(event.id);
    if (prior && stableLifecycleV2Event(prior) !== stableLifecycleV2Event(event)) {
      throw new Error('Conflicting schema-v2 lifecycle event ID.');
    }
    if (!prior) merged.set(event.id, event);
  }
  const result = [...merged.values()];
  validateMeshRecordLifecycleEventsV2(result);
  return result.sort((left, right) => left.id.localeCompare(right.id));
}

/**
 * A checkpoint may cover only a contiguous prefix. This rejects gaps rather
 * than mistaking a high sequence number for proof that earlier events arrived.
 */
export function validateMeshLifecycleContiguousFrontier(
  events: readonly MeshRecordLifecycleEventV2[],
  frontier: MeshLifecycleOriginFrontier,
): void {
  if (!isSafeIdentifier(frontier.originDeviceId, 128) ||
      !isSafeIdentifier(frontier.originEpoch, 128) ||
      !Number.isSafeInteger(frontier.coveredThroughSequence) ||
      frontier.coveredThroughSequence < 0 ||
      frontier.coveredThroughSequence > 5000 || events.length > 5000) {
    throw new Error('Invalid lifecycle checkpoint frontier.');
  }
  const sequences = new Set(events
    .filter((event) => event.originDeviceId === frontier.originDeviceId &&
      event.originEpoch === frontier.originEpoch &&
      event.originSequence <= frontier.coveredThroughSequence)
    .map((event) => event.originSequence));
  for (let sequence = 1; sequence <= frontier.coveredThroughSequence; sequence += 1) {
    if (!sequences.has(sequence)) {
      throw new Error('Lifecycle checkpoint frontier contains an unvalidated sequence gap.');
    }
  }
}

/**
 * Allocate a contiguous local batch from a durable counter snapshot.
 * Callers must read the counter and persist nextSequence plus these immutable
 * events in the same IndexedDB transaction as the business mutation.
 */
export function allocateMeshLifecycleV2EventBatch(args: {
  originDeviceId: string;
  originEpoch: string;
  currentSequence: unknown;
  sourceEvents: readonly {
    id: string;
    storageKey: string;
    recordId: string;
    kind: MeshRecordLifecycleKind;
    supersedes: string[];
  }[];
  existingEvents?: readonly MeshRecordLifecycleEventV2[];
}): { events: MeshRecordLifecycleEventV2[]; nextSequence: number } {
  if (!isSafeIdentifier(args.originDeviceId, 128) ||
      !isSafeIdentifier(args.originEpoch, 128) ||
      !Array.isArray(args.sourceEvents) || args.sourceEvents.length > 5000) {
    throw new Error('Invalid lifecycle origin allocation request.');
  }
  const existingEvents = [...(args.existingEvents ?? [])];
  validateMeshRecordLifecycleEventsV2(existingEvents);
  const storedSequence = args.currentSequence === undefined ? 0 : args.currentSequence;
  if (!Number.isSafeInteger(storedSequence) || (storedSequence as number) < 0) {
    throw new Error('Lifecycle origin sequence counter is invalid or exhausted.');
  }
  const highestExistingSequence = existingEvents
    .filter((event) => event.originDeviceId === args.originDeviceId &&
      event.originEpoch === args.originEpoch)
    .reduce((highest, event) => Math.max(highest, event.originSequence), 0);
  if ((storedSequence as number) < highestExistingSequence) {
    throw new Error('Lifecycle origin sequence counter is behind its durable event history.');
  }
  let sequence: number = storedSequence as number;
  const events = args.sourceEvents.map((source) => {
    sequence = nextMeshLifecycleOriginSequence(sequence);
    return {
      id: source.id,
      schemaVersion: 2 as const,
      originDeviceId: args.originDeviceId,
      originEpoch: args.originEpoch,
      originSequence: sequence,
      storageKey: source.storageKey,
      recordId: source.recordId,
      kind: source.kind,
      supersedes: [...source.supersedes],
    };
  });
  validateMeshRecordLifecycleEventsV2([...existingEvents, ...events]);
  return { events, nextSequence: sequence };
}

/** Return the next sequence; caller must persist it transactionally with its event. */
export function nextMeshLifecycleOriginSequence(current: unknown): number {
  const value = current === undefined ? 0 : current;
  if (!Number.isSafeInteger(value) || (value as number) < 0 ||
      (value as number) >= Number.MAX_SAFE_INTEGER) {
    throw new Error('Lifecycle origin sequence counter is invalid or exhausted.');
  }
  return (value as number) + 1;
}


/**
 * Resolve schema-v2 history for one canonical record identity.
 *
 * The resolver validates the complete history and checks every record-scoped
 * causal graph before returning a result. Per-origin sequence numbers detect
 * reuse and same-origin inversions; the existing supersedes graph remains the
 * authority for causality across different origins.
 */
export function resolveMeshRecordLifecycleEventsV2(
  events: readonly MeshRecordLifecycleEventV2[],
  storageKey: string,
  recordId: string,
): MeshRecordLifecycleResolution {
  if (!isSafeIdentifier(storageKey, 200) || !isSafeIdentifier(recordId, 256)) {
    throw new Error('Invalid schema-v2 lifecycle resolution identity.');
  }
  validateMeshRecordLifecycleEventsV2(events);
  const grouped = new Map<string, MeshRecordLifecycleEventV2[]>();
  for (const event of events) {
    const scope = JSON.stringify([event.storageKey, event.recordId]);
    const group = grouped.get(scope) ?? [];
    group.push(event);
    grouped.set(scope, group);
  }

  const targetScope = JSON.stringify([storageKey, recordId]);
  let targetResolution: MeshRecordLifecycleResolution | null = null;
  for (const [scope, group] of grouped) {
    const resolution = resolveMeshRecordLifecycle(group.map(({ id, kind, supersedes }) => ({
      id, kind, supersedes,
    })));
    if (scope === targetScope) targetResolution = resolution;
  }
  return targetResolution ?? resolveMeshRecordLifecycle([]);
}
