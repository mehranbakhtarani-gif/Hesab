# Linux service host for Hesab Mesh

This systemd unit supervises the Node mesh service and its autonomous relay worker on an always-on Linux host. It is not an Android/iOS application and does not make a suspended phone browser an always-on relay.

## Install

1. Install Node.js 20 or newer and deploy the Hesab repository to `/opt/hesab`.
2. Create a dedicated service account and protected configuration directory:

```sh
sudo useradd --system --home /var/lib/hesab-mesh --shell /usr/sbin/nologin hesab-mesh
sudo install -d -o root -g root -m 0700 /etc/hesab-mesh
sudo install -d -o hesab-mesh -g hesab-mesh -m 0700 /var/lib/hesab-mesh
```

3. Create `/etc/hesab-mesh/node.env` with the TLS paths, local token, origin, device ID, peer registry and any relay configuration. Keep it root-owned and mode 0600. The TLS private key must be readable by the service account (use a dedicated group or a protected copy; never make it world-readable).
4. Set `MESH_DIR=/var/lib/hesab-mesh/spool` and `MESH_PEER_REGISTRY_FILE=/var/lib/hesab-mesh/peer-registry.json`; the unit sets these values explicitly. Configure `MESH_RELAY_FORWARD_TARGETS` on an intermediary and the matching `MESH_RELAY_OPERATOR_TOKENS` on its destination. Keep each relay-operator secret distinct from local/peer/admin tokens.
5. Review and, if necessary, adjust `/opt/hesab` and `/usr/bin/node` in the unit for the actual installation paths. Then install and start:

```sh
sudo install -m 0644 mesh-node/deploy/systemd/hesab-mesh.service /etc/systemd/system/hesab-mesh.service
sudo systemctl daemon-reload
sudo systemctl enable --now hesab-mesh.service
sudo systemctl status hesab-mesh.service
sudo journalctl -u hesab-mesh.service -f
```

The service restarts after process failure and starts after network-online during boot. The relay retry queue and pairing-monitor state live under the protected `MESH_DIR` and survive service restarts. Confirm the host has outbound HTTPS access to each configured peer and a stable, trusted TLS endpoint.

## Security and operations

- Run as the dedicated unprivileged `hesab-mesh` user; do not run the Node service as root.
- Keep `node.env`, TLS private keys, peer registry, spool, retry state and backups out of Git and public web roots.
- Back up `/var/lib/hesab-mesh` using the documented offline backup procedure; stop the service before snapshot/restore.
- Use firewall rules to expose only the required HTTPS listener to trusted peers.
- A running Linux host can relay while the PWA is closed. This unit does not implement a mobile native foreground service, Android boot receiver, iOS background execution, or carrier reachability.
- Physical two-/three-device, TLS trust, carrier and power-loss drills remain mandatory before production release.
