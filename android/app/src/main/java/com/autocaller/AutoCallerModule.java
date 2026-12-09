package com.autocaller;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DatePickerDialog;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.UiThreadUtil;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * React Native Java Native Module exposing multi-schedule management, cancellation,
 * native DatePickerDialog, permission checks, Android Contacts querying, and history sync.
 */
public class AutoCallerModule extends ReactContextBaseJavaModule {
    public static final String MODULE_NAME = "AutoCallerModule";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private final ReactApplicationContext reactContext;

    public AutoCallerModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @NonNull
    @Override
    public String getName() {
        return MODULE_NAME;
    }

    @ReactMethod
    public void scheduleCall(ReadableMap configMap, Promise promise) {
        try {
            String id = configMap.hasKey("id") && !configMap.isNull("id")
                    ? configMap.getString("id")
                    : "";
            boolean enabled = !configMap.hasKey("enabled") || configMap.getBoolean("enabled");
            int hour = configMap.hasKey("hour")
                    ? configMap.getInt("hour")
                    : ScheduleConfig.DEFAULT_HOUR;
            int minute = configMap.hasKey("minute")
                    ? configMap.getInt("minute")
                    : ScheduleConfig.DEFAULT_MINUTE;
            boolean repeatDaily = !configMap.hasKey("repeatDaily")
                    || configMap.getBoolean("repeatDaily");
            String scheduledDate = configMap.hasKey("scheduledDate") && !configMap.isNull("scheduledDate")
                    ? configMap.getString("scheduledDate")
                    : "";
            String contactName = configMap.hasKey("contactName") && !configMap.isNull("contactName")
                    ? configMap.getString("contactName")
                    : "";
            String phoneNumber = configMap.hasKey("phoneNumber") && !configMap.isNull("phoneNumber")
                    ? configMap.getString("phoneNumber")
                    : "";
            boolean resetDailyGuard = !configMap.hasKey("resetDailyGuard")
                    || configMap.getBoolean("resetDailyGuard");

            if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
                promise.reject("INVALID_TIME", "Please select a valid time.");
                return;
            }

            String normalized = CallEligibilityValidator.normalizePhoneNumber(phoneNumber);
            if (enabled && normalized.isEmpty()) {
                promise.reject(
                        "INVALID_NUMBER",
                        "Please choose or enter a valid phone number before turning on this schedule.");
                return;
            }

            String numberToPersist = normalized.isEmpty()
                    ? (phoneNumber != null ? phoneNumber.trim() : "")
                    : normalized;

            ScheduleConfig candidate = new ScheduleConfig(
                    id,
                    0,
                    enabled,
                    hour,
                    minute,
                    repeatDaily,
                    repeatDaily ? "" : (scheduledDate != null ? scheduledDate.trim() : ""),
                    contactName != null ? contactName.trim() : "",
                    numberToPersist,
                    "",
                    System.currentTimeMillis());

            // Validate future time for enabled dated schedules before persisting as enabled.
            if (enabled && !candidate.repeatDaily) {
                long targetMs = AlarmScheduler.computeTriggerMillisForConfig(
                        candidate, System.currentTimeMillis(), false);
                if (targetMs <= 0L) {
                    promise.reject("INVALID_DATE", "Please choose a valid date.");
                    return;
                }
                if (targetMs <= System.currentTimeMillis()) {
                    promise.reject(
                            "PAST_TIME",
                            "You can only schedule calls for a future date and time.");
                    return;
                }
            }

            ScheduleConfig persisted = NativeCallStorage.upsertSchedule(
                    reactContext, candidate, resetDailyGuard);
            AlarmScheduler.ScheduleResult result = AlarmScheduler.scheduleAlarm(
                    reactContext, persisted, false);

            if (enabled && !result.scheduled) {
                NativeCallStorage.setScheduleEnabled(reactContext, persisted.id, false);
            }

            WritableMap out = Arguments.createMap();
            out.putString("id", persisted.id);
            out.putInt("requestCode", persisted.requestCode);
            out.putBoolean("scheduled", result.scheduled);
            out.putBoolean("enabled", result.scheduled && enabled);
            out.putDouble("nextTriggerTimestamp", (double) result.nextTriggerMillis);
            out.putString("nextTriggerFormatted", result.nextTriggerFormatted);
            out.putBoolean("canScheduleExactAlarms", result.canScheduleExactAlarms);
            out.putString("errorCode", result.errorCode);
            out.putString("message", result.message);
            out.putString("normalizedNumber", numberToPersist);
            promise.resolve(out);
        } catch (Exception e) {
            promise.reject("SCHEDULE_ERROR", "Could not schedule the call. Please try again.", e);
        }
    }

    @ReactMethod
    public void cancelSchedule(String scheduleId, Promise promise) {
        try {
            ScheduleConfig existing = NativeCallStorage.findScheduleById(reactContext, scheduleId);
            if (existing != null) {
                AlarmScheduler.cancelAlarm(reactContext, existing);
                NativeCallStorage.setScheduleEnabled(reactContext, scheduleId, false);
            }
            WritableMap out = Arguments.createMap();
            out.putString("id", scheduleId);
            out.putBoolean("cancelled", true);
            out.putBoolean("enabled", false);
            promise.resolve(out);
        } catch (Exception e) {
            promise.reject("CANCEL_ERROR", "Could not pause this scheduled call.", e);
        }
    }

    @ReactMethod
    public void deleteSchedule(String scheduleId, Promise promise) {
        try {
            ScheduleConfig existing = NativeCallStorage.findScheduleById(reactContext, scheduleId);
            if (existing != null) {
                AlarmScheduler.cancelAlarm(reactContext, existing);
            }
            NativeCallStorage.deleteSchedule(reactContext, scheduleId);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("DELETE_ERROR", "Could not delete this scheduled call.", e);
        }
    }

    @ReactMethod
    public void cancelCall(Promise promise) {
        try {
            AlarmScheduler.cancelAllAlarms(reactContext);
            NativeCallStorage.disableAllSchedules(reactContext);
            WritableMap out = Arguments.createMap();
            out.putBoolean("cancelled", true);
            out.putBoolean("enabled", false);
            promise.resolve(out);
        } catch (Exception e) {
            promise.reject("CANCEL_ERROR", "Could not pause scheduled calls.", e);
        }
    }

    @ReactMethod
    public void getNativeSchedules(Promise promise) {
        try {
            List<ScheduleConfig> list = NativeCallStorage.loadAllSchedules(reactContext);
            WritableArray out = Arguments.createArray();
            long now = System.currentTimeMillis();
            for (ScheduleConfig config : list) {
                WritableMap map = Arguments.createMap();
                map.putString("id", config.id);
                map.putInt("requestCode", config.requestCode);
                map.putBoolean("enabled", config.enabled);
                map.putInt("hour", config.hour);
                map.putInt("minute", config.minute);
                map.putBoolean("repeatDaily", config.repeatDaily);
                map.putString("scheduledDate", config.scheduledDate);
                map.putString("contactName", config.contactName);
                map.putString("phoneNumber", config.phoneNumber);
                map.putString("lastExecutedDate", config.lastExecutedDate);
                map.putDouble("updatedAt", (double) config.updatedAtMs);
                map.putBoolean("alarmRegistered", AlarmScheduler.isAlarmRegistered(reactContext, config));
                long nextMs = config.enabled && config.hasPhoneNumber()
                        ? AlarmScheduler.computeTriggerMillisForConfig(config, now, false)
                        : 0L;
                map.putDouble("nextTriggerTimestamp", (double) Math.max(0L, nextMs));
                out.pushMap(map);
            }
            promise.resolve(out);
        } catch (Exception e) {
            promise.reject("READ_SCHEDULES_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void openDatePicker(int year, int monthZeroBased, int dayOfMonth, Promise promise) {
        Activity activity = reactContext.getCurrentActivity();
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Unable to open calendar right now.");
            return;
        }

        UiThreadUtil.runOnUiThread(() -> {
            AtomicBoolean settled = new AtomicBoolean(false);
            Calendar today = Calendar.getInstance();
            today.set(Calendar.HOUR_OF_DAY, 0);
            today.set(Calendar.MINUTE, 0);
            today.set(Calendar.SECOND, 0);
            today.set(Calendar.MILLISECOND, 0);

            DatePickerDialog dialog = new DatePickerDialog(
                    activity,
                    (view, pickedYear, pickedMonthZero, pickedDay) -> {
                        if (settled.compareAndSet(false, true)) {
                            String dateStr = String.format(
                                    Locale.US,
                                    "%04d-%02d-%02d",
                                    pickedYear,
                                    pickedMonthZero + 1,
                                    pickedDay);
                            WritableMap res = Arguments.createMap();
                            res.putBoolean("cancelled", false);
                            res.putString("dateString", dateStr);
                            res.putInt("year", pickedYear);
                            res.putInt("month", pickedMonthZero + 1);
                            res.putInt("day", pickedDay);
                            promise.resolve(res);
                        }
                    },
                    year,
                    monthZeroBased,
                    dayOfMonth);

            dialog.getDatePicker().setMinDate(today.getTimeInMillis());
            dialog.setOnCancelListener(d -> {
                if (settled.compareAndSet(false, true)) {
                    WritableMap res = Arguments.createMap();
                    res.putBoolean("cancelled", true);
                    promise.resolve(res);
                }
            });
            dialog.show();
        });
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    public void checkPermissions(Promise promise) {
        try {
            boolean callPhone = ContextCompat.checkSelfPermission(
                    reactContext, Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED;
            boolean readContacts = ContextCompat.checkSelfPermission(
                    reactContext, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
            boolean readPhoneState = ContextCompat.checkSelfPermission(
                    reactContext, Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED;
            boolean postNotifications = CallNotificationHelper.canPostNotifications(reactContext);
            boolean exactAlarms = AlarmScheduler.canScheduleExactAlarms(reactContext);

            boolean ignoringBatteryOpt = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) reactContext.getSystemService(Context.POWER_SERVICE);
                ignoringBatteryOpt = pm != null && pm.isIgnoringBatteryOptimizations(reactContext.getPackageName());
            }

            boolean airplaneMode = CallEligibilityValidator.isAirplaneModeOn(reactContext);
            boolean simReady = CallEligibilityValidator.hasSimOrCallAccount(reactContext);

            int accountCount = 0;
            boolean hasDefaultAccount = false;
            boolean isDefaultDialer = false;

            TelecomManager telecom = (TelecomManager) reactContext.getSystemService(Context.TELECOM_SERVICE);
            if (telecom != null) {
                String defaultDialer = telecom.getDefaultDialerPackage();
                isDefaultDialer = reactContext.getPackageName().equals(defaultDialer);

                if (readPhoneState) {
                    try {
                        List<PhoneAccountHandle> accounts = telecom.getCallCapablePhoneAccounts();
                        accountCount = accounts != null ? accounts.size() : 0;
                        hasDefaultAccount = telecom.getDefaultOutgoingPhoneAccount("tel") != null;
                    } catch (SecurityException ignored) {
                    }
                }
            }

            WritableMap out = Arguments.createMap();
            out.putBoolean("callPhoneGranted", callPhone);
            out.putBoolean("readContactsGranted", readContacts);
            out.putBoolean("readPhoneStateGranted", readPhoneState);
            out.putBoolean("postNotificationsGranted", postNotifications);
            out.putBoolean("canScheduleExactAlarms", exactAlarms);
            out.putBoolean("ignoringBatteryOptimizations", ignoringBatteryOpt);
            out.putBoolean("hasSimReady", simReady);
            out.putBoolean("isAirplaneModeOn", airplaneMode);
            out.putInt("callCapableAccountCount", accountCount);
            out.putBoolean("hasDefaultOutgoingAccount", hasDefaultAccount);
            out.putBoolean("isDefaultDialer", isDefaultDialer);
            out.putInt("androidSdkInt", Build.VERSION.SDK_INT);
            out.putString("androidRelease", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "");
            out.putString("deviceManufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
            out.putString("deviceModel", Build.MODEL != null ? Build.MODEL : "");
            promise.resolve(out);
        } catch (Exception e) {
            promise.reject("CHECK_PERMISSIONS_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void getContacts(Promise promise) {
        if (ContextCompat.checkSelfPermission(reactContext, Manifest.permission.READ_CONTACTS)
                != PackageManager.PERMISSION_GRANTED) {
            promise.reject("PERMISSION_DENIED", "Contacts access hasn't been allowed yet.");
            return;
        }

        EXECUTOR.execute(() -> {
            WritableArray contacts = Arguments.createArray();
            Set<String> seen = new HashSet<>();
            ContentResolver resolver = reactContext.getContentResolver();

            String[] projection = new String[]{
                    ContactsContract.CommonDataKinds.Phone._ID,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY,
                    ContactsContract.CommonDataKinds.Phone.NUMBER,
                    ContactsContract.CommonDataKinds.Phone.TYPE,
                    ContactsContract.CommonDataKinds.Phone.LABEL
            };

            try (Cursor cursor = resolver.query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    projection,
                    ContactsContract.CommonDataKinds.Phone.HAS_PHONE_NUMBER + " > 0",
                    null,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY + " ASC")) {

                if (cursor != null) {
                    int idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone._ID);
                    int nameIdx = cursor.getColumnIndex(
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY);
                    int numberIdx = cursor.getColumnIndex(
                            ContactsContract.CommonDataKinds.Phone.NUMBER);
                    int typeIdx = cursor.getColumnIndex(
                            ContactsContract.CommonDataKinds.Phone.TYPE);
                    int labelIdx = cursor.getColumnIndex(
                            ContactsContract.CommonDataKinds.Phone.LABEL);

                    while (cursor.moveToNext()) {
                        String id = idIdx >= 0 ? cursor.getString(idIdx) : "";
                        String name = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                        String rawNumber = numberIdx >= 0 ? cursor.getString(numberIdx) : "";
                        String normalized = CallEligibilityValidator.normalizePhoneNumber(rawNumber);
                        if (normalized.isEmpty()) {
                            continue;
                        }

                        String dedupKey = (name != null ? name.trim().toLowerCase() : "") + "|" + normalized;
                        if (seen.contains(dedupKey)) {
                            continue;
                        }
                        seen.add(dedupKey);

                        int type = typeIdx >= 0 ? cursor.getInt(typeIdx)
                                : ContactsContract.CommonDataKinds.Phone.TYPE_OTHER;
                        String customLabel = labelIdx >= 0 ? cursor.getString(labelIdx) : null;
                        CharSequence typeLabel = ContactsContract.CommonDataKinds.Phone.getTypeLabel(
                                reactContext.getResources(), type, customLabel);

                        WritableMap item = Arguments.createMap();
                        item.putString("id", id != null ? id : dedupKey);
                        item.putString("name", name != null && !name.trim().isEmpty() ? name.trim() : normalized);
                        item.putString("phoneNumber", normalized);
                        item.putString("rawNumber", rawNumber != null ? rawNumber.trim() : normalized);
                        item.putString("typeLabel", typeLabel != null ? typeLabel.toString() : "Phone");
                        contacts.pushMap(item);
                    }
                }
                promise.resolve(contacts);
            } catch (Exception e) {
                promise.reject("CONTACTS_QUERY_ERROR", "Couldn't load your contacts right now.", e);
            }
        });
    }

    @ReactMethod
    public void getNativeCallHistory(Promise promise) {
        try {
            JSONArray jsonArray = NativeCallStorage.getHistoryEntries(reactContext);
            WritableArray result = Arguments.createArray();
            for (int i = 0; i < jsonArray.length(); i++) {
                JSONObject obj = jsonArray.getJSONObject(i);
                WritableMap map = Arguments.createMap();
                map.putString("id", obj.optString("id", ""));
                map.putDouble("timestamp", obj.optDouble("timestamp", 0));
                map.putString("localDate", obj.optString("localDate", ""));
                map.putString("contactName", obj.optString("contactName", ""));
                map.putString("phoneNumber", obj.optString("phoneNumber", ""));
                map.putString("status", obj.optString("status", ""));
                map.putString("detail", obj.optString("detail", ""));
                map.putBoolean("isTestCall", obj.optBoolean("isTestCall", false));
                map.putBoolean("deviceLocked", obj.optBoolean("deviceLocked", false));
                map.putString("source", obj.optString("source", "native"));
                result.pushMap(map);
            }
            promise.resolve(result);
        } catch (Exception e) {
            promise.reject("HISTORY_READ_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void clearNativeCallHistory(Promise promise) {
        try {
            NativeCallStorage.clearHistoryEntries(reactContext);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("HISTORY_CLEAR_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void triggerTestCallNow(String phoneNumber, String contactName, Promise promise) {
        try {
            CallInitiator.CallAttemptResult result = CallInitiator.attemptCall(
                    reactContext,
                    phoneNumber,
                    contactName,
                    true,
                    false,
                    true);
            WritableMap out = Arguments.createMap();
            out.putBoolean("initiated", result.initiated);
            out.putBoolean("fallbackPosted", result.fallbackPosted);
            out.putString("status", result.status);
            out.putString("detail", result.detail);
            out.putBoolean("deviceLocked", result.deviceLocked);
            out.putDouble("timestamp", (double) result.timestamp);
            promise.resolve(out);
        } catch (Exception e) {
            promise.reject("TEST_CALL_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void openExactAlarmSettings(Promise promise) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + reactContext.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + reactContext.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            promise.resolve(true);
        } catch (Exception e) {
            openAppSettings(promise);
        }
    }

    @ReactMethod
    public void openBatteryOptimizationSettings(Promise promise) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + reactContext.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            promise.resolve(true);
        } catch (Exception e) {
            openAppSettings(promise);
        }
    }

    @ReactMethod
    public void openAppSettings(Promise promise) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + reactContext.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("OPEN_SETTINGS_ERROR", e.getMessage(), e);
        }
    }
}
