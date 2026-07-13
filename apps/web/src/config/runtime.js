const defaultOrigin = typeof window === "undefined" ? "" : window.location.origin;

export const runtime = Object.freeze({
  signalHttpUrl: import.meta.env.VITE_SIGNAL_HTTP_URL || defaultOrigin,
  signalWsUrl:
    import.meta.env.VITE_SIGNAL_WS_URL ||
    defaultOrigin.replace(/^http/, "ws")
});
