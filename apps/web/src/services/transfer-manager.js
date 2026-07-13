import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

const CHUNK_SIZE = 64 * 1024;
const BUFFER_HIGH_WATER = 4 * 1024 * 1024;
const BUFFER_LOW_WATER = 1024 * 1024;
const MAX_FILES = 100;
const MAX_FILE_SIZE = 10 * 1024 ** 4;
const CONTROL_KINDS = new Set([
  "transfer.offer",
  "transfer.accept",
  "transfer.reject",
  "transfer.cancel",
  "transfer.file-start",
  "transfer.file-end",
  "transfer.complete",
  "transfer.received"
]);

function safeFileName(value) {
  const name = String(value)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .trim()
    .slice(0, 180);

  return name || "received-file";
}

function validIdentifier(value) {
  return typeof value === "string" && value.length >= 8 && value.length <= 64;
}

function parseControl(value) {
  if (value.length > 64 * 1024) {
    throw new Error("Transfer control message is too large");
  }

  const message = JSON.parse(value);

  if (
    !message ||
    typeof message !== "object" ||
    !CONTROL_KINDS.has(message.kind) ||
    !validIdentifier(message.transferId)
  ) {
    throw new Error("Invalid transfer control message");
  }

  if (message.kind === "transfer.offer") {
    if (!Array.isArray(message.files) || message.files.length < 1 || message.files.length > MAX_FILES) {
      throw new Error("Invalid file offer");
    }

    const files = message.files.map((file) => {
      if (
        !validIdentifier(file.fileId) ||
        !Number.isSafeInteger(file.size) ||
        file.size < 0 ||
        file.size > MAX_FILE_SIZE
      ) {
        throw new Error("Invalid file metadata");
      }

      return {
        fileId: file.fileId,
        name: safeFileName(file.name),
        size: file.size,
        type: typeof file.type === "string" ? file.type.slice(0, 120) : "",
        lastModified: Number.isFinite(file.lastModified) ? file.lastModified : 0
      };
    });

    return { ...message, files };
  }

  if (message.kind === "transfer.reject") {
    return {
      ...message,
      reason:
        typeof message.reason === "string"
          ? message.reason.slice(0, 100)
          : "The other device declined the transfer."
    };
  }

  return message;
}

function event(name, detail) {
  return new CustomEvent(name, { detail });
}

export class TransferManager extends EventTarget {
  #channel;
  #incoming;
  #outgoing;
  #receiveQueue = Promise.resolve();
  #lastProgressAt = 0;

