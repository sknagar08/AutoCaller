# Auto Caller

A personal-use **bare React Native (`0.88.1`, JavaScript)** Android application with **pure Java** native Android integration (`com.autocaller.*`) for scheduling multiple daily repeating or custom-date outgoing phone calls using `AlarmManager.setExactAndAllowWhileIdle()`, `BroadcastReceiver`, `TelecomManager.placeCall()`, and `AsyncStorage`.

> **Important Android Reality & Honesty Notice:**
> Modern Android (Android 12 through Android 16) enforces strict background execution, lock-screen, and default-dialer restrictions. Whether `TelecomManager.placeCall()` from a background `BroadcastReceiver` places a cellular call unattended while the phone is locked depends on your Android OS version, OEM ROM policies, and keyguard state. **Verify unattended locked-screen behavior directly on your physical phone before relying on it.** Whenever direct background placement is blocked or fails, Auto Caller logs the exact status, sends a notification, and provides a one-tap confirmation fallback (`CallFallbackActivity`).

---

## Features

- **Startup Permission Gate (`PermissionsGateScreen`):**
  On first launch, Auto Caller guides you through granting required access (**Phone Access** for placing calls and detecting ongoing calls, **Alarms & Reminders** on Android 12+, and **Notifications** on Android 13+) before entering the app. **Contacts** permission is optional and never blocks entering or using the app.
- **2-Tab Floating Bottom Navigation:**
  Clean floating rounded bottom bar with **Home** and **History** tabs, custom geometric icons (including an anticlockwise arrow + clock-hands History icon), and press ripple disabled.
- **Multiple Scheduled Calls (`HomeScreen`):**
  - View all active and paused scheduled calls in one list, sorted chronologically by next/target date and time.
  - Each row shows the call time, repeat label (`Every day` or the scheduled date) paired with the contact name (or phone number fallback), and a toggle switch.
  - Tap the blue **`+`** button in the top-right header to create a new call, or tap any row to edit or delete it.
  - Prevents toggling on a custom-date schedule whose date and time has already passed.
  - Enforces at least a **5-minute gap** between active scheduled calls (across daily and custom-date combinations).
- **Bottom-Sheet Schedule Editor (`ScheduleEditModal`):**
  - Top-left **Cancel** and top-right **Save** buttons, with a live centered countdown (`Call in 5 hours 42 minutes`).
  - Infinitely scrollable 3-column wheel time picker (`Hour` `01`–`12`, `Minute` `00`–`59`, `AM`/`PM`; default `5:00 AM`).
  - **Every day** and **Custom date** chips; choosing **Custom date** reveals `Today` / `Tomorrow` quick chips and a **Pick Date** button opening Android's native `DatePickerDialog` (restricted to today or future dates).
  - Manual **Name** and **Phone number** inputs plus an on-demand **Choose from Contacts** picker (requests `READ_CONTACTS` only when tapped).
  - Automatic layout resizing via React Native's built-in `KeyboardAvoidingView`.
- **Ongoing-Call Protection & Failure Notifications:**
  - Before dialing, Auto Caller checks `TelecomManager.isInCall()` / `TelephonyManager.getCallState()` and skips starting a scheduled call if you are already on another call.
  - Any background scheduled call failure (already on another call, no SIM, airplane mode, no mobile signal, invalid number, or OS-blocked placement) posts a high-priority notification with the target contact/number.
- **Custom Alert Dialog (`AppAlert`):**
  Uniform rounded modal dialogs with a primary filled action button and red text-only cancel/secondary buttons.
- **Call History (`HistoryScreen`):**
  Synced between native Device-Protected storage and `AsyncStorage`, filterable by `All`, `Scheduled`, `Tests`, and `Issues`.

---

## Tech Stack

- **React Native:** `0.88.1` (New Architecture enabled, Hermes JS engine, pure JavaScript source)
- **Navigation & UI:** `@react-navigation/native`, `@react-navigation/bottom-tabs`, `react-native-screens`, `react-native-safe-area-context`
- **Local Storage:** `@react-native-async-storage/async-storage` mirrored to native Device-Protected `SharedPreferences` (no backend, cloud DB, Firebase, or SQLite)
- **Native Android:** Pure Java (`MainActivity.java`, `MainApplication.java`, `AutoCallerModule.java`, receivers, and helpers — no Kotlin app files)

---

## Project Structure

