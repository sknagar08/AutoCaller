/**
 * Formats 24-hour (hour, minute) into a readable 12-hour clock string such as "5:00 AM".
 */
export function formatTime12h(hour, minute) {
  const safeHour = Number.isInteger(hour) ? ((hour % 24) + 24) % 24 : 5;
  const safeMinute = Number.isInteger(minute) ? ((minute % 60) + 60) % 60 : 0;
  const period = safeHour >= 12 ? 'PM' : 'AM';
  const displayHour = safeHour % 12 === 0 ? 12 : safeHour % 12;
  const displayMinute = String(safeMinute).padStart(2, '0');
  return `${displayHour}:${displayMinute} ${period}`;
}

/**
 * Formats a Unix epoch millisecond timestamp into a local date/time string.
 */
export function formatDateTime(timestampMs) {
  if (!timestampMs || timestampMs <= 0) {
    return 'Not scheduled';
  }
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown time';
  }
  return date.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function toLocalDateString(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateString(nowMs = Date.now()) {
  return toLocalDateString(new Date(nowMs));
}

export function getTomorrowDateString(nowMs = Date.now()) {
  const d = new Date(nowMs);
  d.setDate(d.getDate() + 1);
  return toLocalDateString(d);
}

/**
 * Parses yyyy-MM-dd + (hour, minute) in local time to epoch ms. Returns 0 if invalid.
 */
export function parseDatedScheduleMs(yyyyMmDd, hour, minute) {
  if (typeof yyyyMmDd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) {
    return 0;
  }
  const [yStr, mStr, dStr] = yyyyMmDd.split('-');
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const day = Number(dStr);
  const dt = new Date(year, monthIndex, day, hour, minute, 0, 0);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== monthIndex ||
    dt.getDate() !== day
  ) {
    return 0;
  }
  return dt.getTime();
}

/**
 * Computes the next local occurrence in ms for a daily repeating schedule.
 */
export function computeNextOccurrenceMs(hour, minute, nowMs = Date.now()) {
  const target = new Date(nowMs);
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= nowMs) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

/**
 * Computes the target timestamp in ms for either a daily or custom-date schedule.
 */
export function computeScheduleTriggerMs(schedule, nowMs = Date.now()) {
  if (!schedule) {
    return 0;
  }
  if (schedule.repeatDaily !== false) {
    return computeNextOccurrenceMs(schedule.hour, schedule.minute, nowMs);
  }
  return parseDatedScheduleMs(
    schedule.scheduledDate,
    schedule.hour,
    schedule.minute,
  );
}

/**
 * Returns true if a custom-date schedule's date and time is in the past (<= now).
 */
export function isScheduleInPast(schedule, nowMs = Date.now()) {
  if (!schedule || schedule.repeatDaily !== false) {
    return false;
  }
  const targetMs = computeScheduleTriggerMs(schedule, nowMs);
  return targetMs <= 0 || targetMs <= nowMs;
}

/**
 * Formats yyyy-MM-dd into a short friendly label ("Today", "Tomorrow", or "Dec 12, 2026").
 */
