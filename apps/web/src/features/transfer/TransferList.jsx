import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Download,
  FileCheck2,
  X
} from "lucide-react";
import {
  formatBytes,
  formatFileCount,
  transferPercent
} from "../../lib/formatters.js";

const statusLabels = {
  waiting: "Waiting for approval",
  transferring: "Transferring",
  verifying: "Verifying",
  complete: "Complete",
  rejected: "Declined",
  cancelled: "Cancelled",
  error: "Transfer failed"
};

const activeStatuses = new Set(["waiting", "transferring", "verifying"]);

export function TransferList({
  transfers,
  receivedFiles,
  onCancel,
  onRemoveReceived
}) {
  return (
    <aside className="activity-panel" aria-labelledby="activity-title">
      <div className="panel-heading-row compact">
        <div>
          <p className="section-kicker">Live activity</p>
          <h2 id="activity-title">Transfers</h2>
        </div>
        <span className="activity-count">{transfers.length}</span>
      </div>

      <div className="activity-list" aria-live="polite">
        {transfers.length === 0 ? (
          <div className="empty-activity">
            <span><ArrowUpFromLine size={22} /></span>
            <p>Your transfers will appear here.</p>
          </div>
        ) : (
          transfers.map((transfer) => {
            const percent = transferPercent(transfer);
            const DirectionIcon = transfer.direction === "sending"
              ? ArrowUpFromLine
              : ArrowDownToLine;

            return (
              <article className="transfer-card" key={transfer.transferId}>
                <div className="transfer-topline">
                  <span className={`direction-icon ${transfer.direction}`}>
                    <DirectionIcon size={16} />
                  </span>
                  <div>
                    <strong>{transfer.direction === "sending" ? "Sending" : "Receiving"}</strong>
                    <span>{formatFileCount(transfer.fileCount)} · {formatBytes(transfer.totalBytes)}</span>
                  </div>
                  {activeStatuses.has(transfer.status) && (
                    <button
                      className="icon-button subtle"
                      type="button"
                      aria-label="Cancel transfer"
                      onClick={() => onCancel(transfer.transferId)}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                <div className="progress-track" aria-label={`${percent}% complete`}>
                  <span style={{ width: `${percent}%` }} />
                </div>
                <div className="transfer-status">
                  <span>{statusLabels[transfer.status] || transfer.status}</span>
                  <b>{percent}%</b>
                </div>
                {transfer.currentFileName && (
                  <p className="current-file" title={transfer.currentFileName}>{transfer.currentFileName}</p>
                )}
                {transfer.reason && <p className="transfer-error">{transfer.reason}</p>}
              </article>
            );
          })
        )}
      </div>

      {receivedFiles.length > 0 && (
        <section className="received-section" aria-labelledby="received-title">
          <h3 id="received-title"><FileCheck2 size={17} /> Received</h3>
          {receivedFiles.map((file) => (
            <article className="received-row" key={file.fileId}>
              <span className="verified-mark"><Check size={14} /></span>
              <div>
                <strong title={file.name}>{file.name}</strong>
                <span>{formatBytes(file.size)} · verified</span>
              </div>
              {file.url ? (
                <a
                  className="icon-button"
                  href={file.url}
                  download={file.name}
                  aria-label={`Download ${file.name}`}
                >
                  <Download size={17} />
                </a>
              ) : (
                <button
                  className="icon-button subtle"
                  type="button"
                  aria-label={`Dismiss ${file.name}`}
                  onClick={() => onRemoveReceived(file.fileId)}
                >
                  <X size={16} />
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </aside>
  );
}
