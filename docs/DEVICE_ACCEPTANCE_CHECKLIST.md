# Hesab PWA — device acceptance checklist

Run this checklist on a test workspace with sample records only. Do not use live accounting data for the first pass.

## Devices
- Manager 1: Android phone.
- Manager 2: second Android phone.
- Supervisor: optional third phone, tablet, or computer. A laptop is not required.
- Install/open the same preview build on each device. Each device keeps its own local backup-folder choice.

## 1. Pairing and first sync
- Pair Manager 1 and Manager 2 using the in-app QR/JSON offer and answer.
- Confirm both devices show the peer as connected.
- Create one clearly named sample party and one sample invoice on Manager 1.
- Confirm the records arrive on Manager 2 after the PWA is open.
- If using Supervisor, pair it as the backup-only device and confirm it receives the initial snapshot but cannot edit business records.

## 2. Offline and reconnect
- Put Manager 2 offline and keep the PWA open.
- Create a separate sample note or invoice on Manager 1.
- Reconnect Manager 2, open the PWA if it was suspended, and wait for the pending queue to drain.
- Confirm the new record arrives exactly once.
- Close and reopen both PWAs; confirm the records remain present.

## 3. Conflict and deletion safety
- On both managers, edit the same sample invoice differently while disconnected.
- Reconnect and confirm the app asks for conflict review rather than silently choosing the last write.
- Resolve the conflict explicitly and confirm both devices converge on the selected result.
- Delete a separate sample record on Manager 1 while Manager 2 is offline.
- Reconnect Manager 2 and confirm its stale copy does not resurrect the deleted record.

## 4. Local and encrypted backup
- Choose a different local backup folder on each device, where supported.
- Create a local snapshot and export an encrypted backup using a test passphrase.
- Confirm the export uses AES-GCM and can be decrypted with the correct passphrase.
- For Supabase backup, sign in with the workspace backup credentials, upload the encrypted envelope, then download and restore it on a test device.
- Verify that a wrong passphrase is rejected and the current data remains unchanged.
- Note: records with a P2P deletion tombstone remain deleted during restore to prevent stale peer data from reviving them.

## 5. Network coverage
- First test both manager phones on the same Wi-Fi network.
- Then test across the actual mobile networks intended for daily use.
- Keep the PWA in the foreground during sync tests. A suspended or closed browser cannot keep a WebRTC connection alive.
- If pairing succeeds but peers cannot connect across separate networks, record the carrier/network type and the connection status. This direct-P2P build has no TURN relay; some NAT combinations may need a reachable STUN service or cannot connect.

## Results to report
For each item, report **Pass**, **Fail**, or **Not tested**, plus the device/browser and a short note. Do not enter real accounting data until the three-device, offline, conflict, and restore checks pass.
