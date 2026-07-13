import { MESSAGE_TYPES, createMessage } from "@localdrop/protocol";

const CONNECTION_CONFIG = {
  iceServers: [],
  iceTransportPolicy: "all"
};

export class PeerConnection extends EventTarget {
  #connection;
  #channel;
  #pendingCandidates = [];
  #closed = false;

  constructor({ localPeer, sendSignal }) {
    super();
    this.localPeer = localPeer;
    this.sendSignal = sendSignal;
  }

  async connect(remotePeer) {
    if (this.#closed) {
      throw new Error("Peer connection has been closed");
    }

    if (this.remotePeer?.id === remotePeer.id && this.#connection) {
      return;
    }

    this.remotePeer = remotePeer;
    this.#connection?.close();
    this.#pendingCandidates = [];
    this.#connection = new RTCPeerConnection(CONNECTION_CONFIG);

    this.#connection.addEventListener("icecandidate", (event) => {
      this.#sendSignal(MESSAGE_TYPES.SIGNAL_ICE, {
        candidate: event.candidate?.toJSON() ?? null
      });
    });

    this.#connection.addEventListener("connectionstatechange", () => {
      const state = this.#connection?.connectionState || "closed";
      this.dispatchEvent(new CustomEvent("state", { detail: state }));

      if (state === "failed") {
        this.#emitError(
          "The devices could not make a direct connection. Check that both are on the same network."
        );
      }
    });

    this.#connection.addEventListener("datachannel", (event) => {
      this.#attachChannel(event.channel);
    });

    const isInitiator = this.localPeer.id.localeCompare(remotePeer.id) < 0;

    if (isInitiator) {
      this.#attachChannel(
        this.#connection.createDataChannel("localdrop-transfer", {
          ordered: true
        })
      );

      const offer = await this.#connection.createOffer();
      await this.#connection.setLocalDescription(offer);
      this.#sendSignal(MESSAGE_TYPES.SIGNAL_OFFER, {
        description: this.#connection.localDescription.toJSON()
      });
    }
  }

  async handleSignal(message) {
    if (!this.#connection || message.senderId !== this.remotePeer?.id) {
      throw new Error("Received signaling for an unknown peer");
    }

    if (message.type === MESSAGE_TYPES.SIGNAL_OFFER) {
      await this.#connection.setRemoteDescription(message.payload.description);
      await this.#flushCandidates();
      const answer = await this.#connection.createAnswer();
      await this.#connection.setLocalDescription(answer);
      this.#sendSignal(MESSAGE_TYPES.SIGNAL_ANSWER, {
        description: this.#connection.localDescription.toJSON()
      });
      return;
    }

    if (message.type === MESSAGE_TYPES.SIGNAL_ANSWER) {
      await this.#connection.setRemoteDescription(message.payload.description);
      await this.#flushCandidates();
      return;
    }

    if (message.type === MESSAGE_TYPES.SIGNAL_ICE) {
      if (!this.#connection.remoteDescription) {
        this.#pendingCandidates.push(message.payload.candidate);
        return;
      }

      await this.#connection.addIceCandidate(message.payload.candidate);
    }
  }

  close() {
    this.#closed = true;
    this.#channel?.close();
    this.#connection?.close();
    this.#channel = undefined;
    this.#connection = undefined;
    this.dispatchEvent(new CustomEvent("state", { detail: "closed" }));
  }

  #attachChannel(channel) {
    if (this.#channel === channel) {
      return;
    }

    this.#channel = channel;
    channel.binaryType = "arraybuffer";
    channel.addEventListener("open", () => {
      this.dispatchEvent(new CustomEvent("channel", { detail: channel }));
    });
    channel.addEventListener("close", () => {
      this.dispatchEvent(new CustomEvent("channel-close"));
    });
    channel.addEventListener("error", () => {
      this.#emitError("The direct transfer channel encountered an error.");
    });

    if (channel.readyState === "open") {
      this.dispatchEvent(new CustomEvent("channel", { detail: channel }));
    }
  }

  async #flushCandidates() {
    for (const candidate of this.#pendingCandidates) {
      await this.#connection.addIceCandidate(candidate);
    }

    this.#pendingCandidates = [];
  }

  #sendSignal(type, payload) {
    this.sendSignal(
      createMessage(type, {
        requestId: crypto.randomUUID(),
        targetId: this.remotePeer.id,
        payload
      })
    );
  }

  #emitError(message) {
    this.dispatchEvent(new CustomEvent("error", { detail: new Error(message) }));
  }
}
