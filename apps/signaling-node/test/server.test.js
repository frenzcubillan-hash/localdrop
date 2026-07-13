import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { WebSocket } from "ws";
import {
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  safeParseServerMessage
} from "@localdrop/protocol";
import { createSignalingServer } from "../src/server.js";

const origin = "http://localhost:5173";

function nextJson(socket) {
  return new Promise((resolve, reject) => {
    socket.once("message", (value) => resolve(JSON.parse(value.toString())));
    socket.once("error", reject);
  });
}

async function openSocket(url) {
  const socket = new WebSocket(url, { origin });
  await once(socket, "open");
  return socket;
}

function joinMessage(peer) {
  return {
    v: PROTOCOL_VERSION,
    type: MESSAGE_TYPES.ROOM_JOIN,
    requestId: randomUUID(),
    payload: { peer }
  };
}

test("creates a room, joins two peers, and relays an offer", { timeout: 5_000 }, async () => {
  const { server } = createSignalingServer({
    allowedOrigins: [origin],
    roomTtlMs: 60_000
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const { port } = server.address();
  const httpOrigin = `http://127.0.0.1:${port}`;
  const webSocketOrigin = `ws://127.0.0.1:${port}`;
  let first;
  let second;

  try {
    const healthResponse = await fetch(`${httpOrigin}/health`, {
      headers: { origin }
    });
    assert.equal(healthResponse.status, 200);
    assert.equal((await healthResponse.json()).protocolVersion, PROTOCOL_VERSION);

    const roomResponse = await fetch(`${httpOrigin}/api/v1/rooms`, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json"
      },
      body: "{}"
    });
    assert.equal(roomResponse.status, 201);
    const room = await roomResponse.json();

    first = await openSocket(
      `${webSocketOrigin}/api/v1/rooms/${room.roomId}/ws`
    );
    second = await openSocket(
      `${webSocketOrigin}/api/v1/rooms/${room.roomId}/ws`
    );

    const firstPeer = { id: randomUUID(), name: "First device" };
    const secondPeer = { id: randomUUID(), name: "Second device" };

    const firstJoined = nextJson(first);
    first.send(JSON.stringify(joinMessage(firstPeer)));
    assert.equal((await firstJoined).type, MESSAGE_TYPES.ROOM_JOINED);

    const peerAnnouncement = nextJson(first);
    const secondJoined = nextJson(second);
    second.send(JSON.stringify(joinMessage(secondPeer)));

    assert.equal((await secondJoined).type, MESSAGE_TYPES.ROOM_JOINED);
    assert.equal((await peerAnnouncement).type, MESSAGE_TYPES.ROOM_PEER_JOINED);

    const relayedOffer = nextJson(second);
    first.send(
      JSON.stringify({
        v: PROTOCOL_VERSION,
        type: MESSAGE_TYPES.SIGNAL_OFFER,
        requestId: randomUUID(),
        targetId: secondPeer.id,
        payload: {
          description: { type: "offer", sdp: "v=0" }
        }
      })
    );

    const offer = await relayedOffer;
    assert.equal(safeParseServerMessage(offer).success, true);
    assert.equal(offer.senderId, firstPeer.id);
    assert.equal(offer.targetId, undefined);
  } finally {
    for (const socket of [first, second]) {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.close();
      }
    }

    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