```text
AutoCaller/
├── App.js                                         # Root state, permission gate, 2-tab navigator, modal coordination
├── index.js
├── app.json
├── package.json
├── __tests__/
│   ├── App.test.js                                # Root, gate, HomeScreen, AppAlert, and TimeWheelPicker tests
│   └── timeUtils.test.js                          # Formatting, normalization, sorting, past-time, and 5-min conflict tests
├── src/
│   ├── components/
│   │   ├── AppAlert.js                            # Custom alert modal provider & hook (primary filled + red text buttons)
│   │   ├── ScheduleEditModal.js                   # Bottom-sheet schedule editor + searchable contacts sub-modal
│   │   ├── ScreenHeader.js                        # Shared top header
│   │   ├── StatusPill.js                          # Status badge pill
│   │   ├── TabIcon.js                             # Custom Home & History tab icons
│   │   └── TimeWheelPicker.js                     # Virtualized infinite Hour/Minute + AM/PM wheel picker
│   ├── native/
│   │   └── AutoCallerNative.js                    # JS wrapper for AutoCallerModule & PermissionsAndroid
│   ├── screens/
│   │   ├── HomeScreen.js                          # Sorted multi-schedule list with '+' button & toggles
│   │   ├── HistoryScreen.js                       # Synced call attempt log with filters
│   │   └── PermissionsGateScreen.js               # Startup required-permissions onboarding screen
│   ├── storage/
│   │   └── callerStorage.js                       # AsyncStorage persistence + native schedule/history sync
│   ├── theme/
│   │   └── colors.js
│   └── utils/
│       └── timeUtils.js                           # Time/date math, sorting, countdowns, 5-min gap checks, status labels
└── android/
    ├── build.gradle
    ├── gradle.properties
    ├── settings.gradle
    └── app/
        ├── build.gradle                           # Debug (all 4 ABIs) vs Release (ARM-only split APKs)
        ├── proguard-rules.pro
        └── src/
            ├── main/
            │   ├── AndroidManifest.xml
            │   ├── java/com/autocaller/
            │   │   ├── MainApplication.java       # Registers AutoCallerPackage
            │   │   ├── MainActivity.java          # super.onCreate(null) for react-native-screens
            │   │   ├── AutoCallerPackage.java     # BaseReactPackage registration
            │   │   ├── AutoCallerModule.java      # Native module bridge methods
            │   │   ├── ScheduleConfig.java        # Immutable schedule model (5:00 AM default)
            │   │   ├── NativeCallStorage.java     # Device-Protected SharedPreferences for schedules & history
            │   │   ├── AlarmScheduler.java        # Distinct PendingIntents via setExactAndAllowWhileIdle()
            │   │   ├── CallAlarmReceiver.java     # Validates, prevents duplicates, reschedules, dispatches call
            │   │   ├── BootReceiver.java          # Restores alarms after boot, update, clock/timezone/perm changes
            │   │   ├── CallEligibilityValidator.java # Number, permission, SIM, airplane, network & active-call checks
            │   │   ├── CallInitiator.java         # TelecomManager.placeCall() + failure/fallback notifications
            │   │   ├── CallNotificationHelper.java # High-priority failure alerts & tap-to-call fallback notifications
            │   │   └── CallFallbackActivity.java  # Foreground tap-to-call fallback Activity
            │   └── res/
            │       ├── mipmap-anydpi-v26/         # Adaptive icon XMLs
            │       ├── mipmap-{mdpi..xxxhdpi}/    # Launcher icons (ic_launcher, ic_launcher_round, foreground)
            │       └── values/                    # colors.xml, strings.xml, styles.xml
            └── test/java/com/autocaller/
                └── AutoCallerLogicTest.java       # JVM JUnit tests for scheduling & number normalization
```

---

## Prerequisites & Environment Setup

