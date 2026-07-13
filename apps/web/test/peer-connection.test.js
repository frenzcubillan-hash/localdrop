import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGE_TYPES } from "@localdrop/protocol";
import { PeerConnection } from "../src/services/peer-connection.js";

class FakeChannel extends EventTarget {
  readyState = "connecting";
  binaryType = "blob";

  close() {
    this.readyState = "closed";
    this.dispatchEvent(new Event("close"));
  }

  open() {
    this.readyState = "open";
    this.dispatchEvent(new Event("open"));
  }
}

class FakeRtcPeerConnection extends EventTarget {
  connectionState = "new";
  remoteDescription = null;
  localDescription = null;
  candidates = [];

  constructor() {
    super();
    FakeRtcPeerConnection.instances.push(this);
  }

  createDataChannel() {
    this.channel = new FakeChannel();
    return this.channel;
  }

  async createOffer() {
    return { type: "offer", sdp: "offer-sdp" };
  }

  async createAnswer() {
    return { type: "answer", sdp: "answer-sdp" };
  }

  async setLocalDescription(description) {
    this.localDescription = {
      ...description,
      toJSON() {
        return { type: description.type, sdp: description.sdp };
      }
    };
  }

  async setRemoteDescription(description) {
    this.remoteDescription = description;
  }

  async addIceCandidate(candidate) {
    this.candidates.push(candidate);
  }

  close() {
    this.connectionState = "closed";
  }

  static instances = [];
}

globalThis.RTCPeerConnection = FakeRtcPeerConnection;

const lowerPeer = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Lower peer"
};
const higherPeer = {
  id: "99999999-9999-4999-8999-999999999999",
  name: "Higher peer"
};

test("the deterministically selected initiator creates the data channel and offer", async () => {
  const signals = [];
  const connection = new PeerConnection({
    localPeer: lowerPeer,
    sendSignal: (message) => signals.push(message)
  });
  const channelReady = new Promise((resolve) => {
    connection.addEventListener("channel", ({ detail }) => resolve(detail));
  });

  await connection.connect(higherPeer);
  const rtc = FakeRtcPeerConnection.instances.at(-1);

  assert.equal(signals.length, 1);
  assert.equal(signals[0].type, MESSAGE_TYPES.SIGNAL_OFFER);
  assert.equal(signals[0].targetId, higherPeer.id);
  assert.equal(rtc.channel.binaryType, "arraybuffer");

  rtc.channel.open();
  assert.equal(await channelReady, rtc.channel);
  connection.close();
});

test("the receiver queues ICE until the offer arrives, then returns an answer", async () => {
  const signals = [];
  const connection = new PeerConnection({
    localPeer: higherPeer,
    sendSignal: (message) => signals.push(message)
  });

  await connection.connect(lowerPeer);
  const rtc = FakeRtcPeerConnection.instances.at(-1);
  assert.equal(signals.length, 0);

  await connection.handleSignal({
    type: MESSAGE_TYPES.SIGNAL_ICE,
    senderId: lowerPeer.id,
    payload: { candidate: { candidate: "host-candidate" } }
  });
  assert.equal(rtc.candidates.length, 0);

  await connection.handleSignal({
    type: MESSAGE_TYPES.SIGNAL_OFFER,
    senderId: lowerPeer.id,
    payload: { description: { type: "offer", sdp: "offer-sdp" } }
  });

  assert.equal(rtc.candidates.length, 1);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].type, MESSAGE_TYPES.SIGNAL_ANSWER);
  assert.equal(signals[0].targetId, lowerPeer.id);
  connection.close();
});
