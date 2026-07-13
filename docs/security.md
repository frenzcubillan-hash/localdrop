# Security and privacy model

## What the signaling service can see

The signaling layer necessarily sees the room code, ephemeral peer ID, user-chosen device name, source IP address, and WebRTC negotiation data such as SDP and ICE candidates. It does not receive file offers, filenames, MIME types, hashes, chunks, or completed files; those messages exist only inside the encrypted WebRTC data channel.

## Transfer protection

- WebRTC data channels use DTLS/SCTP encryption in transit.
- The receiver must approve every transfer before any file chunk is sent.
- Each file is incrementally hashed with SHA-256 on both devices and exposed only after the digests and declared byte count match.
- The receiver rejects chunks larger than the protocol limit and metadata outside bounded file-count, name, and size limits.
- Large supported-browser transfers stream to a user-selected folder instead of accumulating in page memory.

## Room protection

- Room codes contain about 50 bits of entropy and exclude ambiguous characters.
- A room accepts at most two peers.
- Room state is volatile and expires after inactivity.
- The Node adapter restricts browser origins; the Worker accepts its own origin plus one configured frontend origin.
- Production deployments should apply provider-level request rate limits to room creation and failed joins.

## Deliberate limitations

LocalDrop does not configure TURN in same-network mode. If a network blocks peer-to-peer traffic or isolates clients, the connection fails visibly instead of relaying file contents through a third party.

Device names are convenience labels, not authenticated identities. Users should verify the expected nearby device and review every incoming file offer before accepting it.
