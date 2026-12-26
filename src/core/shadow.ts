// One explicit CSS outer shadow. Leave multiple shadows, CSS variables and
// unsupported color spaces unmeasured. Store CSS values usable in a fix.
export function shadowValue(raw: unknown) {
  if (raw === "none") return raw;
  if (typeof raw !== "string" || raw.length > 180) return;
  const value = raw.replace(
    /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\) (.+)$/,
    (_, r, g, b, a = "1", lengths) => {
      const channels = [+r, +g, +b, Math.round(+a * 255)];
      if (!channels.every((n) => Number.isInteger(n) && n >= 0 && n <= 255))
        return "";
      return (
        lengths +
        " #" +
        channels.map((n) => n.toString(16).padStart(2, "0")).join("")
      );
    },
  );
  const match =
    /^(-?\d+(?:\.\d+)?)px (-?\d+(?:\.\d+)?)px (\d+(?:\.\d+)?)px (-?\d+(?:\.\d+)?)px (#[\da-f]{6}(?:[\da-f]{2})?)$/i.exec(
      value,
    );
  if (!match) return;
  const color = match[5].toLowerCase();
  if (color.length === 9 && color.endsWith("00")) return "none";
  return (
    match
      .slice(1, 5)
      .map((n) => Number(n) + "px")
      .join(" ") +
    " " +
    (color.length === 9 && color.endsWith("ff") ? color.slice(0, 7) : color)
  );
}
