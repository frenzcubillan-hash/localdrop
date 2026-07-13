# ADR 0002: Portable signaling adapters

- Status: accepted
- Date: 2026-07-13

## Decision

Maintain one versioned protocol package and two transport adapters: Node.js for local/self-hosted use and Cloudflare Durable Objects for production. The React application depends only on the public protocol.

## Why

Persistent WebSocket behavior differs substantially between conventional Node hosts, Cloudflare Workers, and Vercel Functions. Hiding those differences behind one contract keeps the client stable and makes the deployability boundary honest.

## Consequences

Every protocol change needs contract tests against both adapters. Vercel can host the web application, but production signaling is deployed to Cloudflare or another conventional WebSocket-capable Node host.
