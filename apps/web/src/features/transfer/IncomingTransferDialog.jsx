import { useEffect, useRef } from "react";
import { ArrowDownToLine, FolderOpen, Inbox, X } from "lucide-react";
import { formatBytes, formatFileCount } from "../../lib/formatters.js";
import { MAX_BROWSER_RECEIVE_BYTES } from "../../hooks/use-localdrop.js";

export function IncomingTransferDialog({
  offer,
  peerName,
  canSaveToFolder,
  onAccept,
  onReject
}) {
  const closeButtonRef = useRef();

  useEffect(() => {
    if (!offer) {
      return undefined;
    }

    closeButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onReject();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [offer, onReject]);

  if (!offer) {
    return null;
  }

  const fitsInBrowser = offer.totalBytes <= MAX_BROWSER_RECEIVE_BYTES;

  return (
    <div className="dialog-backdrop">
      <section className="incoming-dialog" role="dialog" aria-modal="true" aria-labelledby="incoming-title">
        <button ref={closeButtonRef} className="icon-button dialog-close" type="button" onClick={onReject} aria-label="Decline transfer">
          <X size={18} />
        </button>
        <span className="incoming-icon"><Inbox size={29} /></span>
        <p className="section-kicker">Incoming from {peerName || "nearby device"}</p>
        <h2 id="incoming-title">Files are waiting for you</h2>
        <p className="dialog-summary">
          {formatFileCount(offer.files.length)} · {formatBytes(offer.totalBytes)}
        </p>

        <div className="offer-files">
          {offer.files.slice(0, 4).map((file) => (
            <div key={file.fileId}>
              <span>{file.name}</span>
              <small>{formatBytes(file.size)}</small>
            </div>
          ))}
          {offer.files.length > 4 && <p>+ {offer.files.length - 4} more files</p>}
        </div>

        <div className="dialog-actions">
          {canSaveToFolder && (
            <button className="button button-primary button-wide" type="button" onClick={() => onAccept({ saveToFolder: true })}>
              <FolderOpen size={18} /> Choose folder & receive
            </button>
          )}
          <button
            className="button button-secondary button-wide"
            type="button"
            onClick={() => onAccept({ saveToFolder: false })}
            disabled={!fitsInBrowser}
          >
            <ArrowDownToLine size={18} /> Receive in browser
          </button>
          {!fitsInBrowser && (
            <small className="dialog-note">Transfers over 512 MB need a folder so they can stream directly to disk.</small>
          )}
          <button className="text-button decline-button" type="button" onClick={onReject}>Decline</button>
        </div>
      </section>
    </div>
  );
}
