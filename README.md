# 📦 LocalDrop

**Fast, private file sharing between nearby devices.**

LocalDrop lets you send files directly from one device to another on the same network—no accounts, no cloud storage, and no complicated setup. Create a room, share the short code, choose a file, and send it. 🚀

## ✨ What makes it exciting?

- ⚡ **Direct transfers** — files travel from browser to browser using WebRTC.
- 🔒 **Private by design** — file contents are not uploaded to a cloud server.
- 🙌 **No accounts** — open the app and start sharing.
- 📱 **Works across devices** — use it on laptops, phones, and tablets with a modern browser.
- ✅ **Safe receiving** — the receiver approves each file, with progress, cancellation, and SHA-256 verification.

## 🪄 How it works

1. One person creates a room.
2. The other person joins using the room code.
3. They select a file and LocalDrop sends it through an encrypted peer-to-peer connection.

Cloudflare or the local Node.js server only helps the two devices connect. It does not receive or store the file itself.

## 🛠️ Built with

- **JavaScript** — one language across the project
- **React + Vite** — fast, responsive web interface
- **Node.js + Express** — local and self-hosted signaling server
- **WebSocket** — real-time room coordination
- **WebRTC** — encrypted device-to-device file transfers
- **Cloudflare Workers + Durable Objects** — production signaling and hosting
- **Vitest + ESLint** — testing and code quality

## 💻 Run it locally

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in two browsers. Create a room in one and join it from the other.

> When testing between physical devices, use HTTPS. Some browser file and security features are restricted on plain local-network HTTP addresses.

## 🚀 Deploy to Cloudflare

```bash
npm run build
npm run deploy --workspace @localdrop/signaling-worker
```

The React app, signaling Worker, and room coordinator are deployed together. For a split Vercel setup, see [the deployment guide](docs/deployment.md).

## 🗂️ Project structure

```text
apps/web/                 React web application and transfer engine
apps/signaling-node/      Node.js signaling server for local use
apps/signaling-worker/    Cloudflare production server
packages/protocol/        Shared and validated message formats
docs/                     Architecture, API, security, and deployment guides
```

## 🔐 Privacy at a glance

LocalDrop has no user accounts, file database, or cloud file upload. Rooms support two devices and expire after inactivity. In same-network mode, transfers are never silently relayed through a cloud server.

## 🧪 Check the project

```bash
npm run check
npm test
npm run build
```

Want to understand or extend it? Start with the [architecture](docs/architecture.md), [API contract](docs/api.md), and [security model](docs/security.md).
