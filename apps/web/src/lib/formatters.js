export function formatBytes(value) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB", "TB"];
  const unitIndex = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1
  );
  const amount = value / 1024 ** unitIndex;
  const digits = unitIndex === 0 || amount >= 10 ? 0 : 1;

  return `${amount.toFixed(digits)} ${units[unitIndex]}`;
}

export function formatFileCount(count) {
  return `${count} ${count === 1 ? "file" : "files"}`;
}

export function formatRoomCode(value = "") {
  return value
    .toUpperCase()
    .replace(/[^2-9A-HJ-NP-Z]/g, "")
    .slice(0, 10);
}

export function transferPercent(transfer) {
  if (!transfer?.totalBytes) {
    return transfer?.status === "complete" ? 100 : 0;
  }

  return Math.min(
    100,
    Math.round((transfer.transferredBytes / transfer.totalBytes) * 100)
  );
}