- **Node.js:** `>= 22.11.0`
- **JDK:** OpenJDK 21 or 25 (Android Studio's bundled JBR works cleanly)
- **Android SDK:** `compileSdk 37` / `targetSdk 36`, `build-tools 37.0.0`, `platform-tools` (`adb`), NDK `27.1.12297006`, CMake `3.22.1`
- **Windows Note:** In PowerShell, use `npm.cmd` and `npx.cmd` if `.ps1` script execution is restricted.

### 1. Install JavaScript Dependencies

```bash
cd AutoCaller
npm install
```

### 2. Configure `android/local.properties`

Ensure `android/local.properties` points to your Android SDK:

```properties
sdk.dir=C\:\\Users\\<YOUR_USER>\\AppData\\Local\\Android\\Sdk
```

### 3. Set Terminal Environment Variables (Windows `cmd.exe`)

Run in your Command Prompt session (or add permanently to Windows User Environment Variables):

```bat
set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr
set ANDROID_HOME=C:\Users\sunil\AppData\Local\Android\Sdk
set PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator;%PATH%
```

Verify with `java -version` and `adb version`.

---

## Running in Development Mode

Debug builds keep all **4 CPU architectures** (`armeabi-v7a`, `arm64-v8a`, `x86`, `x86_64`), so you can develop and test on either a PC emulator or a physical phone via USB.

1. Connect a physical Android device with **USB Debugging** enabled (`adb devices`), or start an Android Studio AVD emulator.
2. **Terminal 1** — start Metro bundler:
   ```bat
   cd C:\Users\sunil\Downloads\Projects\AutoCaller
   npm start
   ```
3. **Terminal 2** — build and launch the debug app (with `JAVA_HOME`, `ANDROID_HOME`, and `PATH` set):
   ```bat
   cd C:\Users\sunil\Downloads\Projects\AutoCaller
   npm run android
   ```
   If Metro cannot connect over USB on a physical device, forward port `8081`:
   ```bat
   adb reverse tcp:8081 tcp:8081
   ```

> **Note:** An Android emulator has no real cellular SIM/carrier radio—use a physical Android phone with an active SIM card to test real calling behavior.

---

## Building & Installing Standalone Release APKs

### Debug vs. Release APK Architecture

In `android/app/build.gradle`, `splits.abi` is automatically enabled **only** for release tasks (`assembleRelease`), excluding emulator-only `x86` / `x86_64` binaries and producing compact physical-device APKs:

| Output File | Target Devices | Approximate Size |
|---|---|---|
| `android/app/build/outputs/apk/release/app-arm64-v8a-release.apk` | Modern 64-bit Android phones (**recommended**) | ~24.8 MB (`25,965,837` bytes) |
| `android/app/build/outputs/apk/release/app-armeabi-v7a-release.apk` | Older 32-bit ARM Android phones | ~20.4 MB (`21,357,109` bytes) |

Release APKs embed the compiled Hermes JavaScript bundle directly inside the APK—**no Metro server or USB cable is needed after installation.**

### Build the Release APKs

From `android/` in Windows PowerShell:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat assembleRelease --no-daemon --max-workers=1
```

*(Using `--max-workers=1` avoids Windows file-lock contention during CMake configure.)*

### Option A: Install via USB (`adb`)

```bat
adb install -r android\app\build\outputs\apk\release\app-arm64-v8a-release.apk
```

*(If replacing a differently signed debug install fails, run `adb uninstall com.autocaller` first.)*

### Option B: Install Directly on Phone (No PC Needed)

1. Copy `app-arm64-v8a-release.apk` to your phone (USB file transfer, Nearby Share, Drive, etc.).
2. Tap the APK in your phone's **Files** app.
3. Allow **Install unknown apps** if prompted, and confirm Play Protect's **Install anyway** prompt for personal sideloaded builds.

> **Signing Note:** `android/app/build.gradle` currently signs `release` with `debug.keystore` for personal convenience. For long-term personal upgrades or custom signing, generate your own keystore with `keytool` and update `signingConfigs` in `android/app/build.gradle`.

---

## Native Android Architecture & Permissions

### Native Module (`AutoCallerModule.java`)
Exposed to React Native via `AutoCallerPackage` (`BaseReactPackage` for RN 0.88 New Architecture interop):
- `scheduleCall(config)` — validates time/date/number, stores schedule in Device-Protected `SharedPreferences`, and registers an exact alarm via `AlarmScheduler`.
- `cancelSchedule(scheduleId)` / `deleteSchedule(scheduleId)` / `cancelCall()` — cancels individual or all `PendingIntent`s.
- `getNativeSchedules()` — returns native schedule states so JS `AsyncStorage` syncs after background one-time executions or reboots.
- `openDatePicker(year, monthZeroBased, dayOfMonth)` — opens native Android `DatePickerDialog` with `minDate = today`.
- `checkPermissions()` — returns grant status for `CALL_PHONE`, `READ_PHONE_STATE`, `READ_CONTACTS`, `POST_NOTIFICATIONS`, `canScheduleExactAlarms`, battery optimization, SIM readiness, airplane mode, and default dialer status.
- `getContacts()` — queries `ContactsContract.CommonDataKinds.Phone` on an executor thread when `READ_CONTACTS` is granted.
- `getNativeCallHistory()` / `clearNativeCallHistory()` — syncs background call attempt records into `AsyncStorage`.
- `triggerTestCallNow(phoneNumber, contactName)` — triggers immediate call validation and `TelecomManager.placeCall()`.
- `openExactAlarmSettings()`, `openBatteryOptimizationSettings()`, `openAppSettings()`.

### Permissions Declared (`AndroidManifest.xml`)

| Permission | Purpose | When Requested |
|---|---|---|
| `CALL_PHONE` | Required by `TelecomManager.placeCall()` | Startup Permission Gate (grouped with `READ_PHONE_STATE`) |
| `READ_PHONE_STATE` | Detects ongoing calls (`TelecomManager.isInCall()` / `TelephonyManager.getCallState()`) and cellular `ServiceState` | Startup Permission Gate (same Phone prompt as `CALL_PHONE`) |
| `SCHEDULE_EXACT_ALARM` | Required on Android 12+ for `setExactAndAllowWhileIdle()` | Startup Permission Gate → opens Android *Alarms & reminders* settings |
| `POST_NOTIFICATIONS` | Required on Android 13+ to display failure & tap-to-call fallback alerts | Startup Permission Gate |
| `RECEIVE_BOOT_COMPLETED` | Allows `BootReceiver` (`directBootAware="true"`) to restore alarms after reboot, app update, or clock/timezone changes | Manifest normal permission (automatic) |
| `READ_CONTACTS` | Powers the **Choose from Contacts** picker | **Optional** — requested only when tapping **Choose from Contacts** |

### Why Device-Protected Storage Is Used
After a reboot before first PIN/pattern unlock (Direct Boot mode), credential-encrypted storage—including `AsyncStorage`—is unavailable. `NativeCallStorage.java` persists schedules and background call logs in `createDeviceProtectedStorageContext().getSharedPreferences(...)` so `BootReceiver` and `CallAlarmReceiver` work across reboots and locked states, then reconciles back into `AsyncStorage` when the app opens or resumes.

### Call Status Accuracy & Fallback
- `TelecomManager.placeCall()` returns `void` and only hands initiation to Android Telecom (`INITIATED_TO_TELECOM`, displayed as **Call Started**). Android does not expose remote party answer status to non-default dialers (`TelephonyManager.CALL_STATE_OFFHOOK` fires as soon as dialing begins).
- Auto Caller never uses Accessibility Services, `SYSTEM_ALERT_WINDOW` overlays, root, or hidden APIs. If background `placeCall()` throws `SecurityException` or fails, `CallNotificationHelper` posts a high-priority notification opening `CallFallbackActivity` so you can complete the call with one tap.

---

## Testing & Known Limitations

### Automated Verification
- **ESLint (`npx.cmd eslint App.js src __tests__`):** 0 errors, 0 warnings.
- **Jest (`npm.cmd test -- --watchAll=false`):** 2 suites, 12 tests passed (`__tests__/timeUtils.test.js`, `__tests__/App.test.js`).
- **Android JUnit (`.\gradlew.bat testDebugUnitTest`):** `AutoCallerLogicTest` passed (phone normalization, daily & dated trigger computation, drift guard).
- **Release Build (`.\gradlew.bat assembleRelease`):** Built `app-arm64-v8a-release.apk` and `app-armeabi-v7a-release.apk` (`lintVitalRelease` passed).

### Physical Device Testing Checklist
Test these directly on your physical Android phone with an active SIM card:
1. **First-launch permission gate:** Grant Phone Access, Alarms & Reminders, and Notifications; verify app opens into Home + History tabs even if Contacts is not granted.
2. **Create daily & dated schedules:** Verify 5-minute conflict warning when scheduling two calls within 5 minutes, and past-time warning when toggling an expired dated call.
3. **Background & locked screen:** Schedule a call 6+ minutes ahead, swipe app from Recents (do not Force Stop), lock screen, and verify whether your ROM initiates directly via Telecom or posts the tap-to-call notification.
4. **Already on another call:** Place/receive a call first and let a scheduled alarm fire -> verify Auto Caller skips dialing (`Busy (On Another Call)`) and sends a notification.
5. **Doze mode test (ADB):**
   ```bat
   adb shell dumpsys battery unplug
   adb shell dumpsys deviceidle force-idle
   ```
   Restore afterwards with `adb shell dumpsys battery reset`.
6. **Reboot & clock/timezone change:** Reboot the phone (`adb reboot`) with an active schedule, and test changing device time/timezone -> verify `BootReceiver` restores the alarm.
7. **Missing SIM / Airplane mode:** Enable Airplane mode and test -> verify `Airplane Mode On` is logged in History and a failure notification is sent.

### Known Android Limitations
- **Force Stop:** Force-stopping Auto Caller in Android App Info cancels all `AlarmManager` alarms and blocks `BOOT_COMPLETED` until you manually reopen the app.
- **OEM Battery Savers:** Some devices (Xiaomi/HyperOS, Oppo/ColorOS, Vivo, Samsung) aggressively throttle background alarms unless Battery Usage for Auto Caller is set to **Unrestricted** in Android App Info.
- **Dual SIM without default SIM:** If two SIMs are installed with no default calling SIM selected in Android Settings, Telecom may prompt for SIM selection.
