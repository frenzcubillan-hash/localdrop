import assert from "node:assert/strict";
import test from "node:test";
import { TransferManager } from "../src/services/transfer-manager.js";

class FakeDataChannel extends EventTarget {
  readyState = "open";
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  binaryType = "arraybuffer";

  connect(peer) {
    this.peer = peer;
  }

  send(data) {
    const payload = data instanceof ArrayBuffer ? data.slice(0) : data;
    queueMicrotask(() => {
      const message = new Event("message");
      Object.defineProperty(message, "data", { value: payload });
      this.peer.dispatchEvent(message);
    });
  }

  close() {
    this.readyState = "closed";
    this.dispatchEvent(new Event("close"));
  }
}

function channelPair() {
  const first = new FakeDataChannel();
  const second = new FakeDataChannel();
  first.connect(second);
  second.connect(first);
  return [first, second];
}

function waitForEvent(target, name, predicate = () => true) {
  return new Promise((resolve) => {
    const listener = (event) => {
      if (predicate(event.detail)) {
        target.removeEventListener(name, listener);
        resolve(event.detail);
      }
    };
    target.addEventListener(name, listener);
  });
}

function testFile(name, contents, type = "text/plain") {
  const blob = new Blob([contents], { type });
  Object.defineProperties(blob, {
    name: { value: name },
    lastModified: { value: 1_700_000_000_000 }
  });
  return blob;
}

test("streams, hashes, acknowledges, and exposes a received file", async () => {
  const [senderChannel, receiverChannel] = channelPair();
  const sender = new TransferManager(senderChannel);
  const receiver = new TransferManager(receiverChannel);
  const incoming = waitForEvent(receiver, "incoming-offer");
  const received = waitForEvent(receiver, "file-received");
  const senderComplete = waitForEvent(
    sender,
    "transfer-state",
    (state) => state.status === "complete"
  );

  sender.offerFiles([testFile("hello.txt", "hello from LocalDrop")]);
  const offer = await incoming;
  assert.equal(offer.files.length, 1);
  assert.equal(offer.files[0].name, "hello.txt");

  receiver.acceptIncoming();
  const file = await received;
  const completed = await senderComplete;

  assert.equal(file.verified, true);
  assert.equal(file.size, 20);
  assert.equal(completed.status, "complete");
  assert.equal(await (await fetch(file.url)).text(), "hello from LocalDrop");

  URL.revokeObjectURL(file.url);
  sender.dispose();
  receiver.dispose();
});

test("reports a declined transfer without sending file data", async () => {
  const [senderChannel, receiverChannel] = channelPair();
  const sender = new TransferManager(senderChannel);
  const receiver = new TransferManager(receiverChannel);
  const incoming = waitForEvent(receiver, "incoming-offer");
  const rejected = waitForEvent(
    sender,
    "transfer-state",
    (state) => state.status === "rejected"
  );

  sender.offerFiles([testFile("private.txt", "not sent")]);
  await incoming;
  receiver.rejectIncoming();

  assert.equal((await rejected).status, "rejected");
  sender.dispose();
  receiver.dispose();
});

test("cancels an accepted transfer before buffered file data is sent", async () => {
  const [senderChannel, receiverChannel] = channelPair();
  senderChannel.bufferedAmount = 5 * 1024 * 1024;
  const sender = new TransferManager(senderChannel);
  const receiver = new TransferManager(receiverChannel);
  const incoming = waitForEvent(receiver, "incoming-offer");
  const cancelled = waitForEvent(
    sender,
    "transfer-state",
    (state) => state.status === "cancelled"
  );

  const transferId = sender.offerFiles([
    testFile("cancel.txt", "this payload should be cancelled")
  ]);
  await incoming;
  receiver.acceptIncoming();
  receiver.cancel(transferId);

  assert.equal((await cancelled).status, "cancelled");
  sender.dispose();
  receiver.dispose();
});
