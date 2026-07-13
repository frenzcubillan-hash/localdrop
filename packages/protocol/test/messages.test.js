import assert from "node:assert/strict";
import test from "node:test";
import {
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  safeParseClientMessage,
  safeParseServerMessage
} from "../src/index.js";

test("accepts a valid room.join message", () => {
  const result = safeParseClientMessage({
    v: PROTOCOL_VERSION,
    type: MESSAGE_TYPES.ROOM_JOIN,
    requestId: "0190f3d0-c59f-7d45-9493-30eaecf0407c",
    payload: {
      peer: {
        id: "0190f3c5-1198-79a9-830d-ec0a589ad2dc",
        name: "Mina's laptop"
      }
    }
  });

  assert.equal(result.success, true);
});

test("accepts a trusted forwarded signaling message", () => {
  const result = safeParseServerMessage({
    v: PROTOCOL_VERSION,
    type: MESSAGE_TYPES.SIGNAL_OFFER,
    requestId: "0190f3e8-8ccd-7f95-9412-c0fd14288522",
    senderId: "0190f3c5-1198-79a9-830d-ec0a589ad2dc",
    payload: {
      description: {
        type: "offer",
        sdp: "v=0"
      }
    }
  });

  assert.equal(result.success, true);
});

test("rejects protocol drift and unexpected fields", () => {
  const result = safeParseClientMessage({
    v: 2,
    type: MESSAGE_TYPES.ROOM_LEAVE,
    requestId: "0190f3d0-c59f-7d45-9493-30eaecf0407c",
    payload: {},
    unexpected: true
  });

  assert.equal(result.success, false);
});
