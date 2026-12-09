package com.autocaller;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.telephony.PhoneNumberUtils;
import android.telephony.ServiceState;
import android.telephony.TelephonyManager;

import androidx.core.content.ContextCompat;

import java.util.List;

/**
 * Validates phone numbers, permissions, SIM readiness, airplane mode, and
 * observable cellular service state prior to calling TelecomManager.placeCall().
 */
public final class CallEligibilityValidator {

    public static final class ValidationResult {
        public final boolean valid;
        public final String normalizedNumber;
        public final String failureStatus;
        public final String failureReason;

        private ValidationResult(
                boolean valid,
                String normalizedNumber,
                String failureStatus,
                String failureReason) {
            this.valid = valid;
            this.normalizedNumber = normalizedNumber;
            this.failureStatus = failureStatus;
            this.failureReason = failureReason;
        }

        public static ValidationResult ok(String normalizedNumber) {
            return new ValidationResult(true, normalizedNumber, "", "");
        }

        public static ValidationResult fail(String status, String reason) {
            return new ValidationResult(false, "", status, reason);
        }
    }

    private CallEligibilityValidator() {
    }

    /**
     * Strips formatting characters while preserving an optional leading '+' and digits.
     * Rejects empty strings, overly short/long inputs, and emergency numbers.
     */
    public static String normalizePhoneNumber(String rawNumber) {
        if (rawNumber == null) {
            return "";
        }
        String trimmed = rawNumber.trim();
        if (trimmed.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (c == '+' && sb.length() == 0) {
                sb.append(c);
            } else if (Character.isDigit(c)) {
                sb.append(c);
            } else if (c == ' ' || c == '-' || c == '(' || c == ')' || c == '.') {
                // Allowed visual separators; strip them
            } else {
                // Unexpected character such as letters or MMI/USSD symbols
                return "";
            }
        }
        String candidate = sb.toString();
        String digitsOnly = candidate.startsWith("+") ? candidate.substring(1) : candidate;
        if (digitsOnly.length() < 3 || digitsOnly.length() > 15) {
            return "";
        }
        return candidate;
    }

    public static boolean isAirplaneModeOn(Context context) {
        return Settings.Global.getInt(
                context.getContentResolver(),
                Settings.Global.AIRPLANE_MODE_ON,
                0) != 0;
    }

    @SuppressLint("MissingPermission")
    public static boolean hasSimOrCallAccount(Context context) {
        TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
        boolean simReady = tm != null && tm.getSimState() == TelephonyManager.SIM_STATE_READY;
        if (simReady) {
            return true;
        }

        TelecomManager telecom = (TelecomManager) context.getSystemService(Context.TELECOM_SERVICE);
        if (telecom != null && ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE)
                == PackageManager.PERMISSION_GRANTED) {
            try {
                List<PhoneAccountHandle> accounts = telecom.getCallCapablePhoneAccounts();
                return accounts != null && !accounts.isEmpty();
            } catch (SecurityException ignored) {
                return false;
            }
        }
        return false;
    }

    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    public static boolean isAnotherCallActive(Context context) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE)
                != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        TelecomManager telecom = (TelecomManager) context.getSystemService(Context.TELECOM_SERVICE);
        if (telecom != null) {
            try {
                if (telecom.isInCall()) {
                    return true;
                }
            } catch (SecurityException ignored) {
            }
        }
        TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
        if (tm != null) {
            try {
                int callState = tm.getCallState();
                return callState == TelephonyManager.CALL_STATE_OFFHOOK
                        || callState == TelephonyManager.CALL_STATE_RINGING;
            } catch (SecurityException ignored) {
            }
        }
        return false;
    }

    public static ValidationResult validateForCall(Context context, String rawNumber) {
        String normalized = normalizePhoneNumber(rawNumber);
        if (normalized.isEmpty()) {
            return ValidationResult.fail(
                    "FAILED_INVALID_NUMBER",
                    "Please enter a valid phone number.");
        }

        if (isEmergencyNumberSafe(context, normalized)) {
            return ValidationResult.fail(
                    "FAILED_INVALID_NUMBER",
                    "Emergency numbers cannot be used for scheduled calls.");
        }

        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CALL_PHONE)
                != PackageManager.PERMISSION_GRANTED) {
            return ValidationResult.fail(
                    "FAILED_PERMISSION_MISSING",
                    "Phone calling permission is turned off. Please allow phone access.");
        }

        if (isAirplaneModeOn(context)) {
            return ValidationResult.fail(
                    "FAILED_AIRPLANE_MODE",
                    "Airplane mode is turned on, so calls cannot be placed.");
        }

        if (!hasSimOrCallAccount(context)) {
            return ValidationResult.fail(
                    "FAILED_NO_SIM",
                    "No active SIM card was found on this phone.");
        }

        // Check cellular network service state when READ_PHONE_STATE is available.
        // Without READ_PHONE_STATE on modern Android, ServiceState cannot be queried,
        // so we allow TelecomManager.placeCall() to make the final carrier check.
        TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
        if (tm != null
                && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE)
                        == PackageManager.PERMISSION_GRANTED) {
            try {
                ServiceState serviceState = tm.getServiceState();
                if (serviceState != null) {
                    int state = serviceState.getState();
                    if (state == ServiceState.STATE_OUT_OF_SERVICE
                            || state == ServiceState.STATE_POWER_OFF) {
                        return ValidationResult.fail(
                                "FAILED_NO_CELLULAR_SERVICE",
                                "No mobile network signal is available right now.");
                    }
                }
            } catch (SecurityException ignored) {
                // Proceed to TelecomManager if OEM blocks ServiceState access
            }
        }

        if (isAnotherCallActive(context)) {
            return ValidationResult.fail(
                    "FAILED_ALREADY_IN_CALL",
                    "You were already on another call, so this scheduled call did not start.");
        }

        return ValidationResult.ok(normalized);
    }

    @SuppressWarnings("deprecation")
    private static boolean isEmergencyNumberSafe(Context context, String number) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            TelephonyManager tm = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
            if (tm != null) {
                try {
                    return tm.isEmergencyNumber(number);
                } catch (Exception ignored) {
                    return false;
                }
            }
        }
        return PhoneNumberUtils.isEmergencyNumber(number);
    }
}
