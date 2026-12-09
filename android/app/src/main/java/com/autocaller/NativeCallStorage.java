package com.autocaller;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Thread-safe native storage backed by Device-Protected SharedPreferences.
 * Stores multiple scheduled calls and background call history entries so
 * Direct Boot and background receivers operate safely without waiting for unlock.
 */
public final class NativeCallStorage {
    private static final String TAG = "AutoCallerStorage";
    private static final String PREFS_NAME = "autocaller_native_prefs";

    private static final String KEY_SCHEDULES_JSON = "schedules_json_v2";
    private static final String KEY_NEXT_REQUEST_CODE = "next_request_code";
    private static final String KEY_HISTORY_JSON = "native_call_history_json";

    // Legacy single-schedule keys for one-time migration
    private static final String LEGACY_ENABLED = "schedule_enabled";
    private static final String LEGACY_HOUR = "schedule_hour";
    private static final String LEGACY_MINUTE = "schedule_minute";
    private static final String LEGACY_CONTACT_NAME = "contact_name";
    private static final String LEGACY_PHONE_NUMBER = "phone_number";
    private static final String LEGACY_UPDATED_AT = "updated_at_ms";
    private static final String LEGACY_LAST_EXECUTED_DATE = "last_executed_date";

    private static final int INITIAL_REQUEST_CODE = 1001;
    private static final int MAX_NATIVE_HISTORY_ENTRIES = 200;
    private static final Object LOCK = new Object();

    private NativeCallStorage() {
    }

