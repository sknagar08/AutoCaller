import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

const { AutoCallerModule } = NativeModules;

function requireNativeModule() {
  if (!AutoCallerModule) {
    throw new Error(
      'Unable to connect to the phone service. Please restart the app.',
    );
  }
  return AutoCallerModule;
}

export async function scheduleCall(config) {
  return requireNativeModule().scheduleCall(config);
}

export async function cancelSchedule(scheduleId) {
  return requireNativeModule().cancelSchedule(scheduleId);
}

export async function deleteNativeSchedule(scheduleId) {
  return requireNativeModule().deleteSchedule(scheduleId);
}

export async function cancelCall() {
  return requireNativeModule().cancelCall();
}

export async function getNativeSchedules() {
  return requireNativeModule().getNativeSchedules();
}

export async function openDatePicker(year, monthZeroBased, dayOfMonth) {
  return requireNativeModule().openDatePicker(year, monthZeroBased, dayOfMonth);
}

export async function checkPermissions() {
  return requireNativeModule().checkPermissions();
}

export async function getDeviceContacts() {
  return requireNativeModule().getContacts();
}

export async function getNativeCallHistory() {
  return requireNativeModule().getNativeCallHistory();
}

export async function clearNativeCallHistory() {
  return requireNativeModule().clearNativeCallHistory();
}

export async function triggerTestCallNow(phoneNumber, contactName) {
  return requireNativeModule().triggerTestCallNow(phoneNumber, contactName);
}

export async function openExactAlarmSettings() {
  return requireNativeModule().openExactAlarmSettings();
}

export async function openAppSettings() {
  return requireNativeModule().openAppSettings();
}

export async function requestCallPhonePermission() {
  if (Platform.OS !== 'android') {
    return 'granted';
  }
  const results = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.CALL_PHONE,
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
  ]);
  const callRes = results[PermissionsAndroid.PERMISSIONS.CALL_PHONE];
  const stateRes = results[PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE];
  if (
    callRes === PermissionsAndroid.RESULTS.GRANTED &&
    stateRes === PermissionsAndroid.RESULTS.GRANTED
  ) {
    return PermissionsAndroid.RESULTS.GRANTED;
  }
  if (
    callRes === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
    stateRes === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
  ) {
    return PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
  }
  return PermissionsAndroid.RESULTS.DENIED;
}

export async function requestReadContactsPermission() {
  if (Platform.OS !== 'android') {
    return false;
  }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
    {
      title: 'Allow Contacts Access',
      message:
        'Allow access to pick someone from your contacts. You can also enter a phone number manually.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not Now',
    },
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function requestPostNotificationsPermission() {
  if (Platform.OS !== 'android' || Platform.Version < 33) {
    return true;
  }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    {
      title: 'Allow Notifications',
      message:
        'Notifications let Auto Caller remind you if a scheduled call needs your confirmation.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not Now',
    },
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}
