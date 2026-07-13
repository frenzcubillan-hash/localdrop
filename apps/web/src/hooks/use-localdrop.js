import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MESSAGE_TYPES } from "@localdrop/protocol";
import { runtime } from "../config/runtime.js";
import {
  getDeviceId,
  getDeviceName,
  saveDeviceName
} from "../lib/device-id.js";
import { formatRoomCode } from "../lib/formatters.js";
import { PeerConnection } from "../services/peer-connection.js";
import {
  SignalingClient,
  createRoom
} from "../services/signaling-client.js";
import { TransferManager } from "../services/transfer-manager.js";

export const MAX_BROWSER_RECEIVE_BYTES = 512 * 1024 * 1024;

const SIGNAL_TYPES = new Set([
  MESSAGE_TYPES.SIGNAL_OFFER,
  MESSAGE_TYPES.SIGNAL_ANSWER,
  MESSAGE_TYPES.SIGNAL_ICE
]);

const initialSession = {
  status: "idle",
  roomId: null,
  expiresAt: null,
  peer: null,
  connectionState: "new",
  error: null
};

function transferKey(file) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function useLocalDrop() {
  const [session, setSession] = useState(initialSession);
  const [deviceName, setDeviceName] = useState(() => getDeviceName());
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [incomingOffer, setIncomingOffer] = useState(null);
  const [receivedFiles, setReceivedFiles] = useState([]);
  const [notice, setNotice] = useState(null);

  const localPeerId = useMemo(() => getDeviceId(), []);
  const localPeerRef = useRef({ id: localPeerId, name: deviceName });
  const signalingRef = useRef();
  const peerConnectionRef = useRef();
  const transferManagerRef = useRef();
  const remotePeerRef = useRef();
  const receivedFilesRef = useRef([]);

  useEffect(() => {
    receivedFilesRef.current = receivedFiles;
  }, [receivedFiles]);

  const upsertTransfer = useCallback((nextTransfer) => {
    setTransfers((current) => {
      const index = current.findIndex(
        (transfer) => transfer.transferId === nextTransfer.transferId
      );

      if (index === -1) {
        return [nextTransfer, ...current];
      }

      const copy = [...current];
      copy[index] = { ...copy[index], ...nextTransfer };
      return copy;
    });
  }, []);

  const disposePeer = useCallback(() => {
    transferManagerRef.current?.dispose();
    transferManagerRef.current = undefined;
    peerConnectionRef.current?.close();
    peerConnectionRef.current = undefined;
    remotePeerRef.current = undefined;
  }, []);

  const bindTransferChannel = useCallback(
    (channel) => {
      transferManagerRef.current?.dispose();
      const manager = new TransferManager(channel);
      transferManagerRef.current = manager;

      manager.addEventListener("incoming-offer", ({ detail }) => {
        setIncomingOffer(detail);
        setNotice(null);
      });
      manager.addEventListener("transfer-state", ({ detail }) => {
        upsertTransfer(detail);

        if (
          detail.direction === "receiving" &&
          ["complete", "cancelled", "rejected", "error"].includes(detail.status)
        ) {
          setIncomingOffer(null);
        }
      });
      manager.addEventListener("file-received", ({ detail }) => {
        setReceivedFiles((current) => [detail, ...current]);
      });
      manager.addEventListener("error", ({ detail }) => {
        setNotice(detail.message);
      });

      setSession((current) => ({
        ...current,
        status: "connected",
        connectionState: "connected",
        error: null
      }));
    },
    [upsertTransfer]
  );

  const connectToPeer = useCallback(
    async (remotePeer) => {
      if (
        remotePeerRef.current?.id === remotePeer.id &&
        peerConnectionRef.current
      ) {
        return;
      }

      disposePeer();
      remotePeerRef.current = remotePeer;
      setSession((current) => ({
        ...current,
        status: "connecting",
        peer: remotePeer,
        connectionState: "connecting",
        error: null
      }));

      const connection = new PeerConnection({
        localPeer: localPeerRef.current,
        sendSignal: (message) => signalingRef.current?.send(message)
      });
      peerConnectionRef.current = connection;

      connection.addEventListener("state", ({ detail }) => {
        setSession((current) => ({ ...current, connectionState: detail }));
      });
      connection.addEventListener("channel", ({ detail }) => {
        bindTransferChannel(detail);
      });
      connection.addEventListener("channel-close", () => {
        setSession((current) =>
          current.roomId
            ? { ...current, status: "connecting", connectionState: "disconnected" }
            : current
        );
      });
      connection.addEventListener("error", ({ detail }) => {
        setNotice(detail.message);
      });

      await connection.connect(remotePeer);
    },
    [bindTransferChannel, disposePeer]
  );

  const leaveRoom = useCallback(() => {
    const signaling = signalingRef.current;
    signalingRef.current = undefined;
    signaling?.close();
    disposePeer();
    setSession(initialSession);
    setSelectedFiles([]);
    setTransfers([]);
    setIncomingOffer(null);
    setNotice(null);
  }, [disposePeer]);

  const enterRoom = useCallback(
    (roomId, expiresAt, cleanDeviceName) => {
      const localPeer = { id: localPeerId, name: cleanDeviceName };
      localPeerRef.current = localPeer;
      setSession({
        status: "joining",
        roomId,
        expiresAt,
        peer: null,
        connectionState: "new",
        error: null
      });
      setSelectedFiles([]);
      setTransfers([]);
      setIncomingOffer(null);
      setNotice(null);

      const signaling = new SignalingClient({
        signalWsUrl: runtime.signalWsUrl,
        roomId
      });
      signalingRef.current = signaling;

      signaling.addEventListener("message", ({ detail: message }) => {
        if (message.type === MESSAGE_TYPES.ROOM_JOINED) {
          const [existingPeer] = message.payload.peers;
          setSession((current) => ({
            ...current,
            status: existingPeer ? "connecting" : "waiting",
            peer: existingPeer || null,
            error: null
          }));

          if (existingPeer) {
            void connectToPeer(existingPeer).catch((error) => {
              setNotice(error.message);
            });
          }
          return;
        }

        if (message.type === MESSAGE_TYPES.ROOM_PEER_JOINED) {
          void connectToPeer(message.payload.peer).catch((error) => {
            setNotice(error.message);
          });
          return;
        }

        if (message.type === MESSAGE_TYPES.ROOM_PEER_LEFT) {
          if (remotePeerRef.current?.id === message.payload.peerId) {
            disposePeer();
            setSession((current) => ({
              ...current,
              status: "waiting",
              peer: null,
              connectionState: "new"
            }));
            setNotice("The other device left. This room is still open.");
          }
          return;
        }

        if (SIGNAL_TYPES.has(message.type)) {
          void peerConnectionRef.current?.handleSignal(message).catch((error) => {
            setNotice(error.message);
          });
          return;
        }

        if (message.type === MESSAGE_TYPES.ERROR) {
          setNotice(message.payload.message);
        }
      });

      signaling.addEventListener("protocol-error", () => {
        setNotice("The signaling service returned an incompatible response.");
      });
      signaling.addEventListener("error", ({ detail }) => {
        setSession((current) => ({
          ...current,
          status: "error",
          error: detail.message
        }));
      });
      signaling.addEventListener("close", ({ detail }) => {
        if (signalingRef.current === signaling && detail.code !== 1000) {
          setSession((current) => ({
            ...current,
            status: "error",
            error: "The room connection closed unexpectedly."
          }));
        }
      });
      signaling.connect(localPeer);
    },
    [connectToPeer, disposePeer, localPeerId]
  );

  const createNewRoom = useCallback(async () => {
    const cleanName = saveDeviceName(deviceName);

    if (!cleanName) {
      setNotice("Give this device a name first.");
      return;
    }

    setSession({ ...initialSession, status: "creating" });
    setNotice(null);

    try {
      const room = await createRoom(runtime.signalHttpUrl);
      enterRoom(room.roomId, room.expiresAt, cleanName);
    } catch (error) {
      setSession({ ...initialSession, status: "error", error: error.message });
    }
  }, [deviceName, enterRoom]);

  const joinRoom = useCallback(
    (roomCode) => {
      const roomId = formatRoomCode(roomCode);
      const cleanName = saveDeviceName(deviceName);

      if (!cleanName) {
        setNotice("Give this device a name first.");
        return;
      }

      if (roomId.length !== 10) {
        setNotice("Enter the complete 10-character room code.");
        return;
      }

      enterRoom(roomId, null, cleanName);
    },
    [deviceName, enterRoom]
  );

  const addFiles = useCallback((fileList) => {
    const incoming = Array.from(fileList);

    setSelectedFiles((current) => {
      const known = new Set(current.map(transferKey));
      const additions = incoming.filter((file) => !known.has(transferKey(file)));
      const combined = [...current, ...additions].slice(0, 100);

      if (current.length + additions.length > 100) {
        setNotice("LocalDrop can send up to 100 files at a time.");
      } else {
        setNotice(null);
      }

      return combined;
    });
  }, []);

  const removeFile = useCallback((fileToRemove) => {
    const key = transferKey(fileToRemove);
    setSelectedFiles((current) =>
      current.filter((file) => transferKey(file) !== key)
    );
  }, []);

  const sendSelectedFiles = useCallback(() => {
    try {
      transferManagerRef.current?.offerFiles(selectedFiles);
      setSelectedFiles([]);
      setNotice(null);
    } catch (error) {
      setNotice(error.message);
    }
  }, [selectedFiles]);

  const acceptIncoming = useCallback(
    async ({ saveToFolder = false } = {}) => {
      if (!incomingOffer || !transferManagerRef.current) {
        return;
      }

      if (
        !saveToFolder &&
        incomingOffer.totalBytes > MAX_BROWSER_RECEIVE_BYTES
      ) {
        setNotice("Choose a folder for transfers larger than 512 MB.");
        return;
      }

      let directoryHandle = null;

      if (saveToFolder) {
        try {
          directoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        } catch (error) {
          if (error.name !== "AbortError") {
            setNotice("LocalDrop could not open that folder.");
          }
          return;
        }
      }

      try {
        transferManagerRef.current.acceptIncoming({ directoryHandle });
        setIncomingOffer(null);
        setNotice(null);
      } catch (error) {
        setNotice(error.message);
      }
    },
    [incomingOffer]
  );

  const rejectIncoming = useCallback(() => {
    transferManagerRef.current?.rejectIncoming();
    setIncomingOffer(null);
  }, []);

  const cancelTransfer = useCallback((transferId) => {
    transferManagerRef.current?.cancel(transferId);
  }, []);

  const removeReceivedFile = useCallback((fileId) => {
    setReceivedFiles((current) => {
      const file = current.find((item) => item.fileId === fileId);

      if (file?.url) {
        URL.revokeObjectURL(file.url);
      }

      return current.filter((item) => item.fileId !== fileId);
    });
  }, []);

  useEffect(() => {
    return () => {
      const signaling = signalingRef.current;
      signalingRef.current = undefined;
      signaling?.close();
      transferManagerRef.current?.dispose();
      peerConnectionRef.current?.close();

      for (const file of receivedFilesRef.current) {
        if (file.url) {
          URL.revokeObjectURL(file.url);
        }
      }
    };
  }, []);

  return {
    session,
    deviceName,
    setDeviceName,
    selectedFiles,
    transfers,
    incomingOffer,
    receivedFiles,
    notice,
    canSaveToFolder: "showDirectoryPicker" in window,
    createNewRoom,
    joinRoom,
    leaveRoom,
    addFiles,
    removeFile,
    sendSelectedFiles,
    acceptIncoming,
    rejectIncoming,
    cancelTransfer,
    removeReceivedFile,
    clearNotice: () => setNotice(null)
  };
}
