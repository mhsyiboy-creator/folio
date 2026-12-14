import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, m } from "motion/react";

const CLOCK_DIGIT_DURATION_MS = 1250;
const CLOCK_DIGIT_BLUR_PX = 13;
const CLOCK_DIGIT_DISTANCE = "0%";
const CLOCK_DIGIT_EASING = [0.22, 1, 0.36, 1] as const;
const TEHRAN_TIME_ZONE = "Asia/Tehran";
const TIME_API_URL =
  "https://timeapi.io/api/Time/current/zone?timeZone=Asia/Tehran";
const CLOCK_DIGIT_DURATION_SECONDS = CLOCK_DIGIT_DURATION_MS / 1000;
let timeRequest: Promise<number | null> | null = null;

const tehranFormatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: TEHRAN_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function timezoneOffsetAt(epoch: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TEHRAN_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(epoch));
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, Number(value)]),
  );
  const representedAsUtc = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    values.second,
  );
  return representedAsUtc - Math.floor(epoch / 1000) * 1000;
}

function serverEpochFromResponse(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const dateTime = (value as { dateTime?: unknown }).dateTime;
  if (typeof dateTime !== "string") return null;

  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(dateTime)) {
    const parsed = Date.parse(dateTime);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const match = dateTime.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/,
  );
  if (!match) return null;

  const [, year, month, day, hour, minute, second, fraction = ""] = match;
  const milliseconds = Number(`0.${fraction}`) * 1000;
  const wallTimeAsUtc = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    milliseconds,
  );
  return wallTimeAsUtc - timezoneOffsetAt(wallTimeAsUtc);
}

function AnimatedDigit({ value }: { value: string }) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-grid overflow-visible align-baseline"
      style={{
        width: "0.68em",
        textAlign: "center",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <AnimatePresence initial={false} mode="sync">
        <m.span
          key={value}
          className="col-start-1 row-start-1"
          initial={{
            opacity: 0,
            filter: `blur(${CLOCK_DIGIT_BLUR_PX}px)`,
            y: CLOCK_DIGIT_DISTANCE,
          }}
          animate={{ opacity: 1, filter: "blur(0px)", y: CLOCK_DIGIT_DISTANCE }}
          exit={{
            opacity: 0,
            filter: `blur(${CLOCK_DIGIT_BLUR_PX}px)`,
            y: CLOCK_DIGIT_DISTANCE,
            position: "absolute",
          }}
          transition={{
            duration: CLOCK_DIGIT_DURATION_SECONDS,
            ease: CLOCK_DIGIT_EASING,
          }}
        >
          {value}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

function AnimatedDigits({ value }: { value: string }) {
  return (
    <span dir="ltr" className="inline-flex whitespace-nowrap">
      {Array.from(value, (digit, index) => (
        <AnimatedDigit key={`${index}-${value.length}`} value={digit} />
      ))}
    </span>
  );
}

function AnimatedWord({ value }: { value: string }) {
  return (
    <span className="relative inline-grid align-baseline">
      <AnimatePresence initial={false} mode="sync">
        <m.span
          key={value}
          className="col-start-1 row-start-1 whitespace-nowrap"
          initial={{ opacity: 0, filter: `blur(${CLOCK_DIGIT_BLUR_PX}px)` }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, filter: `blur(${CLOCK_DIGIT_BLUR_PX}px)` }}
          transition={{
            duration: CLOCK_DIGIT_DURATION_SECONDS,
            ease: CLOCK_DIGIT_EASING,
          }}
        >
          {value}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

export function TehranClock() {
  const [now, setNow] = useState(0);
  const [clockOffset, setClockOffset] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const update = () => setNow(Date.now());
    update();
    setReady(true);
    const interval = window.setInterval(update, 250);
    timeRequest ??= fetch(TIME_API_URL)
      .then((response) => {
        if (!response.ok) throw new Error("Time service unavailable");
        return response.json() as Promise<unknown>;
      })
      .then(serverEpochFromResponse)
      .catch(() => null);

    void timeRequest.then((serverEpoch) => {
      if (active && serverEpoch !== null) setClockOffset(serverEpoch - Date.now());
    });

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const timestamp = now + clockOffset;
  const parts = useMemo(
    () => (ready ? tehranFormatter.formatToParts(new Date(timestamp)) : []),
    [ready, timestamp],
  );
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  if (!ready) {
    return <span className="block min-h-[1.25rem]" aria-hidden="true" />;
  }

  const weekday = value("weekday");
  const day = value("day");
  const month = value("month");
  const year = value("year");
  const hour = value("hour");
  const minute = value("minute");
  const second = value("second");
  const accessibleDate = `${weekday} ${day} ${month} ${year} ${hour}:${minute}:${second}`;

  return (
    <time
      dateTime={new Date(timestamp).toISOString()}
      aria-label={accessibleDate}
      className="mt-0.5 block whitespace-nowrap text-[0.68rem] leading-5 text-faint tabular-nums sm:text-xs"
    >
      <AnimatedWord value={weekday} /> <AnimatedDigits value={day} />{" "}
      <AnimatedWord value={month} /> <AnimatedDigits value={year} />{" "}
      <span dir="ltr" className="inline-flex items-baseline whitespace-nowrap">
        <AnimatedDigits value={hour} />:<AnimatedDigits value={minute} />:
        <AnimatedDigits value={second} />
      </span>
    </time>
  );
}
