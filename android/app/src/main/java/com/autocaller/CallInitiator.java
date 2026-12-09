package com.autocaller;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.util.Log;

import androidx.core.content.ContextCompat;

import java.util.UUID;

/**
 * Shared call-initiation helper used by CallAlarmReceiver, AutoCallerModule
 * (test call),
 * and CallFallbackActivity (user-tapped notification fallback).
 *
 * Uses TelecomManager.placeCall() directly rather than background
 * startActivity(ACTION_CALL),
 * avoiding Background Activity Launch (BAL) activity-trampoline blocks while
 * strictly
 * recording honest initiation-only status (Android does not expose remote
 * answer status
 * to non-default dialers).
 */
public final class CallInitiator {
    private static final String TAG = "AutoCallerInitiator";

    public static final class CallAttemptResult {
        public final boolean initiated;
        public final boolean fallbackPosted;
        public final String status;
        public final String detail;
        public final boolean deviceLocked;
        public final long timestamp;

        public CallAttemptResult(
                boolean initiated,
                boolean fallbackPosted,
                String status,
                String detail,
                boolean deviceLocked,
                long timestamp) {
            this.initiated = initiated;
            this.fallbackPosted = fallbackPosted;
            this.status = status;
            this.detail = detail;
            this.deviceLocked = deviceLocked;
            this.timestamp = timestamp;
        }
    }

    private CallInitiator() {
    }

