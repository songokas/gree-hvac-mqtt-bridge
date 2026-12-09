# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [1.3.2] - 2026-12-09

### Security

- Updated `mqtt` to 5.17, which pulls in a patched `ws` and clears all
  vulnerabilities in the runtime dependencies.

### Changed

- Updated the `standard` linter to 17.

## [1.3.1] - 2026-12-09

### Security

- The MQTT password is passed to the bridge through the `MQTT_PASSWORD`
  environment variable instead of the `--mqtt-password` argument, so it is no
  longer visible in the process list. The argument is still accepted.

## [1.3.0] - 2026-12-09

### Added

- Unanswered device commands are resent per command with a short backoff
  (500 ms, 1 s, 2 s), and a warning is logged when a command is given up.
- Automated tests (`node:test`) for the device connection, command retries
  and status mapping, run as part of `npm test`.

### Changed

- `run.sh` no longer depends on `pm2`/`npm install`: it starts each instance
  with plain `node` in the background, and accepts the options file path as an
  optional first argument (defaults to `data/options.json`).
- Dependencies updated to resolve audit findings: `mqtt` 4 to 5, `minimist` 1,
  and `pm2` removed.
- The systemd unit (`gree-bridge.service`) runs as the unprivileged
  `gree-bridge` user instead of `root`.
- `run.sh` exits as soon as any bridge instance dies, so the supervisor
  restarts all instances instead of leaving a dead one running.
- Each device now owns its UDP socket instead of sharing a module-level one.
- A failed MQTT publish is retried with the next status update.

### Fixed

- Devices that do not report a CID in the handshake message are now registered
  using the MAC address from the handshake package, with the MAC used as the
  name when the device does not report one.
- Command responses that carry their values in `p` instead of `val` are now
  handled, instead of failing while updating device properties.
- Reconnecting to the MQTT broker created a second device connection, which
  failed to decrypt device replies (`bad decrypt`) and crashed the bridge.
- Malformed or undecryptable UDP packets no longer crash the process.
- Repeated bind confirmations no longer stack status polling timers.
- Unknown or missing device values no longer abort the whole status update;
  unknown values are published raw and missing ones are skipped.
