package com.autocaller;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * Posts compliant high-priority notifications when background call initiation
 * is blocked by Android restrictions (BAL / lock screen / SecurityException) or
 * when a scheduled call fails validation so the user can act with one tap.
 */
public final class CallNotificationHelper {
    private static final String TAG = "AutoCallerNotify";
    public static final String CHANNEL_ID = "autocaller_call_alerts";
    private static final AtomicInteger NEXT_NOTIFICATION_ID = new AtomicInteger(2100);

    private CallNotificationHelper() {
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager == null) {
                return;
            }
            if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Scheduled Call Alerts",
                        NotificationManager.IMPORTANCE_HIGH);
                channel.setDescription("Alerts when a scheduled call requires user confirmation or fails.");
                manager.createNotificationChannel(channel);
            }
        }
    }

    public static boolean canPostNotifications(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    /**
     * Posts a tap-to-call notification that opens CallFallbackActivity in a
     * foreground user-initiated context, complying with Android BAL restrictions.
     */
    public static boolean postCallFallbackNotification(
            Context context,
            String contactName,
            String phoneNumber,
            String reason) {
        if (!canPostNotifications(context)) {
            Log.w(TAG, "Cannot post fallback notification: POST_NOTIFICATIONS not granted.");
            return false;
        }
        ensureChannel(context);

        Intent activityIntent = new Intent(context.getApplicationContext(), CallFallbackActivity.class);
        activityIntent.putExtra(CallFallbackActivity.EXTRA_CONTACT_NAME, contactName);
        activityIntent.putExtra(CallFallbackActivity.EXTRA_PHONE_NUMBER, phoneNumber);
        activityIntent.putExtra(CallFallbackActivity.EXTRA_REASON, reason);
        activityIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int notifyId = NEXT_NOTIFICATION_ID.getAndIncrement();
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context.getApplicationContext(),
                notifyId,
                activityIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String displayTarget = (contactName != null && !contactName.trim().isEmpty())
                ? contactName + " (" + phoneNumber + ")"
                : phoneNumber;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.sym_action_call)
                .setContentTitle("Scheduled Call Ready — Tap to Call")
                .setContentText("Tap to call " + displayTarget)
                .setStyle(new NotificationCompat.BigTextStyle()
                        .bigText("Tap to call " + displayTarget + ".\n" + reason))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        try {
            NotificationManagerCompat.from(context).notify(notifyId, builder.build());
            return true;
        } catch (SecurityException se) {
            Log.e(TAG, "SecurityException posting fallback notification", se);
            return false;
        }
    }

    public static void postFailureAlertNotification(
            Context context,
            String title,
            String message) {
        if (!canPostNotifications(context)) {
            return;
        }
        ensureChannel(context);

        Intent launchIntent = new Intent(context.getApplicationContext(), MainActivity.class);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int notifyId = NEXT_NOTIFICATION_ID.getAndIncrement();
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context.getApplicationContext(),
                notifyId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentTitle(title)
                .setContentText(message)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        try {
            NotificationManagerCompat.from(context).notify(notifyId, builder.build());
        } catch (SecurityException se) {
            Log.e(TAG, "SecurityException posting failure alert notification", se);
        }
    }
}
