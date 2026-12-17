/** Three-device mesh policy. Connectivity is supplied by a transport adapter;
 * this module does not assume public internet or a particular signaling service. */
export type MeshDevice = { id: string; workspaceId: string };
export type MeshLink = readonly [string, string];

export function planThreeDeviceMesh(devices: readonly MeshDevice[]): MeshLink[] {
  if (devices.length !== 3) throw new Error('Exactly three devices are required');
  if (devices.some(d => !d.id.trim() || !d.workspaceId.trim())) throw new Error('Device and workspace IDs are required');
  if (new Set(devices.map(d => d.id)).size !== 3) throw new Error('Device IDs must be unique');
  if (new Set(devices.map(d => d.workspaceId)).size !== 1) throw new Error('Devices must share a workspace');
  const ids = devices.map(d => d.id).sort();
  return [[ids[0], ids[1]], [ids[0], ids[2]], [ids[1], ids[2]]];
}

/** Select a path using only currently verified links. A path is not proof of
 * delivery: the caller must still await the recipient's authenticated ACK. */
export function findMeshRoute(from: string, to: string, links: readonly MeshLink[]): string[] | null {
  if (!from || !to) return null;
  if (from === to) return [from];
  const queue: string[][] = [[from]];
  const seen = new Set([from]);
  while (queue.length) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    for (const [a, b] of links) {
      const next = a === last ? b : b === last ? a : null;
      if (!next || seen.has(next)) continue;
      const candidate = [...path, next];
      if (next === to) return candidate;
      seen.add(next);
      queue.push(candidate);
    }
  }
  return null;
}
