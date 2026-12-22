/**
 * Causal lifecycle ordering for a single P2P record identity.
 *
 * Operation IDs are immutable and globally unique (origin-device ID + UUID).
 * A restore must explicitly supersede the delete operation(s) it observed.
 * Wall-clock timestamps are deliberately not used for conflict ordering.
 */
export const MAX_MESH_RECORD_LIFECYCLE_EVENTS = 5000;

export type MeshRecordLifecycleKind = 'delete' | 'restore';

export interface MeshRecordLifecycleOperation {
  id: string;
  kind: MeshRecordLifecycleKind;
  supersedes: string[];
}

export interface MeshRecordLifecycleResolution {
  state: 'present' | 'deleted' | 'conflict';
  maximalOperationIds: string[];
}

/**
 * Resolve an unordered, possibly replayed set of lifecycle operations.
 *
 * An operation is causally dominated when another operation names it in its
 * transitive supersedes closure. Unknown predecessor IDs are retained: this
 * is essential when a restore arrives before the stale delete it supersedes.
 * Concurrent delete/restore maxima resolve conservatively to deleted.
 */
export function resolveMeshRecordLifecycle(
  operations: readonly MeshRecordLifecycleOperation[],
): MeshRecordLifecycleResolution {
  const byId = new Map<string, MeshRecordLifecycleOperation>();
  for (const operation of operations) {
    if (!operation || typeof operation.id !== 'string' || !operation.id.trim() ||
        (operation.kind !== 'delete' && operation.kind !== 'restore') ||
        !Array.isArray(operation.supersedes) ||
        operation.supersedes.some((id) => typeof id !== 'string' || !id.trim()) ||
        new Set(operation.supersedes).size !== operation.supersedes.length ||
        operation.supersedes.includes(operation.id) || byId.has(operation.id)) {
      throw new Error('Invalid or duplicate record lifecycle operation.');
    }
    byId.set(operation.id, operation);
  }

  // A causal graph must be acyclic. Unknown predecessor IDs are allowed
  // for out-of-order delivery, but cycles among operations already present
  // make the history internally contradictory and must not be resolved.
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) throw new Error('Cyclic record lifecycle history.');
    if (visited.has(id)) return;
    visiting.add(id);
    const operation = byId.get(id);
    if (operation) {
      for (const predecessorId of operation.supersedes) {
        if (byId.has(predecessorId)) visit(predecessorId);
      }
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of byId.keys()) visit(id);

  const dominated = new Set<string>();
  for (const operation of operations) {
    const visited = new Set<string>();
    const pending = [...operation.supersedes];
    while (pending.length) {
      const predecessorId = pending.pop()!;
      if (visited.has(predecessorId)) continue;
      visited.add(predecessorId);
      dominated.add(predecessorId);
      const predecessor = byId.get(predecessorId);
      if (predecessor) pending.push(...predecessor.supersedes);
    }
  }

  const maximal = operations.filter((operation) => !dominated.has(operation.id));
  const maximalOperationIds = maximal.map((operation) => operation.id).sort();
  if (maximal.some((operation) => operation.kind === 'delete')) {
    return { state: 'deleted', maximalOperationIds };
  }
  if (maximal.some((operation) => operation.kind === 'restore')) {
    return { state: 'present', maximalOperationIds };
  }
  return { state: 'conflict', maximalOperationIds };
}


/** Versioned wire/persistence envelope for one record lifecycle operation. */
export interface MeshRecordLifecycleEvent extends MeshRecordLifecycleOperation {
  schemaVersion: 1;
  originDeviceId: string;
  storageKey: string;
  recordId: string;
}

function stableLifecycleEvent(event: MeshRecordLifecycleEvent): string {
  return JSON.stringify({
    id: event.id,
    kind: event.kind,
    supersedes: [...event.supersedes].sort(),
    schemaVersion: event.schemaVersion,
    originDeviceId: event.originDeviceId,
    storageKey: event.storageKey,
    recordId: event.recordId,
  });
}

