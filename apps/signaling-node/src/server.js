import http from "node:http";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { WebSocket, WebSocketServer } from "ws";
import {
  ERROR_CODES,
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  createMessage,
  safeParseClientMessage
} from "@localdrop/protocol";
import { RoomRegistry } from "./room-registry.js";

const ROOM_SOCKET_PATH = /^\/api\/v1\/rooms\/([2-9A-HJ-NP-Z]{10})\/ws$/;

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function sendError(socket, code, message, requestId) {
  send(
    socket,
    createMessage(MESSAGE_TYPES.ERROR, {
      ...(requestId ? { requestId } : {}),
      payload: { code, message }
    })
  );
}

function broadcastRoom(room, message, exceptPeerId) {
  for (const [peerId, member] of room.peers) {
    if (peerId !== exceptPeerId) {
      send(member.socket, message);
    }
  }
}

function originAllowed(origin, allowedOrigins) {
  return allowedOrigins.includes("*") || (origin && allowedOrigins.includes(origin));
}

export function createSignalingServer(config) {
  const app = express();
  const registry = new RoomRegistry({ roomTtlMs: config.roomTtlMs });
  const server = http.createServer(app);
  const sockets = new WebSocketServer({ noServer: true });

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || originAllowed(origin, config.allowedOrigins)) {
          callback(null, true);
          return;
        }

        callback(new Error("Origin is not allowed"));
      },
      methods: ["GET", "POST"]
    })
  );
  app.use(express.json({ limit: "16kb" }));

  app.get("/health", (_request, response) => {
    response.json({
      service: "localdrop-signaling",
      status: "ok",
      protocolVersion: PROTOCOL_VERSION
    });
  });

  app.post("/api/v1/rooms", (_request, response) => {
    response.status(201).json(registry.create());
  });

  server.on("upgrade", (request, socket, head) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host}`);
    const pathMatch = ROOM_SOCKET_PATH.exec(requestUrl.pathname);

    if (
      !pathMatch ||
      !originAllowed(request.headers.origin, config.allowedOrigins) ||
      !registry.get(pathMatch[1])
    ) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    sockets.handleUpgrade(request, socket, head, (webSocket) => {
      sockets.emit("connection", webSocket, request, { roomId: pathMatch[1] });
    });
  });

  sockets.on("connection", (socket, _request, { roomId }) => {
    socket.roomId = roomId;

    socket.on("message", (rawMessage) => {
      let decoded;

      try {
        decoded = JSON.parse(rawMessage.toString());
      } catch {
        sendError(socket, ERROR_CODES.INVALID_MESSAGE, "Message must be JSON");
        return;
      }

      const parsed = safeParseClientMessage(decoded);

      if (!parsed.success) {
        sendError(
          socket,
          ERROR_CODES.INVALID_MESSAGE,
          "Message does not match protocol v1",
          decoded?.requestId
        );
        return;
      }

      const message = parsed.data;

      if (message.type === MESSAGE_TYPES.ROOM_JOIN) {
        if (socket.peerId) {
          sendError(
            socket,
            ERROR_CODES.ALREADY_JOINED,
            "Socket has already joined this room",
            message.requestId
          );
          return;
        }

        const result = registry.join(roomId, message.payload.peer, socket);

        if (result.error) {
          sendError(socket, ERROR_CODES[result.error], result.error, message.requestId);
          return;
        }

        socket.peerId = message.payload.peer.id;
        send(
          socket,
          createMessage(MESSAGE_TYPES.ROOM_JOINED, {
            requestId: message.requestId,
            payload: { peers: result.peers }
          })
        );
        broadcastRoom(
          result.room,
          createMessage(MESSAGE_TYPES.ROOM_PEER_JOINED, {
            payload: { peer: message.payload.peer }
          }),
          socket.peerId
        );
        return;
      }

      if (!socket.peerId) {
        sendError(
          socket,
          ERROR_CODES.INVALID_MESSAGE,
          "Join the room before sending other messages",
          message.requestId
        );
        return;
      }

      if (message.type === MESSAGE_TYPES.ROOM_LEAVE) {
        socket.close(1000, "Peer left");
        return;
      }

      if (message.type === MESSAGE_TYPES.CLIENT_PING) {
        send(
          socket,
          createMessage(MESSAGE_TYPES.SERVER_PONG, {
            requestId: message.requestId,
            payload: { timestamp: message.payload.timestamp }
          })
        );
        return;
      }

      const target = registry.findPeer(roomId, message.targetId);

      if (!target) {
        sendError(
          socket,
          ERROR_CODES.PEER_NOT_FOUND,
          "Target peer is not connected",
          message.requestId
        );
        return;
      }

      const { targetId: _targetId, ...forwarded } = message;
      send(target.socket, { ...forwarded, senderId: socket.peerId });
      registry.touch(registry.get(roomId));
    });

    socket.on("close", () => {
      if (!socket.peerId) {
        return;
      }

      const room = registry.get(roomId);
      registry.leave(roomId, socket.peerId);

      if (room) {
        broadcastRoom(
          room,
          createMessage(MESSAGE_TYPES.ROOM_PEER_LEFT, {
            payload: { peerId: socket.peerId }
          }),
          socket.peerId
        );
      }
    });
  });

  const cleanupTimer = setInterval(() => registry.cleanup(), 60_000);
  cleanupTimer.unref();

  return { app, server };
}
