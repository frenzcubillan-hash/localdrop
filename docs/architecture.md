# LocalDrop architecture

## Goals

- Transfer files directly between two browsers on the same network.
- Never proxy or persist file contents in an application server.
- Require no identity, account, or cloud database.
- Keep the browser application deployable on Cloudflare Pages or Vercel.
- Keep signaling portable between local Node.js and Cloudflare Workers.
- Use JavaScript throughout; TypeScript is intentionally excluded.

## System context

```text
Device A (React) -- HTTPS/WSS -- Signaling service -- WSS/HTTPS -- Device B (React)
       |                                                              |
       +========== WebRTC data channel: file bytes only ==============+
```

The signaling service only creates short-lived rooms and forwards WebRTC session descriptions and ICE candidates. Once the peer connection is established, files bypass the service completely.

LocalDrop does not use TURN in its same-network mode. TURN would relay file bytes through a third party and would conflict with the no-cloud-transfer promise. STUN may be added as an opt-in connectivity aid later; it discovers routes but does not carry file data.

## Runtime boundaries

### `apps/web`

Owns user interaction, device identity for the current browser session, pairing, WebRTC connections, transfer state, chunking, backpressure, and integrity verification. It may depend on `@localdrop/protocol`. It must not import either signaling server.

Implemented feature slices:

```text
src/features/pairing/     Room creation and code/link joining
src/features/transfer/    Offers, chunks, progress, cancellation, verification
src/hooks/                Product orchestration and React state
src/services/             Signaling, RTCPeerConnection, and binary transfer engines
```

### `packages/protocol`

Owns the versioned HTTP/WebSocket vocabulary and runtime validation. It contains no browser, Node, or Cloudflare-specific code. Both signaling adapters must accept and emit the same messages.

### `apps/signaling-node`

Owns the local/self-hosted HTTP and WebSocket transport. Rooms live in memory and expire automatically. It is the default development adapter and can also run on a conventional Node host that supports long-lived WebSockets.

### `apps/signaling-worker`

Owns the Cloudflare production transport. A Durable Object serializes membership and signaling for each room. It stores only short-lived room metadata; it never sees the WebRTC data channel.

## Dependency rule

Dependencies point inward toward the protocol:

```text
web -------------> protocol <------------- signaling-node
                         ^
                         |
                  signaling-worker
```

The web app and adapters never import one another. Business rules that must be identical across runtimes belong in `packages/protocol`; environment-specific transport code stays in its app.

## Pairing lifecycle

1. Device A requests a room from `POST /api/v1/rooms`.
2. The service returns a random 10-character room code and expiry time.
3. Device A opens the room WebSocket and sends `room.join`.
4. Device B enters/scans the code, opens the same socket, and sends `room.join`.
5. Each device explicitly confirms the peer shown in the UI.
6. The browsers exchange offer, answer, and ICE messages through signaling.
7. A WebRTC data channel opens and all file metadata/chunks travel peer-to-peer.
8. Closing both sockets leaves an empty room that expires shortly afterward.

## Transfer protocol

The transfer protocol is layered over one ordered WebRTC data channel:

- JSON frames carry file offers, acceptance, cancellation, file boundaries, hashes, and completion acknowledgements.
- Binary frames carry 64 KiB file chunks. A transfer sends one file at a time, so ordered delivery makes a per-chunk header unnecessary.

The sender pauses when `RTCDataChannel.bufferedAmount` exceeds 4 MiB and resumes on `bufferedamountlow`. The receiver writes incrementally where the File System Access API is available and falls back to a Blob download for transfers up to 512 MiB. Each completed file is verified against an incremental SHA-256 digest before it is exposed to the receiver.

Only one transfer may be active per peer pair. This keeps cancellation, memory pressure, and receiver consent predictable for the first release.

## State and privacy

- Room state: volatile memory in Node or temporary Durable Object state in Cloudflare.
- Device ID: random UUID in `sessionStorage`, renewed per browser session.
- Preferences/history: browser storage only, if introduced later.
- File bytes: browser memory or a user-selected local file handle only.
- Analytics: none by default; future telemetry must never include filenames, room codes, SDP, ICE candidates, or transfer contents.

## Scale model

Rooms are limited to two peers. Signaling load is tiny and short-lived; transfer load is borne by the devices. A single Node process is enough for local use. Cloudflare uses one Durable Object instance per room, avoiding cross-instance synchronization.
