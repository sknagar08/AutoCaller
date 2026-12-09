package com.autocaller;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import java.util.List;
import java.util.UUID;

/**
 * Restores all enabled scheduled calls after:
 * - Direct Boot (LOCKED_BOOT_COMPLETED, while device is still locked)
 * - Normal Boot (BOOT_COMPLETED, after first unlock)
 * - App update (MY_PACKAGE_REPLACED)
 * - Manual clock change (TIME_CHANGED / TIME_SET)
 * - Timezone change (TIMEZONE_CHANGED)
 * - Exact alarm permission change (ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED)
 */
public class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "AutoCallerBootRx";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) {
            return;
        }
        String action = intent.getAction();
        Log.i(TAG, "Received system event: " + action);

        boolean shouldRestore = Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action);

        if (!shouldRestore) {
            return;
        }

        List<ScheduleConfig> schedules = NativeCallStorage.loadAllSchedules(context);
        long now = System.currentTimeMillis();
        boolean notifiedExactDenied = false;

        for (ScheduleConfig config : schedules) {
            if (!config.enabled) {
                continue;
            }

            if (!config.repeatDaily) {
                long targetMs = AlarmScheduler.computeTriggerMillisForConfig(config, now, false);
                if (targetMs <= now) {
                    NativeCallStorage.setScheduleEnabled(context, config.id, false);
                    AlarmScheduler.cancelAlarm(context, config);
                    NativeCallStorage.appendHistoryEntry(
                            context,
                            UUID.randomUUID().toString(),
                            now,
                            NativeCallStorage.formatLocalDate(now),
                            config.contactName,
                            config.phoneNumber,
                            "SKIPPED_PAST_TIME",
                            "Scheduled time passed while your phone was off or before the clock changed.",
                            false,
                            CallInitiator.isDeviceLocked(context));
                    continue;
                }
            }

            AlarmScheduler.ScheduleResult result = AlarmScheduler.scheduleAlarm(context, config, false);
            if (result.scheduled) {
                Log.i(TAG, "Restored alarm [" + config.id + "] after " + action + ": "
                        + result.nextTriggerFormatted);
            } else {
                Log.w(TAG, "Could not restore alarm [" + config.id + "]: " + result.message);
                if (!notifiedExactDenied && "EXACT_ALARM_DENIED".equals(result.errorCode)) {
                    notifiedExactDenied = true;
                    CallNotificationHelper.postFailureAlertNotification(
                            context,
                            "Auto Caller Needs Alarm Access",
                            "Please open Auto Caller and allow \"Alarms & reminders\" so your scheduled calls run on time.");
                }
            }
        }
    }
}
