const DEVICE_ID_KEY = "localdrop.device-id";
const DEVICE_NAME_KEY = "localdrop.device-name";

export function getDeviceId() {
  const existing = window.sessionStorage.getItem(DEVICE_ID_KEY);

  if (existing) {
    return existing;
  }

  const deviceId = window.crypto.randomUUID();
  window.sessionStorage.setItem(DEVICE_ID_KEY, deviceId);
  return deviceId;
}

function inferredDeviceName() {
  const platform = navigator.userAgentData?.platform || navigator.platform || "";
  const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad/i.test(navigator.userAgent);

  if (mobile) {
    return /iPhone|iPad|iOS/i.test(platform + navigator.userAgent)
      ? "My iPhone"
      : "My phone";
  }

  if (/Mac/i.test(platform)) {
    return "My Mac";
  }

  if (/Win/i.test(platform)) {
    return "My Windows PC";
  }

  if (/Linux/i.test(platform)) {
    return "My Linux device";
  }

  return "My device";
}

export function getDeviceName() {
  return window.localStorage.getItem(DEVICE_NAME_KEY) || inferredDeviceName();
}

export function saveDeviceName(name) {
  const cleanName = name.trim().slice(0, 48);

  if (cleanName) {
    window.localStorage.setItem(DEVICE_NAME_KEY, cleanName);
  }

  return cleanName;
}
