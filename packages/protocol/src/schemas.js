import { z } from "zod";
import { ERROR_CODES, MESSAGE_TYPES, PROTOCOL_VERSION } from "./messages.js";

const requestId = z.string().uuid();
const peerId = z.string().uuid();
const emptyPayload = z.object({}).strict();

export const PeerSchema = z.object({
  id: peerId,
  name: z.string().trim().min(1).max(48)
}).strict();

const joinMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.ROOM_JOIN),
  requestId,
  payload: z.object({ peer: PeerSchema }).strict()
}).strict();

const leaveMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.ROOM_LEAVE),
  requestId,
  payload: emptyPayload
}).strict();

const offerMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SIGNAL_OFFER),
  requestId,
  targetId: peerId,
  payload: z.object({
    description: z.object({
      type: z.literal("offer"),
      sdp: z.string().min(1)
    }).strict()
  }).strict()
}).strict();

const answerMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SIGNAL_ANSWER),
  requestId,
  targetId: peerId,
  payload: z.object({
    description: z.object({
      type: z.literal("answer"),
      sdp: z.string().min(1)
    }).strict()
  }).strict()
}).strict();

const iceMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SIGNAL_ICE),
  requestId,
  targetId: peerId,
  payload: z.object({
    candidate: z.unknown().nullable()
  }).strict()
}).strict();

const pingMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.CLIENT_PING),
  requestId,
  payload: z.object({ timestamp: z.number().finite() }).strict()
}).strict();

export const ClientMessageSchema = z.discriminatedUnion("type", [
  joinMessage,
  leaveMessage,
  offerMessage,
  answerMessage,
  iceMessage,
  pingMessage
]);

const joinedMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.ROOM_JOINED),
  requestId,
  payload: z.object({ peers: z.array(PeerSchema).max(1) }).strict()
}).strict();

const peerJoinedMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.ROOM_PEER_JOINED),
  payload: z.object({ peer: PeerSchema }).strict()
}).strict();

const peerLeftMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.ROOM_PEER_LEFT),
  payload: z.object({ peerId }).strict()
}).strict();

const forwardedOfferMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SIGNAL_OFFER),
  requestId,
  senderId: peerId,
  payload: offerMessage.shape.payload
}).strict();

const forwardedAnswerMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SIGNAL_ANSWER),
  requestId,
  senderId: peerId,
  payload: answerMessage.shape.payload
}).strict();

const forwardedIceMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SIGNAL_ICE),
  requestId,
  senderId: peerId,
  payload: iceMessage.shape.payload
}).strict();

const pongMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.SERVER_PONG),
  requestId,
  payload: z.object({ timestamp: z.number().finite() }).strict()
}).strict();

const errorMessage = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal(MESSAGE_TYPES.ERROR),
  requestId: requestId.optional(),
  payload: z.object({
    code: z.enum(Object.values(ERROR_CODES)),
    message: z.string().min(1).max(160)
  }).strict()
}).strict();

export const ServerMessageSchema = z.discriminatedUnion("type", [
  joinedMessage,
  peerJoinedMessage,
  peerLeftMessage,
  forwardedOfferMessage,
  forwardedAnswerMessage,
  forwardedIceMessage,
  pongMessage,
  errorMessage
]);

export function parseClientMessage(value) {
  return ClientMessageSchema.parse(value);
}

export function safeParseClientMessage(value) {
  return ClientMessageSchema.safeParse(value);
}

export function parseServerMessage(value) {
  return ServerMessageSchema.parse(value);
}

export function safeParseServerMessage(value) {
  return ServerMessageSchema.safeParse(value);
}
