package com.autocaller;

/**
 * Immutable configuration snapshot for a single scheduled call.
 * Supports both daily repeating calls and one-time custom-date calls.
 * Persisted in Device-Protected SharedPreferences for Direct Boot and
 * background receiver reliability.
 */
public final class ScheduleConfig {
    public static final int DEFAULT_HOUR = 5;
    public static final int DEFAULT_MINUTE = 0;

    public final String id;
    public final int requestCode;
    public final boolean enabled;
    public final int hour;
    public final int minute;
    public final boolean repeatDaily;
    public final String scheduledDate; // yyyy-MM-dd when repeatDaily == false
    public final String contactName;
    public final String phoneNumber;
    public final String lastExecutedDate;
    public final long updatedAtMs;

    public ScheduleConfig(
            String id,
            int requestCode,
            boolean enabled,
            int hour,
            int minute,
            boolean repeatDaily,
            String scheduledDate,
            String contactName,
            String phoneNumber,
            String lastExecutedDate,
            long updatedAtMs) {
        this.id = id != null ? id : "";
        this.requestCode = requestCode;
        this.enabled = enabled;
        this.hour = hour;
        this.minute = minute;
        this.repeatDaily = repeatDaily;
        this.scheduledDate = scheduledDate != null ? scheduledDate : "";
        this.contactName = contactName != null ? contactName : "";
        this.phoneNumber = phoneNumber != null ? phoneNumber : "";
        this.lastExecutedDate = lastExecutedDate != null ? lastExecutedDate : "";
        this.updatedAtMs = updatedAtMs;
    }

    public boolean hasPhoneNumber() {
        return phoneNumber != null && !phoneNumber.trim().isEmpty();
    }
}
