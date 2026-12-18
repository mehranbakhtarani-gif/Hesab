export interface FiscalDocumentIdentity {
  id: string;
  date?: string;
}

/**
 * Detects additions, edits, deletions, or date moves that touch a locked fiscal
 * year. A document moved out of a locked year is still a locked-period mutation.
 */
export function hasClosedPeriodMutation(
  previous: FiscalDocumentIdentity[],
  next: FiscalDocumentIdentity[],
  isFiscalYearLocked: (date: string) => boolean,
): boolean {
  const previousById = new Map(previous.map((row) => [row.id, JSON.stringify(row)]));
  const nextById = new Map(next.map((row) => [row.id, JSON.stringify(row)]));
  const changed = next.filter((row) => previousById.get(row.id) !== JSON.stringify(row));
  const removed = previous.filter((row) => !nextById.has(row.id));
  const priorChanged = changed
    .map((row) => previous.find((item) => item.id === row.id))
    .filter((row): row is FiscalDocumentIdentity => Boolean(row));

  return [...changed, ...priorChanged, ...removed]
    .some((row) => isFiscalYearLocked(row.date ?? ''));
}
