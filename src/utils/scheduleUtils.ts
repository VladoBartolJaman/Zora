import type { AlarmSchedule, DayCode } from "../types";
import { DAY_LABELS } from "../data/presets";

export function formatTimeHHMM(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export function formatTimeHHMMSS(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  const s = String(date.getSeconds()).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatDaysSummary(days: DayCode[]): string {
  if (days.length === 0) return "Jednokratno";
  if (days.length === 7) return "Svaki dan";
  const sorted = [...days].sort((a, b) => a - b);
  if (
    sorted.length === 5 &&
    sorted.every((d, i) => d === [1, 2, 3, 4, 5][i])
  ) {
    return "Radni dani (Pon–Pet)";
  }
  if (sorted.length === 2 && sorted[0] === 0 && sorted[1] === 6) {
    return "Vikend (Sub–Ned)";
  }
  return DAY_LABELS.filter((d) => days.includes(d.code))
    .map((d) => d.short)
    .join(" · ");
}

export function getFailSafeTimeLabel(timeHHMM: string, offsetSeconds: number): string {
  const [hStr, mStr] = timeHHMM.split(":");
  const totalSec = Number(hStr) * 3600 + Number(mStr) * 60 + offsetSeconds;
  const norm = ((totalSec % 86400) + 86400) % 86400;
  const h = String(Math.floor(norm / 3600)).padStart(2, "0");
  const m = String(Math.floor((norm % 3600) / 60)).padStart(2, "0");
  const s = String(norm % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export interface NextAlarmInfo {
  schedule: AlarmSchedule;
  targetDate: Date;
  countdownText: string;
  dayLabel: string;
  failSafeTime: string;
}

export function getNextScheduledAlarm(
  schedules: AlarmSchedule[],
  now: Date
): NextAlarmInfo | null {
  const enabled = schedules.filter((s) => s.enabled);
  if (enabled.length === 0) return null;

  let best: { schedule: AlarmSchedule; targetDate: Date } | null = null;

  for (const sched of enabled) {
    const [hours, minutes] = sched.time.split(":").map(Number);
    if (Number.isNaN(hours) || Number.isNaN(minutes)) continue;

    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const candidate = new Date(now);
      candidate.setDate(now.getDate() + dayOffset);
      candidate.setHours(hours, minutes, 0, 0);

      if (candidate.getTime() <= now.getTime()) continue;

      const dayCode = candidate.getDay() as DayCode;
      if (sched.days.length === 0 || sched.days.includes(dayCode)) {
        if (!best || candidate.getTime() < best.targetDate.getTime()) {
          best = { schedule: sched, targetDate: candidate };
        }
        break;
      }
    }
  }

  if (!best) return null;

  const diffMs = best.targetDate.getTime() - now.getTime();
  const totalMins = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;

  let countdownText = "";
  if (days > 0) {
    countdownText = `za ${days} d ${hours} h`;
  } else if (hours > 0) {
    countdownText = `za ${hours} h ${mins} min`;
  } else {
    countdownText = `za ${mins} min`;
  }

  const isToday = best.targetDate.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow = best.targetDate.toDateString() === tomorrow.toDateString();

  const dayMeta = DAY_LABELS.find(
    (d) => d.code === (best!.targetDate.getDay() as DayCode)
  );
  const dayLabel = isToday
    ? "Danas"
    : isTomorrow
      ? "Sutra"
      : dayMeta?.full ?? "";

  return {
    schedule: best.schedule,
    targetDate: best.targetDate,
    countdownText,
    dayLabel,
    failSafeTime: getFailSafeTimeLabel(
      best.schedule.time,
      best.schedule.failSafeSeconds
    ),
  };
}
