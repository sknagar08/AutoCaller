import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  PermissionsAndroid,
  Pressable,
  StatusBar,
  StyleSheet,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AlertProvider, useAppAlert } from './src/components/AppAlert';
import { ScheduleEditModal } from './src/components/ScheduleEditModal';
import { TabIcon } from './src/components/TabIcon';
import {
  cancelSchedule,
  checkPermissions,
  deleteNativeSchedule,
  openAppSettings,
  openExactAlarmSettings,
  requestCallPhonePermission,
  scheduleCall,
} from './src/native/AutoCallerNative';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { PermissionsGateScreen } from './src/screens/PermissionsGateScreen';
import {
  clearAllCallHistory,
  createDraftSchedule,
  loadSchedules,
  saveSchedules,
  syncNativeHistoryIntoAsyncStorage,
  syncSchedulesFromNative,
} from './src/storage/callerStorage';
import { COLORS } from './src/theme/colors';
import {
  findScheduleTimeConflict,
  formatTime12h,
  isScheduleInPast,
  sortSchedules,
} from './src/utils/timeUtils';

const Tab = createBottomTabNavigator();

function HomeTabIcon({ color, focused }) {
  return <TabIcon name="Home" color={color} focused={focused} />;
}

function HistoryTabIcon({ color, focused }) {
  return <TabIcon name="History" color={color} focused={focused} />;
}

function NoEffectTabButton(props) {
  return <Pressable {...props} android_ripple={null} />;
}

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />
      <AlertProvider>
        <AutoCallerRoot />
      </AlertProvider>
    </SafeAreaProvider>
  );
}

