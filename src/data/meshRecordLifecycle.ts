/**
 * Causal lifecycle ordering for a single P2P record identity.
 *
 * Operation IDs are immutable and globally unique (origin-device ID + UUID).
 * A restore must explicitly supersede the delete operation(s) it observed.
 * Wall-clock timestamps are deliberately not used for conflict ordering.
 */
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
