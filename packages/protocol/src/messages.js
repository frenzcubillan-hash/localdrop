export const PROTOCOL_VERSION = 1;

export const MESSAGE_TYPES = Object.freeze({
  ROOM_JOIN: "room.join",
  ROOM_LEAVE: "room.leave",
  ROOM_JOINED: "room.joined",
  ROOM_PEER_JOINED: "room.peer_joined",
  ROOM_PEER_LEFT: "room.peer_left",
  SIGNAL_OFFER: "signal.offer",
  SIGNAL_ANSWER: "signal.answer",
  SIGNAL_ICE: "signal.ice",
  CLIENT_PING: "client.ping",
  SERVER_PONG: "server.pong",
  ERROR: "error"
});

export const ERROR_CODES = Object.freeze({
  INVALID_MESSAGE: "INVALID_MESSAGE",
  ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
  ROOM_FULL: "ROOM_FULL",
  ALREADY_JOINED: "ALREADY_JOINED",
  PEER_NOT_FOUND: "PEER_NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR"
});

export function createMessage(type, fields = {}) {
  return {
    v: PROTOCOL_VERSION,
    type,
    ...fields
  };
}
