import {
  computeNextOccurrenceMs,
  findScheduleTimeConflict,
  formatShortDateLabel,
  formatTime12h,
  formatTimeUntilCall,
  getCallStatusMeta,
  isScheduleInPast,
  normalizePhoneNumber,
  sortSchedules,
} from '../src/utils/timeUtils';

describe('timeUtils', () => {
  test('formats 24h times into 12h AM/PM', () => {
    expect(formatTime12h(5, 0)).toBe('5:00 AM');
    expect(formatTime12h(0, 5)).toBe('12:05 AM');
    expect(formatTime12h(12, 30)).toBe('12:30 PM');
    expect(formatTime12h(18, 45)).toBe('6:45 PM');
  });

  test('normalizes valid phone numbers and rejects invalid ones', () => {
    expect(normalizePhoneNumber('+1 (555) 123-4567')).toBe('+15551234567');
    expect(normalizePhoneNumber('98765 43210')).toBe('9876543210');
    expect(normalizePhoneNumber('12')).toBe('');
    expect(normalizePhoneNumber('abc1234')).toBe('');
    expect(normalizePhoneNumber('*123#')).toBe('');
  });

  test('computes next occurrence today when time is in future, tomorrow when past', () => {
    const base = new Date(2026, 5, 10, 6, 30, 0, 0).getTime();
    const todayTarget = computeNextOccurrenceMs(7, 0, base);
    expect(new Date(todayTarget).getDate()).toBe(10);
    expect(new Date(todayTarget).getHours()).toBe(7);

    const later = new Date(2026, 5, 10, 8, 0, 0, 0).getTime();
    const tomorrowTarget = computeNextOccurrenceMs(7, 0, later);
    expect(new Date(tomorrowTarget).getDate()).toBe(11);
    expect(new Date(tomorrowTarget).getHours()).toBe(7);
  });

  test('detects past dated schedules and formats countdown text', () => {
    const now = new Date(2026, 11, 8, 10, 0, 0, 0).getTime();
    expect(
      isScheduleInPast(
        { repeatDaily: false, scheduledDate: '2026-12-08', hour: 9, minute: 0 },
        now,
      ),
    ).toBe(true);
    expect(
      isScheduleInPast(
        { repeatDaily: false, scheduledDate: '2026-12-08', hour: 12, minute: 30 },
        now,
      ),
    ).toBe(false);
    expect(
      formatTimeUntilCall(
        { repeatDaily: false, scheduledDate: '2026-12-08', hour: 12, minute: 30 },
        now,
      ),
    ).toBe('Call in 2 hours 30 minutes');
    expect(
      formatTimeUntilCall(
        { repeatDaily: false, scheduledDate: '2026-12-08', hour: 9, minute: 0 },
        now,
      ),
    ).toBe('Selected date & time is in the past');
  });

  test('sorts schedules chronologically and formats short dates', () => {
    const now = new Date(2026, 11, 8, 10, 0, 0, 0).getTime();
    expect(formatShortDateLabel('2026-12-08', now)).toBe('Today');
    expect(formatShortDateLabel('2026-12-09', now)).toBe('Tomorrow');

    const sorted = sortSchedules(
      [
        { id: 'b', repeatDaily: false, scheduledDate: '2026-12-10', hour: 9, minute: 0 },
        { id: 'a', repeatDaily: true, hour: 11, minute: 0 },
        { id: 'c', repeatDaily: false, scheduledDate: '2026-12-08', hour: 10, minute: 30 },
      ],
      now,
    );
    expect(sorted.map(s => s.id)).toEqual(['c', 'a', 'b']);
  });

  test('maps status codes to user-friendly labels', () => {
    expect(getCallStatusMeta('INITIATED_TO_TELECOM').label).toBe(
      'Call Started',
    );
    expect(getCallStatusMeta('FALLBACK_NOTIFICATION_POSTED').tone).toBe(
      'warning',
    );
    expect(getCallStatusMeta('SKIPPED_PAST_TIME').tone).toBe('warning');
    expect(getCallStatusMeta('FAILED_ALREADY_IN_CALL').label).toBe(
      'Busy (On Another Call)',
    );
    expect(getCallStatusMeta('FAILED_NO_SIM').tone).toBe('danger');
  });

  test('detects schedule conflicts within 5 minutes across daily and dated calls', () => {
    const existing = [
      {
        id: 'daily_5am',
        enabled: true,
        repeatDaily: true,
        hour: 5,
        minute: 0,
      },
      {
        id: 'dated_dec15',
        enabled: true,
        repeatDaily: false,
        scheduledDate: '2026-12-15',
        hour: 9,
        minute: 30,
      },
      {
        id: 'paused_daily',
        enabled: false,
        repeatDaily: true,
        hour: 7,
        minute: 0,
      },
    ];

    expect(
      findScheduleTimeConflict(
        { id: 'new1', repeatDaily: true, hour: 5, minute: 4 },
        existing,
      )?.id,
    ).toBe('daily_5am');

    expect(
      findScheduleTimeConflict(
        { id: 'new2', repeatDaily: true, hour: 5, minute: 5 },
        existing,
      ),
    ).toBeNull();

    // Custom date colliding with daily 5:00 AM
    expect(
      findScheduleTimeConflict(
        {
          id: 'new3',
          repeatDaily: false,
          scheduledDate: '2026-12-20',
          hour: 4,
          minute: 57,
        },
        existing,
      )?.id,
    ).toBe('daily_5am');

    // Editing the same schedule should not conflict with itself
    expect(
      findScheduleTimeConflict(
        { id: 'daily_5am', repeatDaily: true, hour: 5, minute: 0 },
        existing,
      ),
    ).toBeNull();

    // Paused schedules do not block
    expect(
      findScheduleTimeConflict(
        { id: 'new4', repeatDaily: true, hour: 7, minute: 0 },
        existing,
      ),
    ).toBeNull();
  });
});
