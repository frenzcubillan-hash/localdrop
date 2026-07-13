import { useMemo, useState } from "react";
import {
  ArrowRight,
  Cable,
  Laptop,
  LockKeyhole,
  Radio,
  ShieldCheck
} from "lucide-react";
import { formatRoomCode } from "../../lib/formatters.js";

export function StartPanel({
  deviceName,
  onDeviceNameChange,
  onCreateRoom,
  onJoinRoom,
  session,
  notice
}) {
  const suggestedCode = useMemo(() => {
    const query = new URLSearchParams(window.location.search);
    return formatRoomCode(query.get("room") || "");
  }, []);
  const [roomCode, setRoomCode] = useState(suggestedCode);
  const busy = ["creating", "joining"].includes(session.status);

  function submitJoin(event) {
    event.preventDefault();
    onJoinRoom(roomCode);
  }

  return (
    <main className="start-page">
      <section className="hero-copy" aria-labelledby="page-title">
        <p className="eyebrow">
          <Radio size={14} aria-hidden="true" /> Local-first file sharing
        </p>
        <h1 id="page-title">
          Move files.
          <span>Leave no trace.</span>
        </h1>
        <p className="hero-lede">
          Send photos, videos, and documents straight to a nearby device. No
          account, no upload queue, no cloud copy left behind.
        </p>

        <div className="trust-row" aria-label="LocalDrop privacy promises">
          <span><Cable size={17} /> Direct connection</span>
          <span><LockKeyhole size={17} /> Encrypted in transit</span>
          <span><ShieldCheck size={17} /> Nothing stored</span>
        </div>
      </section>

      <section className="pairing-card" aria-labelledby="pairing-title">
        <div className="card-heading">
          <span className="device-orb"><Laptop size={22} /></span>
          <div>
            <p className="section-kicker">This device</p>
            <h2 id="pairing-title">Ready to connect</h2>
          </div>
        </div>

        <label className="field-label" htmlFor="device-name">Device name</label>
        <input
          className="text-field"
          id="device-name"
          value={deviceName}
          maxLength={48}
          onChange={(event) => onDeviceNameChange(event.target.value)}
          autoComplete="off"
        />

        <button
          className="button button-primary button-wide"
          type="button"
          onClick={onCreateRoom}
          disabled={busy || !deviceName.trim()}
          data-testid="create-room"
        >
          {session.status === "creating" ? "Opening room…" : "Create a drop"}
          <ArrowRight size={18} />
        </button>

        <div className="choice-divider"><span>or join a nearby device</span></div>

        <form className="join-form" onSubmit={submitJoin}>
          <label className="field-label" htmlFor="room-code">Room code</label>
          <div className="join-row">
            <input
              className="text-field room-input"
              id="room-code"
              value={roomCode}
              placeholder="7KPX4W9M2D"
              maxLength={10}
              onChange={(event) => setRoomCode(formatRoomCode(event.target.value))}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck="false"
              data-testid="room-code"
            />
            <button
              className="button button-secondary"
              type="submit"
              disabled={busy || roomCode.length !== 10 || !deviceName.trim()}
              data-testid="join-room"
            >
              {session.status === "joining" ? "Joining…" : "Join"}
            </button>
          </div>
        </form>

        {(notice || session.error) && (
          <p className="inline-alert" role="alert">{notice || session.error}</p>
        )}
      </section>

      <section className="how-strip" id="how-it-works" aria-label="How LocalDrop works">
        <article><b>01</b><span>Open one short-lived room</span></article>
        <article><b>02</b><span>Connect two nearby browsers</span></article>
        <article><b>03</b><span>Transfer directly, then disappear</span></article>
      </section>
    </main>
  );
}
