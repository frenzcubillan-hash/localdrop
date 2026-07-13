import {
  MESSAGE_TYPES,
  createMessage,
  safeParseServerMessage
} from "@localdrop/protocol";

export async function createRoom(signalHttpUrl, { signal } = {}) {
  const baseUrl = signalHttpUrl.replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/api/v1/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
    signal
  });

  if (!response.ok) {
    throw new Error(`Unable to create room (${response.status})`);
  }

  return response.json();
}

export class SignalingClient extends EventTarget {
  #socket;
  #heartbeat;

  constructor({ signalWsUrl, roomId }) {
    super();
    this.url = `${signalWsUrl.replace(/\/$/, "")}/api/v1/rooms/${roomId}/ws`;
  }

  connect(peer) {
    if (this.#socket) {
      throw new Error("Signaling client is already connected");
    }

    this.#socket = new WebSocket(this.url);
    this.#socket.addEventListener("open", () => {
      this.send(
        createMessage(MESSAGE_TYPES.ROOM_JOIN, {
          requestId: crypto.randomUUID(),
          payload: { peer }
        })
      );
      this.#heartbeat = window.setInterval(() => {
        if (this.#socket?.readyState === WebSocket.OPEN) {
          this.send(
            createMessage(MESSAGE_TYPES.CLIENT_PING, {
              requestId: crypto.randomUUID(),
              payload: { timestamp: Date.now() }
            })
          );
        }
      }, 20_000);
      this.dispatchEvent(new CustomEvent("open"));
    });
    this.#socket.addEventListener("message", (event) => {
      let value;

      try {
        value = JSON.parse(event.data);
      } catch {
        this.dispatchEvent(
          new CustomEvent("protocol-error", {
            detail: new Error("Signaling response was not valid JSON")
          })
        );
        return;
      }

      const result = safeParseServerMessage(value);

      if (!result.success) {
        this.dispatchEvent(
          new CustomEvent("protocol-error", { detail: result.error })
        );
        return;
      }

      this.dispatchEvent(
        new CustomEvent("message", { detail: result.data })
      );
    });
    this.#socket.addEventListener("error", () => {
      this.dispatchEvent(
        new CustomEvent("error", {
          detail: new Error("Could not reach the LocalDrop signaling service.")
        })
      );
    });
    this.#socket.addEventListener("close", (event) => {
      window.clearInterval(this.#heartbeat);
      this.#socket = undefined;
      this.dispatchEvent(new CustomEvent("close", { detail: event }));
    });
  }

  send(message) {
    if (this.#socket?.readyState !== WebSocket.OPEN) {
      throw new Error("Signaling socket is not open");
    }

    this.#socket.send(JSON.stringify(message));
  }

  close() {
    window.clearInterval(this.#heartbeat);
    this.#socket?.close(1000, "Client closed");
  }
}