  constructor(channel) {
    super();
    this.#channel = channel;
    this.#channel.binaryType = "arraybuffer";
    this.#channel.bufferedAmountLowThreshold = BUFFER_LOW_WATER;
    this.onMessage = (messageEvent) => {
      this.#receiveQueue = this.#receiveQueue
        .then(() => this.#handleMessage(messageEvent.data))
        .catch((error) => this.#fail(error));
    };
    this.onClose = () => this.#fail(new Error("The other device disconnected."));
    channel.addEventListener("message", this.onMessage);
    channel.addEventListener("close", this.onClose);
  }

  offerFiles(fileList) {
    if (this.#outgoing || this.#incoming) {
      throw new Error("Finish the current transfer before starting another one.");
    }

    const files = Array.from(fileList);

    if (!files.length || files.length > MAX_FILES) {
      throw new Error(`Choose between 1 and ${MAX_FILES} files.`);
    }

    const items = files.map((file) => ({
      file,
      fileId: crypto.randomUUID(),
      name: safeFileName(file.name),
      size: file.size,
      type: file.type || "application/octet-stream",
      lastModified: file.lastModified || 0
    }));
    const totalBytes = items.reduce((total, item) => total + item.size, 0);

    this.#outgoing = {
      transferId: crypto.randomUUID(),
      items,
      totalBytes,
      transferredBytes: 0,
      completedFiles: 0,
      aborted: false
    };

    this.#sendControl({
      kind: "transfer.offer",
      transferId: this.#outgoing.transferId,
      files: items.map(({ file: _file, ...metadata }) => metadata),
      totalBytes
    });
    this.#emitState(this.#outgoing, "sending", "waiting");
    return this.#outgoing.transferId;
  }

  acceptIncoming({ directoryHandle = null } = {}) {
    if (!this.#incoming) {
      throw new Error("There is no incoming transfer to accept.");
    }

    this.#incoming.directoryHandle = directoryHandle;
    this.#incoming.accepted = true;
    this.#sendControl({
      kind: "transfer.accept",
      transferId: this.#incoming.transferId
    });
    this.#emitState(this.#incoming, "receiving", "transferring");
  }

  rejectIncoming(reason = "Declined") {
    if (!this.#incoming) {
      return;
    }

    this.#sendControl({
      kind: "transfer.reject",
      transferId: this.#incoming.transferId,
      reason: String(reason).slice(0, 100)
    });
    this.#emitState(this.#incoming, "receiving", "rejected");
    this.#incoming = undefined;
  }

  cancel(transferId) {
    if (this.#outgoing?.transferId === transferId) {
      this.#outgoing.aborted = true;
      this.#sendControl({ kind: "transfer.cancel", transferId });
      this.#emitState(this.#outgoing, "sending", "cancelled");
      this.#outgoing = undefined;
    }

    if (this.#incoming?.transferId === transferId) {
      void this.#abortIncomingFile();
      this.#sendControl({ kind: "transfer.cancel", transferId });
      this.#emitState(this.#incoming, "receiving", "cancelled");
      this.#incoming = undefined;
    }
  }

  dispose() {
    this.#channel.removeEventListener("message", this.onMessage);
    this.#channel.removeEventListener("close", this.onClose);
    this.#outgoing && (this.#outgoing.aborted = true);
    void this.#abortIncomingFile();
  }

  async #handleMessage(data) {
    if (typeof data !== "string") {
      await this.#receiveChunk(data);
      return;
    }

    const message = parseControl(data);

    switch (message.kind) {
      case "transfer.offer":
        this.#handleOffer(message);
        break;
      case "transfer.accept":
        if (this.#outgoing?.transferId === message.transferId) {
          void this.#sendOutgoing().catch((error) => this.#fail(error));
        }
        break;
      case "transfer.reject":
        if (this.#outgoing?.transferId === message.transferId) {
          this.#emitState(this.#outgoing, "sending", "rejected", {
            reason: message.reason || "The other device declined the transfer."
          });
          this.#outgoing = undefined;
        }
        break;
      case "transfer.cancel":
        await this.#handleRemoteCancel(message.transferId);
        break;
      case "transfer.file-start":
        await this.#startIncomingFile(message);
        break;
      case "transfer.file-end":
        await this.#finishIncomingFile(message);
        break;
      case "transfer.complete":
        this.#finishIncomingTransfer(message.transferId);
        break;
      case "transfer.received":
        if (this.#outgoing?.transferId === message.transferId) {
          this.#emitState(this.#outgoing, "sending", "complete");
          this.#outgoing = undefined;
        }
        break;
      default:
        throw new Error("Unsupported transfer message");
    }
  }

  #handleOffer(message) {
    if (this.#incoming || this.#outgoing) {
      this.#sendControl({
        kind: "transfer.reject",
        transferId: message.transferId,
        reason: "Another transfer is active"
      });
      return;
    }

    const totalBytes = message.files.reduce((total, file) => total + file.size, 0);
    this.#incoming = {
      transferId: message.transferId,
      files: message.files,
      totalBytes,
      transferredBytes: 0,
      completedFiles: 0,
      accepted: false,
      directoryHandle: null,
      currentFile: null
    };
    this.dispatchEvent(
      event("incoming-offer", {
        transferId: message.transferId,
        files: message.files,
        totalBytes
      })
    );
    this.#emitState(this.#incoming, "receiving", "waiting");
  }

  async #sendOutgoing() {
    const transfer = this.#outgoing;

    if (!transfer) {
      return;
    }

    this.#emitState(transfer, "sending", "transferring");

    for (const item of transfer.items) {
      if (transfer.aborted) {
        return;
      }

      this.#sendControl({
        kind: "transfer.file-start",
        transferId: transfer.transferId,
        fileId: item.fileId
      });

      const hash = sha256.create();
      let offset = 0;

      while (offset < item.size) {
        if (transfer.aborted) {
          return;
        }

        await this.#waitForBuffer();
        const buffer = await item.file
          .slice(offset, Math.min(offset + CHUNK_SIZE, item.size))
          .arrayBuffer();
        hash.update(new Uint8Array(buffer));
        this.#channel.send(buffer);
        offset += buffer.byteLength;
        transfer.transferredBytes += buffer.byteLength;
        this.#emitProgress(transfer, "sending", item.name, offset, item.size);
      }

      if (transfer.aborted) {
        return;
      }

      this.#sendControl({
        kind: "transfer.file-end",
        transferId: transfer.transferId,
        fileId: item.fileId,
        hash: bytesToHex(hash.digest())
      });
      transfer.completedFiles += 1;
    }

    if (transfer.aborted) {
      return;
    }

    this.#sendControl({
      kind: "transfer.complete",
      transferId: transfer.transferId
    });
    this.#emitState(transfer, "sending", "verifying");
  }

  async #startIncomingFile(message) {
    const transfer = this.#incoming;

    if (
      !transfer?.accepted ||
      transfer.transferId !== message.transferId ||
      transfer.currentFile
    ) {
      throw new Error("Unexpected file start");
    }

    const metadata = transfer.files.find((file) => file.fileId === message.fileId);

    if (!metadata) {
      throw new Error("Unknown incoming file");
    }

    let writer = null;

    if (transfer.directoryHandle) {
      const handle = await transfer.directoryHandle.getFileHandle(metadata.name, {
        create: true
      });
      writer = await handle.createWritable();
    }

    transfer.currentFile = {
      metadata,
      writer,
      chunks: writer ? null : [],
      receivedBytes: 0,
      hash: sha256.create()
    };
  }

  async #receiveChunk(data) {
    const transfer = this.#incoming;
    const current = transfer?.currentFile;

    if (!transfer?.accepted || !current) {
      throw new Error("Received file data before a file was started");
    }

    let bytes;

    if (data instanceof ArrayBuffer) {
      bytes = new Uint8Array(data);
    } else if (ArrayBuffer.isView(data)) {
      bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } else if (data instanceof Blob) {
      bytes = new Uint8Array(await data.arrayBuffer());
    } else {
      throw new Error("Unsupported file chunk");
    }

    if (bytes.byteLength > CHUNK_SIZE) {
      throw new Error("Incoming file chunk exceeded the protocol limit");
    }

    if (current.receivedBytes + bytes.byteLength > current.metadata.size) {
      throw new Error("Incoming file exceeded its declared size");
    }

    current.hash.update(bytes);
    current.receivedBytes += bytes.byteLength;
    transfer.transferredBytes += bytes.byteLength;

    if (current.writer) {
      await current.writer.write(bytes);
    } else {
      current.chunks.push(bytes.slice());
    }

    this.#emitProgress(
      transfer,
      "receiving",
      current.metadata.name,
      current.receivedBytes,
      current.metadata.size
    );
  }

  async #finishIncomingFile(message) {
    const transfer = this.#incoming;
    const current = transfer?.currentFile;

    if (
      !transfer ||
      transfer.transferId !== message.transferId ||
      !current ||
      current.metadata.fileId !== message.fileId
    ) {
      throw new Error("Unexpected file completion");
    }

    const receivedHash = bytesToHex(current.hash.digest());

    if (
      current.receivedBytes !== current.metadata.size ||
      receivedHash !== message.hash
    ) {
      await current.writer?.abort();
      throw new Error(`Integrity check failed for ${current.metadata.name}`);
    }

    let url = null;

    if (current.writer) {
      await current.writer.close();
    } else {
      const blob = new Blob(current.chunks, {
        type: current.metadata.type || "application/octet-stream"
      });
      url = URL.createObjectURL(blob);
    }

    transfer.completedFiles += 1;
    transfer.currentFile = null;
    this.dispatchEvent(
      event("file-received", {
        transferId: transfer.transferId,
        fileId: current.metadata.fileId,
        name: current.metadata.name,
        size: current.metadata.size,
        type: current.metadata.type,
        url,
        savedToFolder: Boolean(current.writer),
        verified: true
      })
    );
  }

  #finishIncomingTransfer(transferId) {
    const transfer = this.#incoming;

    if (
      !transfer ||
      transfer.transferId !== transferId ||
      transfer.currentFile ||
      transfer.completedFiles !== transfer.files.length
    ) {
      throw new Error("Transfer completed before all files arrived");
    }

    this.#sendControl({ kind: "transfer.received", transferId });
    this.#emitState(transfer, "receiving", "complete");
    this.#incoming = undefined;
  }

  async #handleRemoteCancel(transferId) {
    if (this.#outgoing?.transferId === transferId) {
      this.#outgoing.aborted = true;
      this.#emitState(this.#outgoing, "sending", "cancelled");
      this.#outgoing = undefined;
    }

    if (this.#incoming?.transferId === transferId) {
      await this.#abortIncomingFile();
      this.#emitState(this.#incoming, "receiving", "cancelled");
      this.#incoming = undefined;
    }
  }

  async #abortIncomingFile() {
    const writer = this.#incoming?.currentFile?.writer;

    if (writer) {
      try {
        await writer.abort();
      } catch {
        // The writer may already be closed.
      }
    }
  }

  async #waitForBuffer() {
    if (this.#channel.readyState !== "open") {
      throw new Error("The direct transfer channel is closed.");
    }

    if (this.#channel.bufferedAmount <= BUFFER_HIGH_WATER) {
      return;
    }

    await new Promise((resolve, reject) => {
      const handleLow = () => {
        cleanup();
        resolve();
      };
      const handleClose = () => {
        cleanup();
        reject(new Error("The direct transfer channel closed."));
      };
      const cleanup = () => {
        this.#channel.removeEventListener("bufferedamountlow", handleLow);
        this.#channel.removeEventListener("close", handleClose);
      };

      this.#channel.addEventListener("bufferedamountlow", handleLow, {
        once: true
      });
      this.#channel.addEventListener("close", handleClose, { once: true });
    });
  }

  #sendControl(message) {
    if (this.#channel.readyState !== "open") {
      throw new Error("The direct transfer channel is not ready.");
    }

    this.#channel.send(JSON.stringify(message));
  }

  #emitProgress(transfer, direction, currentFileName, fileBytes, fileSize) {
    const now = Date.now();

    if (now - this.#lastProgressAt < 80 && fileBytes !== fileSize) {
      return;
    }

    this.#lastProgressAt = now;
    this.#emitState(transfer, direction, "transferring", {
      currentFileName,
      fileBytes,
      fileSize
    });
  }

  #emitState(transfer, direction, status, extra = {}) {
    const fileCount = transfer.items?.length || transfer.files?.length || 0;
    this.dispatchEvent(
      event("transfer-state", {
        transferId: transfer.transferId,
        direction,
        status,
        fileCount,
        totalBytes: transfer.totalBytes,
        transferredBytes: transfer.transferredBytes,
        completedFiles: transfer.completedFiles,
        ...extra
      })
    );
  }

  #fail(error) {
    if (this.#outgoing) {
      this.#outgoing.aborted = true;
      this.#emitState(this.#outgoing, "sending", "error", {
        reason: error.message
      });
    }

    if (this.#incoming) {
      void this.#abortIncomingFile();
      this.#emitState(this.#incoming, "receiving", "error", {
        reason: error.message
      });
    }

    this.#outgoing = undefined;
    this.#incoming = undefined;
    this.dispatchEvent(event("error", error));
  }
}
