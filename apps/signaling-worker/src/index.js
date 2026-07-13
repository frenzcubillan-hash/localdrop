import { PROTOCOL_VERSION } from "@localdrop/protocol";
export { Room } from "./room.js";

const ROOM_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const ROOM_SOCKET_PATH = /^\/api\/v1\/rooms\/([2-9A-HJ-NP-Z]{10})\/ws$/;

function createRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(
    bytes,
    (byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]
  ).join("");
}

function corsHeaders(request, environment) {
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  const allowedOrigin = environment.CLIENT_ORIGIN || requestOrigin;

  if (
    allowedOrigin === "*" ||
    origin === allowedOrigin ||
    origin === requestOrigin
  ) {
    return {
      "access-control-allow-origin": origin || allowedOrigin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      vary: "Origin"
    };
  }

  return {};
}

function json(payload, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(payload), { ...init, headers });
}

export default {
  async fetch(request, environment) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, environment);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json(
        {
          service: "localdrop-signaling",
          status: "ok",
          protocolVersion: PROTOCOL_VERSION
        },
        { headers: cors }
      );
    }

    if (request.method === "POST" && url.pathname === "/api/v1/rooms") {
      const roomId = createRoomId();
      const id = environment.ROOMS.idFromName(roomId);
      const room = environment.ROOMS.get(id);
      const ttl = Number.parseInt(environment.ROOM_TTL_MS || "900000", 10);
      const created = await room.fetch("https://room.internal/create", {
        method: "POST",
        body: JSON.stringify({ roomId, ttl })
      });

      return json(await created.json(), { status: 201, headers: cors });
    }

    const socketMatch = ROOM_SOCKET_PATH.exec(url.pathname);

    if (request.method === "GET" && socketMatch) {
      const origin = request.headers.get("origin");

      if (
        environment.CLIENT_ORIGIN !== "*" &&
        origin !== environment.CLIENT_ORIGIN &&
        origin !== url.origin
      ) {
        return new Response("Origin not allowed", { status: 403 });
      }

      const id = environment.ROOMS.idFromName(socketMatch[1]);
      return environment.ROOMS.get(id).fetch(request);
    }

    if (environment.ASSETS) {
      return environment.ASSETS.fetch(request);
    }

    return json({ error: "Not found" }, { status: 404, headers: cors });
  }
};