/** Validate untrusted lifecycle envelopes before merging or persisting them. */
export function validateMeshRecordLifecycleEvents(
  input: unknown,
): asserts input is MeshRecordLifecycleEvent[] {
  if (!Array.isArray(input) || input.length > MAX_MESH_RECORD_LIFECYCLE_EVENTS) {
    throw new Error('Invalid record lifecycle event collection.');
  }
  const byId = new Map<string, MeshRecordLifecycleEvent>();
  for (const candidate of input) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error('Invalid record lifecycle event.');
    }
    const event = candidate as Record<string, unknown>;
    if (event.schemaVersion !== 1 ||
        typeof event.id !== 'string' || !event.id.trim() || event.id.length > 256 ||
        typeof event.originDeviceId !== 'string' || !event.originDeviceId.trim() || event.originDeviceId.length > 128 ||
        typeof event.storageKey !== 'string' || !event.storageKey.trim() || event.storageKey.length > 200 ||
        typeof event.recordId !== 'string' || !event.recordId.trim() || event.recordId.length > 256 ||
        (event.kind !== 'delete' && event.kind !== 'restore') ||
        !Array.isArray(event.supersedes) || event.supersedes.length > MAX_MESH_RECORD_LIFECYCLE_EVENTS ||
        event.supersedes.some((id) => typeof id !== 'string' || !id.trim() || id.length > 256) ||
        new Set(event.supersedes).size !== event.supersedes.length ||
        event.supersedes.includes(event.id)) {
      throw new Error('Invalid record lifecycle event.');
    }
    if (byId.has(event.id)) throw new Error('Duplicate record lifecycle event ID.');
    byId.set(event.id, event as unknown as MeshRecordLifecycleEvent);
  }

  // A known causal predecessor must refer to the same canonical record.
  // Unknown IDs remain valid for out-of-order transport delivery.
  for (const event of byId.values()) {
    for (const predecessorId of event.supersedes) {
      const predecessor = byId.get(predecessorId);
      if (predecessor && (
        predecessor.storageKey !== event.storageKey ||
        predecessor.recordId !== event.recordId
      )) {
        throw new Error('Lifecycle event cannot supersede a different record.');
      }
    }
  }

  // Validate causal graph integrity at the envelope boundary as well as in
  // the lower-level resolver. This prevents cyclic histories from being
  // persisted or forwarded merely because callers only merge events.
  const scoped = new Map<string, MeshRecordLifecycleEvent[]>();
  for (const event of byId.values()) {
    const scope = JSON.stringify([event.storageKey, event.recordId]);
    const group = scoped.get(scope) ?? [];
    group.push(event);
    scoped.set(scope, group);
  }
  for (const group of scoped.values()) {
    resolveMeshRecordLifecycle(group.map(({ id, kind, supersedes }) => ({
      id, kind, supersedes,
    })));
  }
}

/** Idempotently union immutable events; reusing an ID with different content is corruption. */
export function mergeMeshRecordLifecycleEvents(
  existing: readonly MeshRecordLifecycleEvent[],
  incoming: readonly MeshRecordLifecycleEvent[],
): MeshRecordLifecycleEvent[] {
  validateMeshRecordLifecycleEvents(existing);
  validateMeshRecordLifecycleEvents(incoming);
  const merged = new Map<string, MeshRecordLifecycleEvent>();
  for (const event of [...existing, ...incoming]) {
    const prior = merged.get(event.id);
    if (prior && stableLifecycleEvent(prior) !== stableLifecycleEvent(event)) {
      throw new Error('Conflicting contents for a record lifecycle event ID.');
    }
    merged.set(event.id, event);
  }
  const result = [...merged.values()];
  validateMeshRecordLifecycleEvents(result);
  return result.sort((left, right) => left.id.localeCompare(right.id));
}

/**
 * Derive one immutable lifecycle operation per identity transition in a
 * collection commit. A newly present record becomes a restore only when local
 * causal history proves it was deleted; legacy tombstones without event IDs
 * are deliberately not guessed or converted.
 */
export function createMeshRecordLifecycleEventsForCollection(args: {
  storageKey: string;
  originDeviceId: string;
  identityField: string;
  previousRecords: unknown;
  nextRecords: unknown;
  existingEvents: readonly MeshRecordLifecycleEvent[];
  createEventId: () => string;
}): MeshRecordLifecycleEvent[] {
  const { storageKey, originDeviceId, identityField, previousRecords, nextRecords,
    existingEvents, createEventId } = args;
  if (!storageKey.trim() || !originDeviceId.trim() || !identityField.trim() ||
      !Array.isArray(previousRecords) || !Array.isArray(nextRecords) ||
      typeof createEventId !== 'function') {
    throw new Error('Invalid collection lifecycle transition input.');
  }
  validateMeshRecordLifecycleEvents(existingEvents);
  const index = (rows: unknown[]): Map<string, unknown> => {
    const result = new Map<string, unknown>();
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error('Invalid record in lifecycle collection transition.');
      }
      const id = (row as Record<string, unknown>)[identityField];
      if (typeof id !== 'string' || !id.trim() || result.has(id)) {
        throw new Error('Invalid or duplicate record identity in lifecycle collection transition.');
      }
      result.set(id, row);
    }
    return result;
  };
  const previous = index(previousRecords);
  const next = index(nextRecords);
  const output: MeshRecordLifecycleEvent[] = [];
  const changedIds = [...new Set([...previous.keys(), ...next.keys()])].sort();
  const usedIds = new Set(existingEvents.map((event) => event.id));
  for (const recordId of changedIds) {
    const wasPresent = previous.has(recordId);
    const isPresent = next.has(recordId);
    if (wasPresent === isPresent) continue;
    const history = existingEvents.filter((event) =>
      event.storageKey === storageKey && event.recordId === recordId);
    const resolution = resolveMeshRecordLifecycleEvents(history, storageKey, recordId);
    const kind = !isPresent ? 'delete' :
      (history.length > 0 && resolution.state !== 'present' ? 'restore' : null);
    if (!kind) continue;
    const id = createEventId();
    if (typeof id !== 'string' || !id.trim() || usedIds.has(id)) {
      throw new Error('Lifecycle event ID must be unique and non-empty.');
    }
    usedIds.add(id);
    output.push({
      id, originDeviceId, storageKey, recordId, kind,
      supersedes: resolution.maximalOperationIds,
      schemaVersion: 1,
    });
  }
  validateMeshRecordLifecycleEvents(output);
  return output;
}

