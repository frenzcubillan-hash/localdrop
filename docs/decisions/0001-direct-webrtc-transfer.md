# ADR 0001: Direct WebRTC file transfer

- Status: accepted
- Date: 2026-07-13

## Decision

LocalDrop transfers file data over browser WebRTC data channels. The application server is signaling-only and must not expose a file upload route. Same-network mode will not configure TURN.

## Why

This directly supports the product promise: low latency, no accounts, no cloud storage, and no server bandwidth proportional to file size.

## Consequences

Both devices must keep the page open during a transfer. Connectivity depends on browser WebRTC support and local network policy. Networks with client isolation may block direct connections; the product must explain this instead of silently relaying data through the cloud.
