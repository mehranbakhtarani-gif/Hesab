/**
 * Makes the send attempt durable before a remote peer can return an acknowledgement.
 * If transport.send rejects, the caller records the operation as retrying.
 */
export async function persistPeerHandoffBeforeSend(
  persistHandoff: () => Promise<void> | void,
  send: () => Promise<void> | void,
): Promise<void> {
  await persistHandoff();
  await send();
}