/** Return the transitive causal ancestors named by one known event. */
export function getMeshRecordLifecycleCausalAncestors(
  events: readonly MeshRecordLifecycleEvent[],
  eventId: string,
): string[] {
  validateMeshRecordLifecycleEvents(events);
  const byId = new Map(events.map((event) => [event.id, event]));
  const root = byId.get(eventId);
  if (!root) throw new Error('Unknown record lifecycle event ID.');
  const ancestors = new Set<string>();
  const pending = [...root.supersedes];
  while (pending.length) {
    const id = pending.pop()!;
    if (ancestors.has(id)) continue;
    ancestors.add(id);
    const predecessor = byId.get(id);
    if (predecessor) pending.push(...predecessor.supersedes);
  }
  return [...ancestors].sort();
}
/**
 * Return only exact tombstone keys proven to be superseded by a restore.
 * Legacy tombstones without lifecycleEventId and unrelated/prefix-sharing keys
 * are intentionally retained for fail-closed compatibility.
 */
export function getRestoredMeshLifecycleTombstoneKeys(
  events: readonly MeshRecordLifecycleEvent[],
  tombstones: ReadonlyArray<{ key: string; value: unknown }>,
  storageKey: string,
  recordId: string,
): string[] {
  validateMeshRecordLifecycleEvents(events);
  const scoped = events.filter((event) => event.storageKey === storageKey && event.recordId === recordId);
  const restorations = scoped.filter((event) => event.kind === 'restore' &&
    resolveMeshRecordLifecycleEvents(scoped, storageKey, recordId).state === 'present');
  if (!restorations.length) return [];
  const byId = new Map(scoped.map((event) => [event.id, event]));
  const exactKey = `peerTombstone:${storageKey}:${recordId}`;
  return tombstones.filter(({ key, value }) => {
    if (key !== exactKey || !value || typeof value !== 'object' || Array.isArray(value)) return false;
    const metadata = value as Record<string, unknown>;
    const lifecycleEventId = metadata.lifecycleEventId;
    if (metadata.storageKey !== storageKey || typeof lifecycleEventId !== 'string') return false;
    return restorations.some((restore) =>
      getMeshRecordLifecycleCausalAncestors(scoped, restore.id).includes(lifecycleEventId) &&
      byId.get(lifecycleEventId)?.kind === 'delete');
  }).map(({ key }) => key);
}

/** Resolve only the event history belonging to the requested canonical identity. */
export function resolveMeshRecordLifecycleEvents(
  events: readonly MeshRecordLifecycleEvent[],
  storageKey: string,
  recordId: string,
): MeshRecordLifecycleResolution {
  validateMeshRecordLifecycleEvents(events);
  const scoped = events.filter((event) =>
    event.storageKey === storageKey && event.recordId === recordId);
  return resolveMeshRecordLifecycle(scoped.map(({ id, kind, supersedes }) => ({
    id, kind, supersedes,
  })));
}


/**
 * Fail closed when lifecycle or tombstone metadata changed after an inbound
 * packet was prepared. Call from inside the same IndexedDB transaction that
 * persists the packet, so a second tab cannot silently invalidate its baseline.
 */
export function assertMeshLifecycleMetadataBaseline(
  existing: ReadonlyArray<{ key: string; value: unknown }>,
  lifecycleBaseline: ReadonlyArray<{ key: string; value: unknown }>,
  tombstoneBaseline: ReadonlyArray<{ key: string; value: unknown }>,
): void {
  const assertNamespaceUnchanged = (
    prefix: string,
    expected: ReadonlyArray<{ key: string; value: unknown }>,
  ): void => {
    const actualRows = existing.filter((entry) => entry.key.startsWith(prefix))
      .slice().sort((left, right) => left.key.localeCompare(right.key));
    const expectedRows = expected.slice()
      .sort((left, right) => left.key.localeCompare(right.key));
    if (actualRows.length !== expectedRows.length || actualRows.some((entry, index) =>
      entry.key !== expectedRows[index]?.key ||
      JSON.stringify(entry.value) !== JSON.stringify(expectedRows[index]?.value))) {
      throw new Error(`فرادادهٔ ${prefix} هم‌زمان تغییر کرده است؛ بسته برای جلوگیری از اعمال تاریخچهٔ قدیمی رد شد.`);
    }
  };
  assertNamespaceUnchanged('meshLifecycle:', lifecycleBaseline);
  assertNamespaceUnchanged('peerTombstone:', tombstoneBaseline);
}
