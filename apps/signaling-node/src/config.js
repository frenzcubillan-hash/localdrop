function parsePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(environment = process.env) {
  return {
    port: parsePositiveInteger(environment.PORT, 8787),
    allowedOrigins: (
      environment.CLIENT_ORIGIN ||
      "http://localhost:5173,http://127.0.0.1:5173"
    )
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    roomTtlMs: parsePositiveInteger(environment.ROOM_TTL_MS, 15 * 60 * 1000)
  };
}
