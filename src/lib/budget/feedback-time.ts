const UTC_PLUS_3_30_MS = 210 * 60 * 1000;

export function formatFeedbackTimestamp(value: unknown): string {
  const instant =
    value instanceof Date
      ? value
      : typeof value === "string"
        ? new Date(value)
        : null;
  if (!instant || !Number.isFinite(instant.getTime())) {
    throw new TypeError("Invalid feedback timestamp");
  }

  const shifted = new Date(instant.getTime() + UTC_PLUS_3_30_MS);
  const date = [
    shifted.getUTCFullYear(),
    String(shifted.getUTCMonth() + 1).padStart(2, "0"),
    String(shifted.getUTCDate()).padStart(2, "0"),
  ].join("-");
  const time = [
    String(shifted.getUTCHours()).padStart(2, "0"),
    String(shifted.getUTCMinutes()).padStart(2, "0"),
    String(shifted.getUTCSeconds()).padStart(2, "0"),
  ].join(":");

  return `${date} ${time}`;
}
