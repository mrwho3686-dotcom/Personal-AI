export function validMessages(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 20 &&
    value.every(
      (message) =>
        message &&
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.trim().length > 0 &&
        message.content.length <= 10_000,
    ) &&
    value[value.length - 1].role === "user"
  );
}

export function normalizeDeviceContext(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const text = (input, max) => typeof input === "string" ? input.slice(0, max) : "";
  return {
    localDateTime: text(value.localDateTime, 80),
    timeZone: text(value.timeZone, 80),
    device: text(value.device, 120),
    nativeAndroid: value.nativeAndroid === true,
    accessibilityEnabled: value.accessibilityEnabled === true,
  };
}
