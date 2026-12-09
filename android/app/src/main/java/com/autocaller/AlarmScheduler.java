package com.autocaller;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Schedules and cancels exact alarms for individual call schedules using
 * AlarmManager.setExactAndAllowWhileIdle().
 *
 * Each schedule receives a distinct requestCode and data URI so multiple daily
 * or dated calls can be scheduled concurrently without overwriting each other.
 */
public final class AlarmScheduler {
    private static final String TAG = "AutoCallerAlarm";
    public static final String ACTION_DAILY_CALL_ALARM = "com.autocaller.action.DAILY_CALL_ALARM";
    public static final String EXTRA_SCHEDULE_ID = "extra_schedule_id";

    public static final class ScheduleResult {
        public final boolean scheduled;
        public final long nextTriggerMillis;
        public final String nextTriggerFormatted;
        public final boolean canScheduleExactAlarms;
        public final String errorCode;
        public final String message;

        private ScheduleResult(
                boolean scheduled,
                long nextTriggerMillis,
                String nextTriggerFormatted,
                boolean canScheduleExactAlarms,
                String errorCode,
                String message) {
            this.scheduled = scheduled;
            this.nextTriggerMillis = nextTriggerMillis;
            this.nextTriggerFormatted = nextTriggerFormatted;
            this.canScheduleExactAlarms = canScheduleExactAlarms;
            this.errorCode = errorCode;
            this.message = message;
        }

        public static ScheduleResult success(long triggerMillis, boolean exactAllowed) {
            return new ScheduleResult(
                    true,
                    triggerMillis,
                    formatTimestamp(triggerMillis),
                    exactAllowed,
                    "",
                    "Scheduled for " + formatTimestamp(triggerMillis));
        }

        public static ScheduleResult cancelled(boolean exactAllowed, String message) {
            return new ScheduleResult(false, 0L, "", exactAllowed, "", message);
        }

        public static ScheduleResult error(boolean exactAllowed, String errorCode, String message) {
            return new ScheduleResult(false, 0L, "", exactAllowed, errorCode, message);
        }
    }

