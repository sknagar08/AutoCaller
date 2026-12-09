package com.autocaller;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import java.util.UUID;

/**
 * Triggered by AlarmManager.setExactAndAllowWhileIdle() when a scheduled call time arrives.
 *
 * Handles both:
 * - Daily repeating schedules: prevents same-day duplicates and schedules tomorrow.
 * - One-time dated schedules: marks disabled after firing and cancels its alarm.
 */
public class CallAlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "AutoCallerAlarmRx";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !AlarmScheduler.ACTION_DAILY_CALL_ALARM.equals(intent.getAction())) {
            return;
        }

        String scheduleId = intent.getStringExtra(AlarmScheduler.EXTRA_SCHEDULE_ID);
        if (scheduleId == null || scheduleId.trim().isEmpty()) {
            Log.w(TAG, "Alarm broadcast missing schedule id; ignoring.");
            return;
        }

        long now = System.currentTimeMillis();
        String todayDate = NativeCallStorage.formatLocalDate(now);
        boolean locked = CallInitiator.isDeviceLocked(context);
        ScheduleConfig config = NativeCallStorage.findScheduleById(context, scheduleId);

        if (config == null) {
            Log.i(TAG, "Alarm fired for deleted schedule " + scheduleId + "; ignoring.");
            return;
        }

        if (!config.enabled) {
            Log.i(TAG, "Alarm received while schedule " + scheduleId + " is paused; skipping.");
            NativeCallStorage.appendHistoryEntry(
                    context,
                    UUID.randomUUID().toString(),
                    now,
                    todayDate,
                    config.contactName,
                    config.phoneNumber,
                    "SKIPPED_DISABLED",
                    "Skipped because this scheduled call is paused.",
                    false,
                    locked);
            AlarmScheduler.cancelAlarm(context, config);
            return;
        }

        if (config.repeatDaily) {
            if (!NativeCallStorage.tryAcquireDailyExecutionSlot(context, config.id, todayDate)) {
                Log.w(TAG, "Duplicate alarm broadcast ignored for schedule " + config.id + " on " + todayDate);
                NativeCallStorage.appendHistoryEntry(
                        context,
                        UUID.randomUUID().toString(),
                        now,
                        todayDate,
                        config.contactName,
                        config.phoneNumber,
                        "SKIPPED_DUPLICATE_DATE",
                        "Already ran today, so a duplicate call was skipped.",
                        false,
                        locked);
                AlarmScheduler.scheduleAlarm(context, config, true);
                return;
            }

            AlarmScheduler.ScheduleResult nextSchedule =
                    AlarmScheduler.scheduleAlarm(context, config, true);
            if (!nextSchedule.scheduled && "EXACT_ALARM_DENIED".equals(nextSchedule.errorCode)) {
                Log.w(TAG, "Next day alarm could not be scheduled for " + config.id);
            }
        } else {
            // One-time dated call: disable immediately to prevent duplicate execution.
            NativeCallStorage.setScheduleEnabled(context, config.id, false);
            AlarmScheduler.cancelAlarm(context, config);
        }

        CallInitiator.attemptCall(
                context,
                config.phoneNumber,
                config.contactName,
                false,
                true,
                true);
    }
}