    private static SharedPreferences getPrefs(Context context) {
        Context appContext = context.getApplicationContext();
        if (appContext == null) {
            appContext = context;
        }
        Context storageContext = appContext;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            storageContext = appContext.createDeviceProtectedStorageContext();
        }
        return storageContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static JSONArray readSchedulesArrayLocked(SharedPreferences prefs) {
        if (!prefs.contains(KEY_SCHEDULES_JSON)) {
            String legacyPhone = prefs.getString(LEGACY_PHONE_NUMBER, "");
            if (legacyPhone != null && !legacyPhone.trim().isEmpty()) {
                JSONArray migrated = new JSONArray();
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("id", "schedule_legacy_1");
                    obj.put("requestCode", INITIAL_REQUEST_CODE);
                    obj.put("enabled", prefs.getBoolean(LEGACY_ENABLED, false));
                    obj.put("hour", prefs.getInt(LEGACY_HOUR, ScheduleConfig.DEFAULT_HOUR));
                    obj.put("minute", prefs.getInt(LEGACY_MINUTE, ScheduleConfig.DEFAULT_MINUTE));
                    obj.put("repeatDaily", true);
                    obj.put("scheduledDate", "");
                    obj.put("contactName", prefs.getString(LEGACY_CONTACT_NAME, ""));
                    obj.put("phoneNumber", legacyPhone);
                    obj.put("lastExecutedDate", prefs.getString(LEGACY_LAST_EXECUTED_DATE, ""));
                    obj.put("updatedAtMs", prefs.getLong(LEGACY_UPDATED_AT, System.currentTimeMillis()));
                    migrated.put(obj);
                    prefs.edit()
                            .putString(KEY_SCHEDULES_JSON, migrated.toString())
                            .putInt(KEY_NEXT_REQUEST_CODE, INITIAL_REQUEST_CODE + 1)
                            .apply();
                } catch (JSONException e) {
                    Log.e(TAG, "Failed migrating legacy schedule", e);
                }
                return migrated;
            }
            return new JSONArray();
        }
        String raw = prefs.getString(KEY_SCHEDULES_JSON, "[]");
        try {
            return new JSONArray(raw);
        } catch (JSONException e) {
            Log.w(TAG, "Corrupted schedules JSON; resetting", e);
            return new JSONArray();
        }
    }

    private static ScheduleConfig fromJson(JSONObject obj) {
        return new ScheduleConfig(
                obj.optString("id", ""),
                obj.optInt("requestCode", INITIAL_REQUEST_CODE),
                obj.optBoolean("enabled", false),
                obj.optInt("hour", ScheduleConfig.DEFAULT_HOUR),
                obj.optInt("minute", ScheduleConfig.DEFAULT_MINUTE),
                obj.optBoolean("repeatDaily", true),
                obj.optString("scheduledDate", ""),
                obj.optString("contactName", ""),
                obj.optString("phoneNumber", ""),
                obj.optString("lastExecutedDate", ""),
                obj.optLong("updatedAtMs", 0L));
    }

    private static JSONObject toJson(ScheduleConfig config) throws JSONException {
        JSONObject obj = new JSONObject();
        obj.put("id", config.id);
        obj.put("requestCode", config.requestCode);
        obj.put("enabled", config.enabled);
        obj.put("hour", config.hour);
        obj.put("minute", config.minute);
        obj.put("repeatDaily", config.repeatDaily);
        obj.put("scheduledDate", config.scheduledDate);
        obj.put("contactName", config.contactName);
        obj.put("phoneNumber", config.phoneNumber);
        obj.put("lastExecutedDate", config.lastExecutedDate);
        obj.put("updatedAtMs", config.updatedAtMs);
        return obj;
    }

    public static List<ScheduleConfig> loadAllSchedules(Context context) {
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);
            List<ScheduleConfig> list = new ArrayList<>(array.length());
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null) {
                    list.add(fromJson(obj));
                }
            }
            return list;
        }
    }

    public static ScheduleConfig findScheduleById(Context context, String id) {
        if (id == null || id.trim().isEmpty()) {
            return null;
        }
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null && id.equals(obj.optString("id", ""))) {
                    return fromJson(obj);
                }
            }
            return null;
        }
    }

    public static ScheduleConfig upsertSchedule(
            Context context,
            ScheduleConfig incoming,
            boolean resetDailyGuard) {
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);

            String id = (incoming.id != null && !incoming.id.trim().isEmpty())
                    ? incoming.id.trim()
                    : UUID.randomUUID().toString();

            int existingReqCode = -1;
            String existingLastDate = "";
            int existingIndex = -1;

            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null && id.equals(obj.optString("id", ""))) {
                    existingIndex = i;
                    existingReqCode = obj.optInt("requestCode", -1);
                    existingLastDate = obj.optString("lastExecutedDate", "");
                    break;
                }
            }

            int reqCode = incoming.requestCode > 0 ? incoming.requestCode : existingReqCode;
            if (reqCode <= 0) {
                reqCode = prefs.getInt(KEY_NEXT_REQUEST_CODE, INITIAL_REQUEST_CODE);
                prefs.edit().putInt(KEY_NEXT_REQUEST_CODE, reqCode + 1).apply();
            }

            String lastExecuted = resetDailyGuard
                    ? ""
                    : (incoming.lastExecutedDate != null && !incoming.lastExecutedDate.isEmpty()
                            ? incoming.lastExecutedDate
                            : existingLastDate);

            ScheduleConfig resolved = new ScheduleConfig(
                    id,
                    reqCode,
                    incoming.enabled,
                    incoming.hour,
                    incoming.minute,
                    incoming.repeatDaily,
                    incoming.scheduledDate,
                    incoming.contactName,
                    incoming.phoneNumber,
                    lastExecuted,
                    incoming.updatedAtMs > 0 ? incoming.updatedAtMs : System.currentTimeMillis());

            try {
                JSONObject serialized = toJson(resolved);
                if (existingIndex >= 0) {
                    array.put(existingIndex, serialized);
                } else {
                    array.put(serialized);
                }
                prefs.edit().putString(KEY_SCHEDULES_JSON, array.toString()).apply();
            } catch (JSONException e) {
                Log.e(TAG, "Failed saving schedule", e);
            }
            return resolved;
        }
    }

    public static void setScheduleEnabled(Context context, String id, boolean enabled) {
        if (id == null || id.trim().isEmpty()) {
            return;
        }
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null && id.equals(obj.optString("id", ""))) {
                    try {
                        obj.put("enabled", enabled);
                        obj.put("updatedAtMs", System.currentTimeMillis());
                        array.put(i, obj);
                        prefs.edit().putString(KEY_SCHEDULES_JSON, array.toString()).apply();
                    } catch (JSONException e) {
                        Log.e(TAG, "Failed updating schedule enabled flag", e);
                    }
                    break;
                }
            }
        }
    }

    public static void disableAllSchedules(Context context) {
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null) {
                    try {
                        obj.put("enabled", false);
                        obj.put("updatedAtMs", System.currentTimeMillis());
                        array.put(i, obj);
                    } catch (JSONException ignored) {
                    }
                }
            }
            prefs.edit().putString(KEY_SCHEDULES_JSON, array.toString()).apply();
        }
    }

    public static void deleteSchedule(Context context, String id) {
        if (id == null || id.trim().isEmpty()) {
            return;
        }
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);
            JSONArray next = new JSONArray();
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null && !id.equals(obj.optString("id", ""))) {
                    next.put(obj);
                }
            }
            prefs.edit().putString(KEY_SCHEDULES_JSON, next.toString()).apply();
        }
    }

    public static String formatLocalDate(long timestampMs) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        return sdf.format(new Date(timestampMs));
    }

    /**
     * Atomically checks whether a specific daily repeating schedule already executed
     * on today's local calendar date and reserves today's slot if not.
     */
    public static boolean tryAcquireDailyExecutionSlot(
            Context context,
            String scheduleId,
            String localDate) {
        if (scheduleId == null || scheduleId.trim().isEmpty()) {
            return false;
        }
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readSchedulesArrayLocked(prefs);
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                if (obj != null && scheduleId.equals(obj.optString("id", ""))) {
                    String lastDate = obj.optString("lastExecutedDate", "");
                    if (localDate.equals(lastDate)) {
                        return false;
                    }
                    try {
                        obj.put("lastExecutedDate", localDate);
                        array.put(i, obj);
                        prefs.edit().putString(KEY_SCHEDULES_JSON, array.toString()).apply();
                        return true;
                    } catch (JSONException e) {
                        Log.e(TAG, "Failed reserving daily slot", e);
                        return false;
                    }
                }
            }
            return false;
        }
    }

    public static void appendHistoryEntry(
            Context context,
            String id,
            long timestampMs,
            String localDate,
            String contactName,
            String phoneNumber,
            String status,
            String detail,
            boolean isTestCall,
            boolean deviceLocked) {
        synchronized (LOCK) {
            SharedPreferences prefs = getPrefs(context);
            JSONArray array = readHistoryArrayLocked(prefs);

            JSONObject entry = new JSONObject();
            try {
                entry.put("id", id);
                entry.put("timestamp", timestampMs);
                entry.put("localDate", localDate);
                entry.put("contactName", contactName != null ? contactName : "");
                entry.put("phoneNumber", phoneNumber != null ? phoneNumber : "");
                entry.put("status", status);
                entry.put("detail", detail != null ? detail : "");
                entry.put("isTestCall", isTestCall);
                entry.put("deviceLocked", deviceLocked);
                entry.put("source", "native");

                JSONArray updated = new JSONArray();
                updated.put(entry);
                int limit = Math.min(array.length(), MAX_NATIVE_HISTORY_ENTRIES - 1);
                for (int i = 0; i < limit; i++) {
                    updated.put(array.get(i));
                }

                prefs.edit().putString(KEY_HISTORY_JSON, updated.toString()).apply();
            } catch (JSONException e) {
                Log.e(TAG, "Failed to serialize native call history entry", e);
            }
        }
    }

    public static JSONArray getHistoryEntries(Context context) {
        synchronized (LOCK) {
            return readHistoryArrayLocked(getPrefs(context));
        }
    }

    public static void clearHistoryEntries(Context context) {
        synchronized (LOCK) {
            getPrefs(context).edit().remove(KEY_HISTORY_JSON).apply();
        }
    }

    private static JSONArray readHistoryArrayLocked(SharedPreferences prefs) {
        String raw = prefs.getString(KEY_HISTORY_JSON, "[]");
        try {
            return new JSONArray(raw);
        } catch (JSONException e) {
            Log.w(TAG, "Corrupted native history JSON; resetting", e);
            return new JSONArray();
        }
    }
}