    public static boolean isDeviceLocked(Context context) {
        KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null) {
            return false;
        }
        return km.isKeyguardLocked() || km.isDeviceLocked();
    }

    @SuppressLint("MissingPermission")
    public static CallAttemptResult attemptCall(
            Context context,
            String rawNumber,
            String contactName,
            boolean isTestCall,
            boolean fromBackgroundReceiver,
            boolean recordHistory) {
        long now = System.currentTimeMillis();
        String localDate = NativeCallStorage.formatLocalDate(now);
        boolean locked = isDeviceLocked(context);
        String entryId = UUID.randomUUID().toString();

        CallEligibilityValidator.ValidationResult validation = CallEligibilityValidator.validateForCall(context,
                rawNumber);

        if (!validation.valid) {
            boolean fallbackPosted = false;
            String targetLabel = (contactName != null && !contactName.trim().isEmpty())
                    ? contactName.trim() + " (" + rawNumber + ")"
                    : (rawNumber != null && !rawNumber.trim().isEmpty() ? rawNumber : "your contact");
            if (fromBackgroundReceiver) {
                if ("FAILED_PERMISSION_MISSING".equals(validation.failureStatus)) {
                    fallbackPosted = CallNotificationHelper.postCallFallbackNotification(
                            context,
                            contactName,
                            rawNumber,
                            validation.failureReason);
                } else {
                    CallNotificationHelper.postFailureAlertNotification(
                            context,
                            "Scheduled Call Didn't Start",
                            "Call to " + targetLabel + ": " + validation.failureReason);
                }
            }
            if (recordHistory) {
                NativeCallStorage.appendHistoryEntry(
                        context,
                        entryId,
                        now,
                        localDate,
                        contactName,
                        rawNumber,
                        validation.failureStatus,
                        validation.failureReason,
                        isTestCall,
                        locked);
            }
            return new CallAttemptResult(
                    false,
                    fallbackPosted,
                    validation.failureStatus,
                    validation.failureReason,
                    locked,
                    now);
        }

        TelecomManager telecomManager = (TelecomManager) context.getSystemService(Context.TELECOM_SERVICE);
        if (telecomManager == null) {
            String detail = "Phone calling service is unavailable on this device.";
            boolean fallbackPosted = fromBackgroundReceiver &&
                    CallNotificationHelper.postCallFallbackNotification(
                            context, contactName, validation.normalizedNumber, detail);
            if (recordHistory) {
                NativeCallStorage.appendHistoryEntry(
                        context,
                        entryId,
                        now,
                        localDate,
                        contactName,
                        validation.normalizedNumber,
                        fallbackPosted ? "FALLBACK_NOTIFICATION_POSTED" : "FAILED_TELECOM_ERROR",
                        detail,
                        isTestCall,
                        locked);
            }
            return new CallAttemptResult(
                    false,
                    fallbackPosted,
                    fallbackPosted ? "FALLBACK_NOTIFICATION_POSTED" : "FAILED_TELECOM_ERROR",
                    detail,
                    locked,
                    now);
        }

        Uri callUri = Uri.fromParts("tel", validation.normalizedNumber, null);
        Bundle extras = new Bundle();

        if (ContextCompat.checkSelfPermission(context,
                Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED) {
            try {
                PhoneAccountHandle defaultAccount = telecomManager.getDefaultOutgoingPhoneAccount("tel");
                if (defaultAccount != null) {
                    extras.putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, defaultAccount);
                }
            } catch (SecurityException ignored) {
                // TelecomManager will choose or prompt via system UI if needed
            }
        }

        try {
            // Confirm CALL_PHONE explicitly before calling TelecomManager.placeCall
            if (ContextCompat.checkSelfPermission(context,
                    Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
                throw new SecurityException("CALL_PHONE permission missing at call dispatch.");
            }
            telecomManager.placeCall(callUri, extras);

            String detail = "Call started"
                    + (locked ? " while your phone was locked." : ".");
            Log.i(TAG, "TelecomManager.placeCall succeeded (locked=" + locked + ")");

            if (recordHistory) {
                NativeCallStorage.appendHistoryEntry(
                        context,
                        entryId,
                        now,
                        localDate,
                        contactName,
                        validation.normalizedNumber,
                        "INITIATED_TO_TELECOM",
                        detail,
                        isTestCall,
                        locked);
            }
            return new CallAttemptResult(
                    true,
                    false,
                    "INITIATED_TO_TELECOM",
                    detail,
                    locked,
                    now);
        } catch (SecurityException se) {
            Log.w(TAG, "TelecomManager.placeCall() SecurityException: " + se.getMessage(), se);
            String reason = "Your phone didn't allow starting this call automatically"
                    + (locked ? " while locked." : " in the background.");
            return handleTelecomFailure(
                    context,
                    entryId,
                    now,
                    localDate,
                    contactName,
                    validation.normalizedNumber,
                    reason,
                    isTestCall,
                    fromBackgroundReceiver,
                    recordHistory,
                    locked);
        } catch (Exception e) {
            Log.e(TAG, "TelecomManager.placeCall() failed: " + e.getMessage(), e);
            String reason = "Could not start the call automatically right now.";
            return handleTelecomFailure(
                    context,
                    entryId,
                    now,
                    localDate,
                    contactName,
                    validation.normalizedNumber,
                    reason,
                    isTestCall,
                    fromBackgroundReceiver,
                    recordHistory,
                    locked);
        }
    }

    private static CallAttemptResult handleTelecomFailure(
            Context context,
            String entryId,
            long now,
            String localDate,
            String contactName,
            String phoneNumber,
            String reason,
            boolean isTestCall,
            boolean fromBackgroundReceiver,
            boolean recordHistory,
            boolean locked) {
        boolean fallbackPosted = false;
        String status = "FAILED_TELECOM_ERROR";
        String detail = reason;

        if (fromBackgroundReceiver) {
            fallbackPosted = CallNotificationHelper.postCallFallbackNotification(
                    context, contactName, phoneNumber, reason);
            if (fallbackPosted) {
                status = "FALLBACK_NOTIFICATION_POSTED";
                detail = reason + " Tap the notification to place the call.";
            } else {
                detail = reason + " Turn on notifications to get a tap-to-call reminder.";
            }
        }

        if (recordHistory) {
            NativeCallStorage.appendHistoryEntry(
                    context,
                    entryId,
                    now,
                    localDate,
                    contactName,
                    phoneNumber,
                    status,
                    detail,
                    isTestCall,
                    locked);
        }

        return new CallAttemptResult(false, fallbackPosted, status, detail, locked, now);
    }
}