export function formatShortDateLabel(yyyyMmDd, nowMs = Date.now()) {
  if (!yyyyMmDd) {
    return 'Pick date';
  }
  const today = getTodayDateString(nowMs);
  if (yyyyMmDd === today) {
    return 'Today';
  }
  const tomorrow = getTomorrowDateString(nowMs);
  if (yyyyMmDd === tomorrow) {
    return 'Tomorrow';
  }
  const ms = parseDatedScheduleMs(yyyyMmDd, 12, 0);
  if (!ms) {
    return yyyyMmDd;
  }
  return new Date(ms).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a centered countdown string relative to current time for the Edit screen.
 */
export function formatTimeUntilCall(schedule, nowMs = Date.now()) {
  if (!schedule) {
    return '';
  }
  if (isScheduleInPast(schedule, nowMs)) {
    return 'Selected date & time is in the past';
  }
  const targetMs = computeScheduleTriggerMs(schedule, nowMs);
  if (!targetMs) {
    return 'Choose a valid date';
  }
  const diffMs = targetMs - nowMs;
  if (diffMs < 60 * 1000) {
    return 'Call in less than a minute';
  }
  const totalMinutes = Math.round(diffMs / (60 * 1000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const mins = totalMinutes % 60;

  const parts = [];
  if (days > 0) {
    parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  }
  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  }
  if (mins > 0 && days === 0) {
    parts.push(`${mins} ${mins === 1 ? 'minute' : 'minutes'}`);
  }
  return `Call in ${parts.join(' ')}`;
}

/**
 * Sorts schedules chronologically by next/target date and time.
 */
export function sortSchedules(schedules, nowMs = Date.now()) {
  if (!Array.isArray(schedules)) {
    return [];
  }
  return [...schedules].sort((a, b) => {
    const timeA = computeScheduleTriggerMs(a, nowMs) || Number.MAX_SAFE_INTEGER;
    const timeB = computeScheduleTriggerMs(b, nowMs) || Number.MAX_SAFE_INTEGER;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    const minsA = (a.hour || 0) * 60 + (a.minute || 0);
    const minsB = (b.hour || 0) * 60 + (b.minute || 0);
    if (minsA !== minsB) {
      return minsA - minsB;
    }
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

export const MIN_SCHEDULE_GAP_MINUTES = 5;

/**
 * Checks whether a candidate schedule is within 5 minutes of any other active schedule.
 * Returns the conflicting schedule item or null if safe.
 */
export function findScheduleTimeConflict(candidate, schedules) {
  if (!candidate || !Array.isArray(schedules)) {
    return null;
  }
  const gapMs = MIN_SCHEDULE_GAP_MINUTES * 60 * 1000;
  const candDaily = candidate.repeatDaily !== false;
  const candMinutes = (candidate.hour || 0) * 60 + (candidate.minute || 0);

  for (const other of schedules) {
    if (!other || !other.enabled || other.id === candidate.id) {
      continue;
    }
    const otherDaily = other.repeatDaily !== false;
    const otherMinutes = (other.hour || 0) * 60 + (other.minute || 0);

    if (candDaily && otherDaily) {
      const diff = Math.abs(candMinutes - otherMinutes);
      const circularDiff = Math.min(diff, 1440 - diff);
      if (circularDiff < MIN_SCHEDULE_GAP_MINUTES) {
        return other;
      }
      continue;
    }

    if (!candDaily && !otherDaily) {
      const candMs = parseDatedScheduleMs(
        candidate.scheduledDate,
        candidate.hour,
        candidate.minute,
      );
      const otherMs = parseDatedScheduleMs(
        other.scheduledDate,
        other.hour,
        other.minute,
      );
      if (candMs > 0 && otherMs > 0 && Math.abs(candMs - otherMs) < gapMs) {
        return other;
      }
      continue;
    }

    // One is daily repeating and one is a custom date: compare on the dated
    // schedule's calendar date (plus +/- 1 day for midnight wrap-around).
    const dated = candDaily ? other : candidate;
    const daily = candDaily ? candidate : other;
    const datedMs = parseDatedScheduleMs(
      dated.scheduledDate,
      dated.hour,
      dated.minute,
    );
    if (datedMs <= 0) {
      continue;
    }
    const baseDate = new Date(datedMs);
    for (let dayOffset = -1; dayOffset <= 1; dayOffset += 1) {
      const probe = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate() + dayOffset,
        daily.hour,
        daily.minute,
        0,
        0,
      );
      if (Math.abs(datedMs - probe.getTime()) < gapMs) {
        return other;
      }
    }
  }
  return null;
}

/**
 * Normalizes a phone number by keeping an optional leading '+' and digits.
 * Returns empty string when invalid.
 */
export function normalizePhoneNumber(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  let out = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '+' && out.length === 0) {
      out += ch;
    } else if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (
      ch === ' ' ||
      ch === '-' ||
      ch === '(' ||
      ch === ')' ||
      ch === '.'
    ) {
      // Visual separator ignored
    } else {
      return '';
    }
  }
  const digits = out.startsWith('+') ? out.slice(1) : out;
  if (digits.length < 3 || digits.length > 15) {
    return '';
  }
  return out;
}

/**
 * Maps call attempt statuses to plain, user-friendly labels and badge tones.
 */
export function getCallStatusMeta(status) {
  switch (status) {
    case 'INITIATED_TO_TELECOM':
      return {
        label: 'Call Started',
        tone: 'success',
      };
    case 'FALLBACK_NOTIFICATION_POSTED':
      return {
        label: 'Tap Notification to Call',
        tone: 'warning',
      };
    case 'SKIPPED_DISABLED':
      return {
        label: 'Paused',
        tone: 'neutral',
      };
    case 'SKIPPED_DUPLICATE_DATE':
      return {
        label: 'Already Ran Today',
        tone: 'neutral',
      };
    case 'SKIPPED_PAST_TIME':
      return {
        label: 'Missed (Time Passed)',
        tone: 'warning',
      };
    case 'FAILED_ALREADY_IN_CALL':
      return {
        label: 'Busy (On Another Call)',
        tone: 'warning',
      };
    case 'FAILED_PERMISSION_MISSING':
      return {
        label: 'Phone Access Needed',
        tone: 'danger',
      };
    case 'FAILED_EXACT_ALARM_DENIED':
      return {
        label: 'Alarm Access Needed',
        tone: 'danger',
      };
    case 'FAILED_NO_SIM':
      return {
        label: 'No SIM Card',
        tone: 'danger',
      };
    case 'FAILED_AIRPLANE_MODE':
      return {
        label: 'Airplane Mode On',
        tone: 'danger',
      };
    case 'FAILED_NO_CELLULAR_SERVICE':
      return {
        label: 'No Network Signal',
        tone: 'danger',
      };
    case 'FAILED_INVALID_NUMBER':
      return {
        label: 'Invalid Number',
        tone: 'danger',
      };
    case 'FAILED_TELECOM_ERROR':
    default:
      return {
        label: 'Call Failed',
        tone: 'danger',
      };
  }
}
