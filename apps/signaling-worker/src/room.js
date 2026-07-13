import {
  ERROR_CODES,
  MESSAGE_TYPES,
  createMessage,
  safeParseClientMessage
} from "@localdrop/protocol";

function send(socket, message) {
  socket.send(JSON.stringify(message));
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

export class Room {
  constructor(context) {
    this.context = context;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "POST" && url.hostname === "room.internal") {
      const { roomId, ttl } = await request.json();
      const room = {
        roomId,
        ttl,
        expiresAt: Date.now() + ttl
      };
      await this.context.storage.put("room", room);
      await this.context.storage.setAlarm(room.expiresAt);

      return Response.json({
        roomId,
        expiresAt: new Date(room.expiresAt).toISOString()
      });
    }

    const room = await this.context.storage.get("room");

    if (!room || room.expiresAt <= Date.now()) {
      return new Response("Room not found", { status: 404 });
    }

    if (request.headers.get("upgrade") !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.context.acceptWebSocket(server);
    server.serializeAttachment({ roomId: room.roomId, peer: null });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, rawMessage) {
    let decoded;

    try {
      decoded = JSON.parse(rawMessage);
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
    const attachment = socket.deserializeAttachment();

    if (message.type === MESSAGE_TYPES.ROOM_JOIN) {
      if (attachment.peer) {
        sendError(
          socket,
          ERROR_CODES.ALREADY_JOINED,
          "Socket has already joined this room",
          message.requestId
        );
        return;
      }

      const members = this.#members();

      if (members.some(({ peer }) => peer.id === message.payload.peer.id)) {
        sendError(
          socket,
          ERROR_CODES.ALREADY_JOINED,
          "Peer has already joined this room",
          message.requestId
        );
        return;
      }

      if (members.length >= 2) {
        sendError(
          socket,
          ERROR_CODES.ROOM_FULL,
          "Room already has two peers",
          message.requestId
        );
        return;
      }

      socket.serializeAttachment({
        ...attachment,
        peer: message.payload.peer
      });
      send(
        socket,
        createMessage(MESSAGE_TYPES.ROOM_JOINED, {
          requestId: message.requestId,
          payload: { peers: members.map(({ peer }) => peer) }
        })
      );
      this.#broadcast(
        createMessage(MESSAGE_TYPES.ROOM_PEER_JOINED, {
          payload: { peer: message.payload.peer }
        }),
        message.payload.peer.id
      );
      await this.#touchRoom();
      return;
    }

    if (!attachment.peer) {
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

    const target = this.#members().find(
      ({ peer }) => peer.id === message.targetId
    );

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
    send(target.socket, { ...forwarded, senderId: attachment.peer.id });
    await this.#touchRoom();
  }

  webSocketClose(socket) {
    const attachment = socket.deserializeAttachment();

    if (attachment?.peer) {
      this.#broadcast(
        createMessage(MESSAGE_TYPES.ROOM_PEER_LEFT, {
          payload: { peerId: attachment.peer.id }
        }),
        attachment.peer.id
      );
    }
  }

  async alarm() {
    const room = await this.context.storage.get("room");

    if (room && room.expiresAt > Date.now()) {
      await this.context.storage.setAlarm(room.expiresAt);
      return;
    }

    for (const socket of this.context.getWebSockets()) {
      socket.close(4001, "Room expired");
    }

    await this.context.storage.deleteAll();
  }

  #members() {
    return this.context
      .getWebSockets()
      .map((socket) => ({
        socket,
        peer: socket.deserializeAttachment()?.peer
      }))
      .filter(({ peer }) => peer);
  }

  #broadcast(message, exceptPeerId) {
    for (const member of this.#members()) {
      if (member.peer.id !== exceptPeerId) {
        send(member.socket, message);
      }
    }
  }

  async #touchRoom() {
    const room = await this.context.storage.get("room");

    if (room) {
      const expiresAt = Date.now() + room.ttl;
      await this.context.storage.put("room", {
        ...room,
        expiresAt
      });
      await this.context.storage.setAlarm(expiresAt);
    }
  }
}
