import { useRef, useState } from "react";
import { FileText, Plus, Send, Trash2, UploadCloud } from "lucide-react";
import { formatBytes, formatFileCount } from "../../lib/formatters.js";

export function FileDropzone({
  selectedFiles,
  onAddFiles,
  onRemoveFile,
  onSend
}) {
  const inputRef = useRef();
  const [dragActive, setDragActive] = useState(false);
  const totalBytes = selectedFiles.reduce((total, file) => total + file.size, 0);

  function chooseFiles(event) {
    onAddFiles(event.target.files);
    event.target.value = "";
  }

  function dropFiles(event) {
    event.preventDefault();
    setDragActive(false);
    onAddFiles(event.dataTransfer.files);
  }

  return (
    <section className="send-panel" aria-labelledby="send-title">
      <div className="panel-heading-row">
        <div>
          <p className="section-kicker">Direct transfer</p>
          <h2 id="send-title">What are we moving?</h2>
        </div>
        {selectedFiles.length > 0 && (
          <button className="text-button" type="button" onClick={() => inputRef.current?.click()}>
            <Plus size={16} /> Add more
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        multiple
        onChange={chooseFiles}
        data-testid="file-input"
      />

      {selectedFiles.length === 0 ? (
        <button
          className={`dropzone ${dragActive ? "is-dragging" : ""}`}
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragEnter={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragActive(false)}
          onDrop={dropFiles}
        >
          <span className="drop-icon"><UploadCloud size={29} /></span>
          <strong>Drop files here</strong>
          <span>or tap to choose from this device</span>
          <small>Up to 100 files · original quality</small>
        </button>
      ) : (
        <>
          <div
            className="file-list"
            onDragOver={(event) => event.preventDefault()}
            onDrop={dropFiles}
          >
            {selectedFiles.map((file) => (
              <article className="file-row" key={`${file.name}:${file.size}:${file.lastModified}`}>
                <span className="file-icon"><FileText size={19} /></span>
                <div className="file-meta">
                  <strong title={file.name}>{file.name}</strong>
                  <span>{formatBytes(file.size)}</span>
                </div>
                <button
                  className="icon-button subtle"
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onRemoveFile(file)}
                >
                  <Trash2 size={17} />
                </button>
              </article>
            ))}
          </div>

          <div className="send-summary">
            <div>
              <strong>{formatFileCount(selectedFiles.length)}</strong>
              <span>{formatBytes(totalBytes)} total</span>
            </div>
            <button className="button button-primary" type="button" onClick={onSend} data-testid="send-files">
              Send now <Send size={17} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
