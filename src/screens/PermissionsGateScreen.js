import React, { useState } from 'react';
import {
  PermissionsAndroid,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusPill } from '../components/StatusPill';
import {
  openAppSettings,
  openExactAlarmSettings,
  requestCallPhonePermission,
  requestPostNotificationsPermission,
} from '../native/AutoCallerNative';
import { COLORS } from '../theme/colors';

/**
 * Shown on startup until all required permissions (Phone Calls/State, Alarms & Reminders,
 * and Notifications on Android 13+) are granted. Contacts access remains optional.
 */
export function PermissionsGateScreen({ permissions, onRefresh }) {
  const [busy, setBusy] = useState(false);

  const phoneGranted = Boolean(
    permissions?.callPhoneGranted && permissions?.readPhoneStateGranted,
  );
  const alarmsGranted = Boolean(permissions?.canScheduleExactAlarms);
  const notificationsGranted = Boolean(permissions?.postNotificationsGranted);
  const showNotificationsRow = (permissions?.androidSdkInt || 0) >= 33;

  const handleGrantPhone = async () => {
    setBusy(true);
    try {
      const result = await requestCallPhonePermission();
      await onRefresh();
      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        await openAppSettings();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGrantAlarms = async () => {
    setBusy(true);
    try {
      await openExactAlarmSettings();
    } finally {
      setBusy(false);
    }
  };

  const handleGrantNotifications = async () => {
    setBusy(true);
    try {
      const granted = await requestPostNotificationsPermission();
      await onRefresh();
      if (!granted) {
        await openAppSettings();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleContinueSetup = async () => {
    if (!phoneGranted) {
      await handleGrantPhone();
      return;
    }
    if (!alarmsGranted) {
      await handleGrantAlarms();
      return;
    }
    if (!notificationsGranted) {
      await handleGrantNotifications();
    }
  };

  const nextStepLabel = !phoneGranted
    ? 'Step 1: Allow Phone Access'
    : !alarmsGranted
    ? 'Step 2: Allow Alarms & Reminders'
    : 'Step 3: Allow Notifications';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>WELCOME TO</Text>
          <Text style={styles.title}>Auto Caller</Text>
          <Text style={styles.subtitle}>
            Allow the required permissions below to get started. You can always
            enter a phone number manually without sharing your contacts.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.rowHeader}>
            <Text style={styles.cardTitle}>Phone Access</Text>
            <StatusPill
              label={phoneGranted ? 'Allowed' : 'Required'}
              tone={phoneGranted ? 'success' : 'warning'}
            />
          </View>
          <Text style={styles.cardDesc}>
            Needed to place scheduled calls and skip calling if you are already
            on another call.
          </Text>
          {!phoneGranted ? (
            <Pressable
              onPress={handleGrantPhone}
              disabled={busy}
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.secondaryBtnText}>Allow Phone Access</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={styles.rowHeader}>
            <Text style={styles.cardTitle}>Alarms & Reminders</Text>
            <StatusPill
              label={alarmsGranted ? 'Allowed' : 'Required'}
              tone={alarmsGranted ? 'success' : 'warning'}
            />
          </View>
          <Text style={styles.cardDesc}>
            Needed so your daily call triggers on time even when your phone is
            asleep.
          </Text>
          {!alarmsGranted ? (
            <Pressable
              onPress={handleGrantAlarms}
              disabled={busy}
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.secondaryBtnText}>
                Allow Alarms & Reminders
              </Text>
            </Pressable>
          ) : null}
        </View>

        {showNotificationsRow ? (
          <View style={styles.card}>
            <View style={styles.rowHeader}>
              <Text style={styles.cardTitle}>Notifications</Text>
              <StatusPill
                label={notificationsGranted ? 'Allowed' : 'Required'}
                tone={notificationsGranted ? 'success' : 'warning'}
              />
            </View>
            <Text style={styles.cardDesc}>
              Needed so Auto Caller can notify you whenever a scheduled call
              fails or needs confirmation.
            </Text>
            {!notificationsGranted ? (
              <Pressable
                onPress={handleGrantNotifications}
                disabled={busy}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.secondaryBtnText}>Allow Notifications</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Pressable
          onPress={handleContinueSetup}
          disabled={busy}
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.primaryBtnText}>{nextStepLabel}</Text>
        </Pressable>

        <Pressable onPress={onRefresh} style={styles.refreshLink}>
          <Text style={styles.refreshLinkText}>Check Permissions Again</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 24,
    paddingTop: 32,
    gap: 16,
  },
  hero: {
    marginBottom: 8,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.primary,
  },
  title: {
    marginTop: 4,
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardDesc: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  secondaryBtn: {
    marginTop: 14,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: COLORS.primaryText,
    fontSize: 15,
    fontWeight: '700',
  },
  refreshLink: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  refreshLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
  },
  pressed: {
    opacity: 0.78,
  },
});
