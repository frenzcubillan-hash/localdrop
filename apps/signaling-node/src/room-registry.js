import { randomBytes } from "node:crypto";

const ROOM_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const ROOM_ID_LENGTH = 10;

function randomRoomId() {
  const bytes = randomBytes(ROOM_ID_LENGTH);

  return Array.from(
    bytes,
    (byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]
  ).join("");
}

export class RoomRegistry {
  #rooms = new Map();

  constructor({ roomTtlMs }) {
    this.roomTtlMs = roomTtlMs;
  }

  create() {
    let roomId;

    do {
      roomId = randomRoomId();
    } while (this.#rooms.has(roomId));

    const room = {
      roomId,
      peers: new Map(),
      expiresAt: Date.now() + this.roomTtlMs
    };

    this.#rooms.set(roomId, room);
    return this.#publicRoom(room);
  }

  get(roomId) {
    const room = this.#rooms.get(roomId);

    if (!room) {
      return undefined;
    }

    if (room.expiresAt <= Date.now()) {
      this.#closeRoom(room, 4001, "Room expired");
      return undefined;
    }

    return room;
  }

  join(roomId, peer, socket) {
    const room = this.get(roomId);

    if (!room) {
      return { error: "ROOM_NOT_FOUND" };
    }

    if (room.peers.has(peer.id)) {
      return { error: "ALREADY_JOINED" };
    }

    if (room.peers.size >= 2) {
      return { error: "ROOM_FULL" };
    }

    const peers = Array.from(room.peers.values(), ({ peer: value }) => value);
    room.peers.set(peer.id, { peer, socket });
    this.touch(room);

    return { room, peers };
  }

  leave(roomId, peerId) {
    const room = this.#rooms.get(roomId);

    if (!room) {
      return undefined;
    }

    const member = room.peers.get(peerId);
    room.peers.delete(peerId);
    this.touch(room);
    return member;
  }

  findPeer(roomId, peerId) {
    return this.get(roomId)?.peers.get(peerId);
  }

  touch(room) {
    room.expiresAt = Date.now() + this.roomTtlMs;
  }

  cleanup() {
    const now = Date.now();

    for (const room of this.#rooms.values()) {
      if (room.expiresAt <= now) {
        this.#closeRoom(room, 4001, "Room expired");
      }
    }
  }

  #closeRoom(room, code, reason) {
    for (const { socket } of room.peers.values()) {
      socket.close(code, reason);
    }

    this.#rooms.delete(room.roomId);
  }

  #publicRoom(room) {
    return {
      roomId: room.roomId,
      expiresAt: new Date(room.expiresAt).toISOString()
    };
  }
}
