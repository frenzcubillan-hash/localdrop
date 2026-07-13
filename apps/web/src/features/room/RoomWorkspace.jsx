import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Laptop,
  Link2,
  LoaderCircle,
  LogOut,
  Radio,
  ShieldCheck,
  Wifi
} from "lucide-react";
import { FileDropzone } from "../transfer/FileDropzone.jsx";
import { IncomingTransferDialog } from "../transfer/IncomingTransferDialog.jsx";
import { TransferList } from "../transfer/TransferList.jsx";

function connectionCopy(session) {
  if (session.status === "connected") {
    return {
      label: `Connected to ${session.peer?.name || "nearby device"}`,
      detail: "Direct encrypted channel ready",
      tone: "connected",
      Icon: Wifi
    };
  }

  if (session.status === "connecting") {
    return {
      label: `Connecting to ${session.peer?.name || "nearby device"}`,
      detail: "Establishing a direct route",
      tone: "connecting",
      Icon: LoaderCircle
    };
  }

  if (session.status === "error") {
    return {
      label: "Room connection interrupted",
      detail: session.error || "Reconnect by opening a new room",
      tone: "error",
      Icon: Radio
    };
  }

  return {
    label: "Waiting for another device",
    detail: "Keep this page open",
    tone: "waiting",
    Icon: Radio
  };
}

export function RoomWorkspace({ localDrop }) {
  const {
    session,
    selectedFiles,
    transfers,
    incomingOffer,
    receivedFiles,
    notice,
    canSaveToFolder,
    leaveRoom,
    addFiles,
    removeFile,
    sendSelectedFiles,
    acceptIncoming,
    rejectIncoming,
    cancelTransfer,
    removeReceivedFile
  } = localDrop;
  const [copied, setCopied] = useState(false);
  const connection = connectionCopy(session);
  const ConnectionIcon = connection.Icon;
  const shareUrl = useMemo(() => {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("room", session.roomId);
    return url.toString();
  }, [session.roomId]);

  async function copyRoom() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <main className="room-page">
      <section className="room-topbar">
        <div className={`connection-pill ${connection.tone}`} data-testid="connection-status">
          <span><ConnectionIcon size={18} /></span>
          <div><strong>{connection.label}</strong><small>{connection.detail}</small></div>
        </div>

        <div className="room-share">
          <span className="room-label">Room</span>
          <strong className="room-code" data-testid="active-room-code">{session.roomId}</strong>
          <button className="icon-button" type="button" onClick={copyRoom} aria-label="Copy room link">
            {copied ? <Check size={17} /> : <Copy size={17} />}
          </button>
        </div>

        <button className="button button-quiet" type="button" onClick={leaveRoom}>
          <LogOut size={17} /> Leave room
        </button>
      </section>

      {notice && <p className="room-alert" role="status">{notice}</p>}

      {session.status === "connected" ? (
        <div className="workspace-grid">
          <FileDropzone
            selectedFiles={selectedFiles}
            onAddFiles={addFiles}
            onRemoveFile={removeFile}
            onSend={sendSelectedFiles}
          />
          <TransferList
            transfers={transfers}
            receivedFiles={receivedFiles}
            onCancel={cancelTransfer}
            onRemoveReceived={removeReceivedFile}
          />
        </div>
      ) : (
        <section className="waiting-stage">
          <div className={`radar ${session.status === "connecting" ? "is-connecting" : ""}`} aria-hidden="true">
            <span className="radar-ring ring-one" />
            <span className="radar-ring ring-two" />
            <span className="radar-core"><Laptop size={31} /></span>
            {session.status === "connecting" && <span className="peer-dot"><Wifi size={17} /></span>}
          </div>

          <p className="section-kicker">
            {session.status === "connecting" ? "Peer found" : "Your room is live"}
          </p>
          <h1>{session.status === "connecting" ? "Securing the direct route…" : "Bring the other device in."}</h1>
          <p>
            {session.status === "connecting"
              ? `LocalDrop is connecting to ${session.peer?.name || "the nearby device"}.`
              : "Open LocalDrop there and enter this private room code."}
          </p>

          <button className="room-code-card" type="button" onClick={copyRoom}>
            <span>{session.roomId}</span>
            <small>{copied ? "Link copied" : "Tap to copy invite link"}</small>
            <Link2 size={18} />
          </button>

          <div className="waiting-trust">
            <span><ShieldCheck size={17} /> File bytes bypass the server</span>
            <span><Radio size={17} /> Same-network mode</span>
          </div>
        </section>
      )}

      <IncomingTransferDialog
        offer={incomingOffer}
        peerName={session.peer?.name}
        canSaveToFolder={canSaveToFolder}
        onAccept={acceptIncoming}
        onReject={rejectIncoming}
      />
    </main>
  );
}