    private AlarmScheduler() {
    }

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return alarmManager != null && alarmManager.canScheduleExactAlarms();
    }

    /**
     * Computes the next local trigger timestamp for a daily repeating schedule.
     */
    public static long computeNextTriggerTimeMillis(
            int hour,
            int minute,
            long nowMillis,
            boolean forceNextCalendarDay) {
        Calendar now = Calendar.getInstance();
        now.setTimeInMillis(nowMillis);

        Calendar target = Calendar.getInstance();
        target.setTimeInMillis(nowMillis);
        target.set(Calendar.HOUR_OF_DAY, hour);
        target.set(Calendar.MINUTE, minute);
        target.set(Calendar.SECOND, 0);
        target.set(Calendar.MILLISECOND, 0);

        if (forceNextCalendarDay) {
            if (target.get(Calendar.YEAR) == now.get(Calendar.YEAR)
                    && target.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)) {
                target.add(Calendar.DATE, 1);
            } else if (target.getTimeInMillis() <= nowMillis) {
                target.add(Calendar.DATE, 1);
            }
        } else if (target.getTimeInMillis() <= nowMillis) {
            target.add(Calendar.DATE, 1);
        }

        return target.getTimeInMillis();
    }

    /**
     * Parses a yyyy-MM-dd local date + (hour, minute) into epoch milliseconds.
     * Returns -1 if the date format is invalid.
     */
    public static long computeDatedTriggerTimeMillis(
            String yyyyMmDd,
            int hour,
            int minute) {
        if (yyyyMmDd == null || !yyyyMmDd.matches("\\d{4}-\\d{2}-\\d{2}")) {
            return -1L;
        }
        try {
            String[] parts = yyyyMmDd.split("-");
            int year = Integer.parseInt(parts[0]);
            int monthZeroBased = Integer.parseInt(parts[1]) - 1;
            int day = Integer.parseInt(parts[2]);

            Calendar target = Calendar.getInstance();
            target.setLenient(false);
            target.set(year, monthZeroBased, day, hour, minute, 0);
            target.set(Calendar.MILLISECOND, 0);
            return target.getTimeInMillis();
        } catch (Exception e) {
            return -1L;
        }
    }

    public static long computeTriggerMillisForConfig(
            ScheduleConfig config,
            long nowMillis,
            boolean forceNextCalendarDay) {
        if (config.repeatDaily) {
            return computeNextTriggerTimeMillis(
                    config.hour,
                    config.minute,
                    nowMillis,
                    forceNextCalendarDay);
        }
        return computeDatedTriggerTimeMillis(
                config.scheduledDate,
                config.hour,
                config.minute);
    }

    public static ScheduleResult scheduleAlarm(
            Context context,
            ScheduleConfig config,
            boolean forceNextCalendarDay) {
        boolean exactAllowed = canScheduleExactAlarms(context);
        if (config == null) {
            return ScheduleResult.error(exactAllowed, "MISSING_SCHEDULE", "Schedule not found.");
        }

        if (!config.enabled) {
            cancelAlarm(context, config);
            return ScheduleResult.cancelled(exactAllowed, "Scheduled call is paused.");
        }

        String normalized = CallEligibilityValidator.normalizePhoneNumber(config.phoneNumber);
        if (normalized.isEmpty()) {
            cancelAlarm(context, config);
            return ScheduleResult.error(
                    exactAllowed,
                    "INVALID_NUMBER",
                    "Please choose or enter a valid phone number first.");
        }

        long now = System.currentTimeMillis();
        long triggerMillis = computeTriggerMillisForConfig(config, now, forceNextCalendarDay);
        if (triggerMillis <= 0L) {
            cancelAlarm(context, config);
            return ScheduleResult.error(
                    exactAllowed,
                    "INVALID_DATE",
                    "Please choose a valid date.");
        }

        if (!config.repeatDaily && triggerMillis <= now) {
            cancelAlarm(context, config);
            return ScheduleResult.error(
                    exactAllowed,
                    "PAST_TIME",
                    "That date and time has already passed. Please choose a future time.");
        }

        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return ScheduleResult.error(
                    exactAllowed,
                    "ALARM_MANAGER_UNAVAILABLE",
                    "Scheduling service is unavailable on this device.");
        }

        if (!exactAllowed) {
            cancelAlarm(context, config);
            Log.w(TAG, "Exact alarm permission denied; cannot schedule setExactAndAllowWhileIdle.");
            return ScheduleResult.error(
                    false,
                    "EXACT_ALARM_DENIED",
                    "Please allow \"Alarms & reminders\" in Settings so your scheduled call runs on time.");
        }

        PendingIntent pendingIntent = createAlarmPendingIntent(
                context,
                config.id,
                config.requestCode,
                PendingIntent.FLAG_UPDATE_CURRENT);
        try {
            alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    triggerMillis,
                    pendingIntent);
            Log.i(TAG, "Scheduled exact alarm [" + config.id + "] for " + formatTimestamp(triggerMillis));
            return ScheduleResult.success(triggerMillis, true);
        } catch (SecurityException se) {
            Log.e(TAG, "SecurityException scheduling exact alarm", se);
            return ScheduleResult.error(
                    false,
                    "EXACT_ALARM_SECURITY_EXCEPTION",
                    "Please allow \"Alarms & reminders\" in Settings to schedule calls.");
        } catch (Exception e) {
            Log.e(TAG, "Unexpected error scheduling exact alarm", e);
            return ScheduleResult.error(
                    exactAllowed,
                    "ALARM_SCHEDULE_FAILED",
                    "Could not schedule the call. Please try again.");
        }
    }

    public static void cancelAlarm(Context context, ScheduleConfig config) {
        if (config == null || config.id == null || config.id.isEmpty()) {
            return;
        }
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent existing = createAlarmPendingIntent(
                context,
                config.id,
                config.requestCode,
                PendingIntent.FLAG_NO_CREATE);
        if (existing != null) {
            if (alarmManager != null) {
                alarmManager.cancel(existing);
            }
            existing.cancel();
            Log.i(TAG, "Cancelled alarm for schedule " + config.id);
        }
    }

    public static void cancelAllAlarms(Context context) {
        for (ScheduleConfig config : NativeCallStorage.loadAllSchedules(context)) {
            cancelAlarm(context, config);
        }
    }

    public static boolean isAlarmRegistered(Context context, ScheduleConfig config) {
        if (config == null || config.id == null || config.id.isEmpty()) {
            return false;
        }
        return createAlarmPendingIntent(
                context,
                config.id,
                config.requestCode,
                PendingIntent.FLAG_NO_CREATE) != null;
    }

    private static PendingIntent createAlarmPendingIntent(
            Context context,
            String scheduleId,
            int requestCode,
            int baseFlags) {
        Intent intent = new Intent(context.getApplicationContext(), CallAlarmReceiver.class);
        intent.setAction(ACTION_DAILY_CALL_ALARM);
        intent.setData(Uri.parse("autocaller://schedule/" + scheduleId));
        intent.putExtra(EXTRA_SCHEDULE_ID, scheduleId);
        int flags = baseFlags | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(
                context.getApplicationContext(),
                requestCode,
                intent,
                flags);
    }

    public static String formatTimestamp(long millis) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.getDefault());
        return sdf.format(new Date(millis));
    }
}
