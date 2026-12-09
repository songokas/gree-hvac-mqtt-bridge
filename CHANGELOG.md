# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Unanswered device commands are resent per command with a short backoff
  (500 ms, 1 s, 2 s), and a warning is logged when a command is given up.
- Automated tests (`node:test`) for the device connection, command retries
  and status mapping, run as part of `npm test`.

### Changed

- `run.sh` exits as soon as any bridge instance dies, so the supervisor
  restarts all instances instead of leaving a dead one running.
- Each device now owns its UDP socket instead of sharing a module-level one.
- A failed MQTT publish is retried with the next status update.

### Fixed

- Reconnecting to the MQTT broker created a second device connection, which
  failed to decrypt device replies (`bad decrypt`) and crashed the bridge.
- Malformed or undecryptable UDP packets no longer crash the process.
- Repeated bind confirmations no longer stack status polling timers.
- Unknown or missing device values no longer abort the whole status update;
  unknown values are published raw and missing ones are skipped.
