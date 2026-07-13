# LocalDrop

LocalDrop is a JavaScript-only monorepo for fast device-to-device file sharing. Devices discover each other through a small signaling service, then transfer file bytes directly over an encrypted WebRTC data channel. There are no accounts, no database, and no cloud file upload.

The working MVP includes room creation and joining, same-network WebRTC negotiation, drag-and-drop file selection, receiver approval, backpressure-aware chunking, streaming SHA-256 verification, progress and cancellation, and direct-to-folder receiving where the browser supports it.

## Product guarantees

- Signaling carries room membership and WebRTC negotiation only.
- Filenames and file bytes travel through the direct peer connection.
- Same-network mode has no TURN relay, so LocalDrop never silently proxies a transfer through the cloud.
- Rooms are limited to two peers and expire after inactivity.

## Repository map

```text
apps/
  web/                 React + Vite product, WebRTC, and transfer engine
  signaling-node/      Node/Express/WebSocket adapter for local or self-hosted use
  signaling-worker/    Cloudflare Worker + Durable Object production adapter
packages/
  protocol/            Runtime-validated messages shared by every adapter
docs/
  decisions/           Architecture decision records (ADRs)
  architecture.md      Boundaries and data flow
  api.md               HTTP and WebSocket contract
  deployment.md        Vercel and Cloudflare deployment shapes
```

## Local development

Requirements: Node.js 22 or newer.

```bash
npm install
npm run dev
```

The web application runs at `http://localhost:5173`; the local signaling service runs at `http://localhost:8787`. Open the web app in two browsers, create a room on one, then enter the code on the other.

For testing across physical devices, use HTTPS. Browser security rules limit some file and cryptography APIs on plain LAN HTTP origins.

## Useful commands

```bash
npm run check
npm test
npm run build
```

Read [the architecture](docs/architecture.md), [API contract](docs/api.md), and [security model](docs/security.md) before adding features. New code should follow the dependency rules documented there.

## Deployment

Cloudflare can host the complete product as one Worker: the React build is served as static assets and a Durable Object owns each signaling room. Run `npm run build`, then deploy the `@localdrop/signaling-worker` workspace.

Vercel can host the React application using the root `vercel.json`. Set `VITE_SIGNAL_HTTP_URL` and `VITE_SIGNAL_WS_URL` to a deployed Cloudflare Worker or another WebSocket-capable Node host. Vercel Functions are not used for persistent signaling.
