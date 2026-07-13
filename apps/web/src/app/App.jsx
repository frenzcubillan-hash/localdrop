import { Radio, ShieldCheck } from "lucide-react";
import { StartPanel } from "../features/pairing/StartPanel.jsx";
import { RoomWorkspace } from "../features/room/RoomWorkspace.jsx";
import { useLocalDrop } from "../hooks/use-localdrop.js";

export function App() {
  const localDrop = useLocalDrop();
  const roomActive = Boolean(localDrop.session.roomId);

  return (
    <div className="app-shell">
      <header className="site-header">
        <button
          className="brand"
          type="button"
          onClick={roomActive ? localDrop.leaveRoom : undefined}
          aria-label="LocalDrop home"
        >
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <span>LocalDrop</span>
        </button>

        <div className="header-meta">
          <span className="lan-badge"><Radio size={14} /> LAN mode</span>
          {!roomActive && <a href="#how-it-works">How it works</a>}
        </div>
      </header>

      {roomActive ? (
        <RoomWorkspace localDrop={localDrop} />
      ) : (
        <StartPanel
          deviceName={localDrop.deviceName}
          onDeviceNameChange={localDrop.setDeviceName}
          onCreateRoom={localDrop.createNewRoom}
          onJoinRoom={localDrop.joinRoom}
          session={localDrop.session}
          notice={localDrop.notice}
        />
      )}

      <footer className="site-footer">
        <span><ShieldCheck size={15} /> Peer-to-peer by design</span>
        <span>Files never touch LocalDrop servers.</span>
      </footer>
    </div>
  );
}