function AutoCallerRoot() {
  const { showAlert } = useAppAlert();
  const [initializing, setInitializing] = useState(true);
  const togglingIdsRef = useRef(new Set());

  const [schedules, setSchedules] = useState([]);
  const [permissions, setPermissions] = useState(null);
  const [history, setHistory] = useState([]);

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);

  const refreshSystemState = useCallback(async () => {
    try {
      const [perms, syncedSchedules, mergedHistory] = await Promise.all([
        checkPermissions(),
        syncSchedulesFromNative(),
        syncNativeHistoryIntoAsyncStorage(),
      ]);
      setPermissions(perms);
      setSchedules(syncedSchedules);
      setHistory(mergedHistory);
    } catch (err) {
      console.warn('Failed to refresh native state:', err);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const storedSchedules = await loadSchedules();
      if (!mounted) {
        return;
      }
      setSchedules(storedSchedules);

      // Ensure enabled AsyncStorage schedules are registered natively on startup.
      try {
        for (const item of storedSchedules) {
          if (item.enabled && item.phoneNumber && !isScheduleInPast(item)) {
            await scheduleCall({
              id: item.id,
              contactName: item.contactName,
              phoneNumber: item.phoneNumber,
              hour: item.hour,
              minute: item.minute,
              repeatDaily: item.repeatDaily,
              scheduledDate: item.scheduledDate,
              enabled: true,
              resetDailyGuard: false,
            });
          }
        }
      } catch (err) {
        console.warn('Initial schedule sync skipped:', err);
      }

      await refreshSystemState();
      if (mounted) {
        setInitializing(false);
      }
    })();

    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        refreshSystemState();
      }
    });

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [refreshSystemState]);

  const handleOpenCreate = () => {
    setEditingSchedule(createDraftSchedule());
    setEditorVisible(true);
  };

  const handleOpenEdit = item => {
    setEditingSchedule(item);
    setEditorVisible(true);
  };

  const ensureCallPermission = useCallback(async () => {
    const currentPerms = await checkPermissions();
    if (currentPerms.callPhoneGranted && currentPerms.readPhoneStateGranted) {
      return true;
    }
    const reqResult = await requestCallPhonePermission();
    if (reqResult === PermissionsAndroid.RESULTS.GRANTED) {
      return true;
    }
    await refreshSystemState();
    showAlert({
      title: 'Phone Access Needed',
      message:
        'Please allow phone access in Settings so Auto Caller can place your scheduled calls.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Open Settings',
          role: 'primary',
          onPress: () => openAppSettings(),
        },
      ],
    });
    return false;
  }, [refreshSystemState, showAlert]);

  const showScheduleFailureAlert = useCallback(
    result => {
      if (result?.errorCode === 'EXACT_ALARM_DENIED') {
        showAlert({
          title: 'Alarm Access Needed',
          message:
            'Please allow "Alarms & reminders" in Settings so your scheduled call runs on time.',
          buttons: [
            { text: 'Later', role: 'cancel' },
            {
              text: 'Open Settings',
              role: 'primary',
              onPress: () => openExactAlarmSettings(),
            },
          ],
        });
      } else {
        showAlert({
          title: 'Could Not Schedule',
          message:
            result?.message ||
            'Please check your schedule settings and try again.',
          buttons: [{ text: 'OK', role: 'primary' }],
        });
      }
    },
    [showAlert],
  );

  const showTimeConflictAlert = useCallback(
    conflict => {
      const who = conflict.contactName?.trim()
        ? conflict.contactName.trim()
        : conflict.phoneNumber;
      const when = formatTime12h(conflict.hour, conflict.minute);
      showAlert({
        title: '5-Minute Gap Needed',
        message: `You already have a call (${who} at ${when}) within 5 minutes. Please leave at least a 5-minute gap between scheduled calls.`,
        buttons: [{ text: 'OK', role: 'primary' }],
      });
    },
    [showAlert],
  );

  const handleSaveSchedule = async draft => {
    const conflict = findScheduleTimeConflict(draft, schedules);
    if (conflict) {
      showTimeConflictAlert(conflict);
      return;
    }

    const hasPhonePerm = await ensureCallPermission();
    if (!hasPhonePerm) {
      return;
    }

    const assignedId =
      draft.id ||
      `sched_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const nextItem = {
      ...draft,
      id: assignedId,
      enabled: true,
      updatedAt: Date.now(),
    };

    try {
      const result = await scheduleCall({
        id: nextItem.id,
        contactName: nextItem.contactName,
        phoneNumber: nextItem.phoneNumber,
        hour: nextItem.hour,
        minute: nextItem.minute,
        repeatDaily: nextItem.repeatDaily,
        scheduledDate: nextItem.scheduledDate,
        enabled: true,
        resetDailyGuard: true,
      });

      const finalItem = {
        ...nextItem,
        enabled: Boolean(result?.scheduled),
      };

      const nextList = sortSchedules([
        ...schedules.filter(s => s.id !== finalItem.id),
        finalItem,
      ]);
      setSchedules(nextList);
      await saveSchedules(nextList);
      await refreshSystemState();

      if (!result?.scheduled) {
        showScheduleFailureAlert(result);
        return;
      }

      setEditorVisible(false);
      setEditingSchedule(null);
    } catch (err) {
      showAlert({
        title: 'Could Not Save',
        message: err?.message || 'Unable to save this scheduled call.',
        buttons: [{ text: 'OK', role: 'primary' }],
      });
    }
  };

  const handleDeleteSchedule = async scheduleId => {
    try {
      await deleteNativeSchedule(scheduleId);
      const nextList = schedules.filter(s => s.id !== scheduleId);
      setSchedules(nextList);
      await saveSchedules(nextList);
      setEditorVisible(false);
      setEditingSchedule(null);
      await refreshSystemState();
    } catch (err) {
      showAlert({
        title: 'Could Not Delete',
        message: err?.message || 'Unable to delete this scheduled call.',
        buttons: [{ text: 'OK', role: 'primary' }],
      });
    }
  };

  const handleToggleItem = async (item, nextEnabled) => {
    if (togglingIdsRef.current.has(item.id)) {
      return;
    }

    if (nextEnabled && isScheduleInPast(item, Date.now())) {
      showAlert({
        title: 'Time Has Passed',
        message:
          'You can only schedule calls for a future date and time. Edit this schedule to pick a new time.',
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'Edit Time',
            role: 'primary',
            onPress: () => handleOpenEdit(item),
          },
        ],
      });
      return;
    }

    if (nextEnabled) {
      const conflict = findScheduleTimeConflict(item, schedules);
      if (conflict) {
        showTimeConflictAlert(conflict);
        return;
      }
    }

    togglingIdsRef.current.add(item.id);
    const previousList = schedules;
    const optimisticList = sortSchedules(
      schedules.map(s =>
        s.id === item.id
          ? { ...s, enabled: nextEnabled, updatedAt: Date.now() }
          : s,
      ),
    );
    // Update synchronously so Switch never bounces back to the previous value.
    setSchedules(optimisticList);

    try {
      await saveSchedules(optimisticList);

      if (!nextEnabled) {
        await cancelSchedule(item.id);
        await refreshSystemState();
        return;
      }

      const hasPhonePerm = await ensureCallPermission();
      if (!hasPhonePerm) {
        setSchedules(previousList);
        await saveSchedules(previousList);
        return;
      }

      const result = await scheduleCall({
        id: item.id,
        contactName: item.contactName,
        phoneNumber: item.phoneNumber,
        hour: item.hour,
        minute: item.minute,
        repeatDaily: item.repeatDaily,
        scheduledDate: item.scheduledDate,
        enabled: true,
        resetDailyGuard: true,
      });

      if (!result?.scheduled) {
        setSchedules(previousList);
        await saveSchedules(previousList);
        await refreshSystemState();
        showScheduleFailureAlert(result);
        return;
      }

      await refreshSystemState();
    } catch (err) {
      setSchedules(previousList);
      await saveSchedules(previousList);
      showAlert({
        title: 'Something Went Wrong',
        message: err?.message || 'Could not update this scheduled call.',
        buttons: [{ text: 'OK', role: 'primary' }],
      });
    } finally {
      togglingIdsRef.current.delete(item.id);
    }
  };

  const handleClearHistory = async () => {
    const empty = await clearAllCallHistory();
    setHistory(empty);
  };

  if (initializing) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </SafeAreaView>
    );
  }

  const hasRequiredPermissions = Boolean(
    permissions &&
      permissions.callPhoneGranted &&
      permissions.readPhoneStateGranted &&
      permissions.canScheduleExactAlarms &&
      permissions.postNotificationsGranted,
  );

  if (!hasRequiredPermissions) {
    return (
      <PermissionsGateScreen
        permissions={permissions}
        onRefresh={refreshSystemState}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <NavigationContainer>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarHideOnKeyboard: true,
            tabBarActiveTintColor: COLORS.primary,
            tabBarInactiveTintColor: COLORS.textMuted,
            tabBarButton: NoEffectTabButton,
            tabBarStyle: styles.tabBar,
            tabBarLabelStyle: styles.tabLabel,
            tabBarItemStyle: styles.tabItem,
          }}
        >
          <Tab.Screen name="Home" options={{ tabBarIcon: HomeTabIcon }}>
            {() => (
              <HomeScreen
                schedules={schedules}
                permissions={permissions}
                onAddNew={handleOpenCreate}
                onPressItem={handleOpenEdit}
                onToggleItem={handleToggleItem}
              />
            )}
          </Tab.Screen>

          <Tab.Screen name="History" options={{ tabBarIcon: HistoryTabIcon }}>
            {() => (
              <HistoryScreen
                history={history}
                onSyncHistory={refreshSystemState}
                onClearHistory={handleClearHistory}
              />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>

      <ScheduleEditModal
        visible={editorVisible}
        initialSchedule={editingSchedule}
        readContactsGranted={Boolean(permissions?.readContactsGranted)}
        onRefreshPermissions={refreshSystemState}
        onSave={handleSaveSchedule}
        onDelete={handleDeleteSchedule}
        onClose={() => {
          setEditorVisible(false);
          setEditingSchedule(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  tabBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 14,
    height: 64,
    marginHorizontal: 26,
    borderRadius: 24,
    backgroundColor: COLORS.surface,
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 6,
    paddingBottom: 6,
    paddingHorizontal: 16,
    elevation: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
  },
  tabItem: {
    borderRadius: 16,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
});

export default App;
