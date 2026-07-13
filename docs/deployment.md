# Deployment shapes

LocalDrop has two deployable surfaces: a static React application and a signaling service. They may use different providers.

## Recommended production: Cloudflare all-in-one

- Run `npm run build` from the repository root.
- Deploy `apps/signaling-worker` with Wrangler.
- The Worker serves `apps/web/dist` through its assets binding and handles `/api/*` plus `/health` itself.
- A Durable Object owns the short-lived state and sockets for each room.
- Because the web app and signaling share an origin, the default browser configuration works without production URL variables.

This is the simplest production topology because Cloudflare Durable Objects support long-lived WebSockets and room-local coordination while the assets binding serves the React application.

## Vercel web + Cloudflare signaling

- Import the repository into Vercel; the root `vercel.json` builds the Vite application.
- Deploy `apps/signaling-worker` to Cloudflare.
- Set the two `VITE_SIGNAL_*` values in Vercel to the Worker URL.
- Set the Worker's `CLIENT_ORIGIN` to the Vercel production origin.

Vercel is a good static web host here, but its functions are not the signaling host: Vercel Functions do not provide the persistent WebSocket process this protocol expects.

## Local network / self-hosted Node

- Run `npm run dev` for development.
- For another device on the LAN, bind the web and signaling services to the host's LAN interface and use that machine's LAN address.
- Production self-hosting requires HTTPS/WSS; browsers require a secure context for the intended WebRTC and file APIs.

The Node adapter keeps rooms in one process. If it is ever scaled horizontally, add sticky routing or a shared room coordinator. Do not add a general database merely to scale signaling; the Cloudflare adapter already provides the preferred distributed model.

## Deployment promise

Deployment of the web and signaling layers does not upload files. The only service-visible payloads are room membership and the WebRTC negotiation messages required to establish the direct connection.
