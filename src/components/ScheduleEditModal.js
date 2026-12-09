import React, {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getDeviceContacts,
  openAppSettings,
  openDatePicker,
  requestReadContactsPermission,
} from '../native/AutoCallerNative';
import { COLORS } from '../theme/colors';
import {
  formatShortDateLabel,
  formatTime12h,
  formatTimeUntilCall,
  getTodayDateString,
  getTomorrowDateString,
  isScheduleInPast,
  normalizePhoneNumber,
  parseDatedScheduleMs,
} from '../utils/timeUtils';
import { useAppAlert } from './AppAlert';
import { TimeWheelPicker } from './TimeWheelPicker';

const CONTACT_ROW_HEIGHT = 72;

const ContactPickerRow = memo(function ContactPickerRow({ item, onSelect }) {
  return (
    <Pressable
      onPress={() => onSelect(item)}
      style={({ pressed }) => [
        styles.contactRow,
        pressed && styles.pressed,
      ]}>
      <View style={styles.contactRowInfo}>
        <Text style={styles.contactRowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.contactRowPhone} numberOfLines={1}>
          {item.rawNumber || item.phoneNumber}
        </Text>
      </View>
      <Text style={styles.selectLabel}>Select</Text>
    </Pressable>
  );
});

/**
 * Bottom-up modal for creating or editing a scheduled call.
 * Uses React Native's built-in KeyboardAvoidingView so layout resizes
 * automatically when the keyboard appears.
 */
export function ScheduleEditModal({
  visible,
  initialSchedule,
  readContactsGranted,
  onRefreshPermissions,
  onSave,
  onDelete,
  onClose,
}) {
  const { showAlert } = useAppAlert();

  const [hour, setHour] = useState(5);
  const [minute, setMinute] = useState(0);
  const [repeatDaily, setRepeatDaily] = useState(true);
  const [scheduledDate, setScheduledDate] = useState(getTodayDateString());
  const [contactName, setContactName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [saving, setSaving] = useState(false);

  const [contactsModalVisible, setContactsModalVisible] = useState(false);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [contactSearch, setContactSearch] = useState('');
  const deferredSearch = useDeferredValue(contactSearch);

  const isEditing = Boolean(initialSchedule?.id);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setHour(Number.isInteger(initialSchedule?.hour) ? initialSchedule.hour : 5);
    setMinute(
      Number.isInteger(initialSchedule?.minute) ? initialSchedule.minute : 0,
    );
    setRepeatDaily(initialSchedule?.repeatDaily !== false);
    setScheduledDate(initialSchedule?.scheduledDate || getTodayDateString());
    setContactName(initialSchedule?.contactName || '');
    setPhoneNumber(initialSchedule?.phoneNumber || '');
    setKeyboardOpen(false);
    setContactsModalVisible(false);
    setNowMs(Date.now());
  }, [visible, initialSchedule]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardOpen(true);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardOpen(false);
    });
    return () => {
      clearInterval(interval);
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  const handleWheelChange = useCallback(({ hour: nextHour, minute: nextMin }) => {
    setHour(nextHour);
    setMinute(nextMin);
  }, []);

  const draftSchedule = useMemo(
    () => ({
      hour,
      minute,
      repeatDaily,
      scheduledDate,
    }),
    [hour, minute, repeatDaily, scheduledDate],
  );

  const isPast = isScheduleInPast(draftSchedule, nowMs);
  const countdownText = formatTimeUntilCall(draftSchedule, nowMs);

  const todayStr = getTodayDateString(nowMs);
  const tomorrowStr = getTomorrowDateString(nowMs);

  const formattedCustomDate = useMemo(() => {
    const ms = parseDatedScheduleMs(scheduledDate, 12, 0);
    if (!ms) {
      return 'Choose date';
    }
    return new Date(ms).toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [scheduledDate]);

  const handleOpenCalendar = async () => {
    const baseMs = parseDatedScheduleMs(scheduledDate, 12, 0) || Date.now();
    const dt = new Date(baseMs);
    try {
      const res = await openDatePicker(
        dt.getFullYear(),
        dt.getMonth(),
        dt.getDate(),
      );
      if (res && !res.cancelled && res.dateString) {
        setScheduledDate(res.dateString);
      }
    } catch (err) {
      showAlert({
        title: 'Calendar Unavailable',
        message: err?.message || 'Could not open the date picker right now.',
        buttons: [{ text: 'OK', role: 'primary' }],
      });
    }
  };

  const handleBrowseContacts = async () => {
    Keyboard.dismiss();
    let granted = readContactsGranted;
    if (!granted) {
      granted = await requestReadContactsPermission();
      if (onRefreshPermissions) {
        await onRefreshPermissions();
      }
    }
    if (!granted) {
      showAlert({
        title: 'Contacts Access Needed',
        message:
          'Contacts access was not allowed. You can allow it in Settings or enter a phone number manually.',
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'Open Settings',
            role: 'primary',
            onPress: () => openAppSettings(),
          },
        ],
      });
      return;
    }

    setContactSearch('');
    setContactsModalVisible(true);
    if (contacts.length > 0) {
      return;
    }

    setContactsLoading(true);
    const scheduleIdle =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback
        : cb => setTimeout(cb, 0);

    scheduleIdle(async () => {
      try {
        const list = await getDeviceContacts();
        setContacts(Array.isArray(list) ? list : []);
      } catch (err) {
        setContactsModalVisible(false);
        showAlert({
          title: 'Could Not Load Contacts',
          message: err?.message || "Couldn't load your contacts right now.",
          buttons: [{ text: 'OK', role: 'primary' }],
        });
      } finally {
        setContactsLoading(false);
      }
    });
  };

  const filteredContacts = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) {
      return contacts;
    }
    return contacts.filter(
      item =>
        (item.name && item.name.toLowerCase().includes(q)) ||
        (item.phoneNumber && item.phoneNumber.toLowerCase().includes(q)),
    );
  }, [contacts, deferredSearch]);

  const handleSelectContactRow = useCallback(item => {
    setContactName(item.name || '');
    setPhoneNumber(item.phoneNumber || '');
    setContactsModalVisible(false);
  }, []);

  const getContactItemLayout = useCallback(
    (_, index) => ({
      length: CONTACT_ROW_HEIGHT,
      offset: CONTACT_ROW_HEIGHT * index,
      index,
    }),
    [],
  );

  const renderContactItem = useCallback(
    ({ item }) => (
      <ContactPickerRow item={item} onSelect={handleSelectContactRow} />
    ),
    [handleSelectContactRow],
  );

  const handleSavePress = async () => {
    const normalized = normalizePhoneNumber(phoneNumber);
    if (!normalized) {
      showAlert({
        title: 'Invalid Phone Number',
        message: 'Please enter a valid phone number or pick a contact.',
        buttons: [{ text: 'OK', role: 'primary' }],
      });
      return;
    }

    if (!repeatDaily && isScheduleInPast(draftSchedule, Date.now())) {
      showAlert({
        title: 'Time Has Passed',
        message: 'You can only schedule calls for a future date and time.',
        buttons: [{ text: 'OK', role: 'primary' }],
      });
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: initialSchedule?.id || '',
        contactName: contactName.trim(),
        phoneNumber: normalized,
        hour,
        minute,
        repeatDaily,
        scheduledDate: repeatDaily ? '' : scheduledDate,
        enabled: true,
        createdAt: initialSchedule?.createdAt || Date.now(),
        updatedAt: Date.now(),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePress = () => {
    if (!initialSchedule?.id || !onDelete) {
      return;
    }
    showAlert({
      title: 'Delete Scheduled Call?',
      message: 'This scheduled call will be removed.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          role: 'primary',
          onPress: () => onDelete(initialSchedule.id),
        },
      ],
    });
  };

  if (!visible) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flexOne}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.topBar}>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [
                styles.cancelBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={handleSavePress}
              disabled={saving}
              style={({ pressed }) => [
                styles.saveBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.saveText}>
                {saving ? 'Saving...' : 'Save'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.pickerSection}>
            <Text
              style={[
                styles.countdownText,
                isPast && styles.countdownTextError,
              ]}>
              {countdownText}
            </Text>

            {keyboardOpen ? (
              <Pressable
                onPress={() => Keyboard.dismiss()}
                style={styles.compactTimePill}>
                <Text style={styles.compactTimeText}>
                  {formatTime12h(hour, minute)}
                </Text>
                <Text style={styles.compactTimeHint}>Tap to adjust time</Text>
              </Pressable>
            ) : (
              <TimeWheelPicker
                hour={hour}
                minute={minute}
                onChange={handleWheelChange}
              />
            )}
          </View>

          <ScrollView
            style={styles.scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setRepeatDaily(true)}
                style={[
                  styles.modeChip,
                  repeatDaily && styles.modeChipActive,
                ]}>
                <Text
                  style={[
                    styles.modeChipText,
                    repeatDaily && styles.modeChipTextActive,
                  ]}>
                  Every day
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setRepeatDaily(false);
                  if (!scheduledDate) {
                    setScheduledDate(todayStr);
                  }
                }}
                style={[
                  styles.modeChip,
                  !repeatDaily && styles.modeChipActive,
                ]}>
                <Text
                  style={[
                    styles.modeChipText,
                    !repeatDaily && styles.modeChipTextActive,
                  ]}>
                  Custom date
                </Text>
              </Pressable>
            </View>

            {!repeatDaily ? (
              <View style={styles.dateCard}>
                <Text style={styles.sectionLabel}>Date</Text>
                <View style={styles.quickDateRow}>
                  <Pressable
                    onPress={() => setScheduledDate(todayStr)}
                    style={[
                      styles.quickDateChip,
                      scheduledDate === todayStr && styles.quickDateChipActive,
                    ]}>
                    <Text
                      style={[
                        styles.quickDateText,
                        scheduledDate === todayStr &&
                          styles.quickDateTextActive,
                      ]}>
                      Today
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setScheduledDate(tomorrowStr)}
                    style={[
                      styles.quickDateChip,
                      scheduledDate === tomorrowStr &&
                        styles.quickDateChipActive,
                    ]}>
                    <Text
                      style={[
                        styles.quickDateText,
                        scheduledDate === tomorrowStr &&
                          styles.quickDateTextActive,
                      ]}>
                      Tomorrow
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={handleOpenCalendar}
                    style={styles.calendarBtn}>
                    <Text style={styles.calendarBtnText}>
                      {formatShortDateLabel(scheduledDate, nowMs) === 'Today' ||
                      formatShortDateLabel(scheduledDate, nowMs) === 'Tomorrow'
                        ? 'Pick Date'
                        : formattedCustomDate}
                    </Text>
                  </Pressable>
                </View>
                <Text style={styles.selectedDateCaption}>
                  Selected: {formattedCustomDate}
                </Text>
              </View>
            ) : null}

            <View style={styles.contactCard}>
              <Text style={styles.sectionLabel}>Contact</Text>
              <TextInput
                value={contactName}
                onChangeText={setContactName}
                placeholder="Name (optional, e.g. Mom)"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
              />
              <TextInput
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                placeholder="Phone number"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
              <Pressable
                onPress={handleBrowseContacts}
                style={({ pressed }) => [
                  styles.contactsBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.contactsBtnText}>Choose from Contacts</Text>
              </Pressable>
            </View>

            {isEditing ? (
              <Pressable
                onPress={handleDeletePress}
                style={({ pressed }) => [
                  styles.deleteBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.deleteBtnText}>Delete Scheduled Call</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        <Modal
          visible={contactsModalVisible}
          animationType="slide"
          onRequestClose={() => setContactsModalVisible(false)}>
          <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
            <KeyboardAvoidingView
              style={styles.flexOne}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
              <View style={styles.contactsHeader}>
                <Pressable
                  onPress={() => setContactsModalVisible(false)}
                  hitSlop={10}>
                  <Text style={styles.cancelText}>Close</Text>
                </Pressable>
                <Text style={styles.contactsTitle}>Choose Contact</Text>
                <View style={styles.headerSpacer} />
              </View>

              <View style={styles.searchWrap}>
                <TextInput
                  value={contactSearch}
                  onChangeText={setContactSearch}
                  placeholder="Search by name or number..."
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.searchInput}
                />
              </View>

              {contactsLoading ? (
                <View style={styles.contactsLoader}>
                  <ActivityIndicator size="large" color={COLORS.primary} />
                  <Text style={styles.loadingText}>Loading contacts...</Text>
                </View>
              ) : (
                <FlatList
                  data={filteredContacts}
                  keyExtractor={item => item.id}
                  renderItem={renderContactItem}
                  getItemLayout={getContactItemLayout}
                  initialNumToRender={16}
                  maxToRenderPerBatch={20}
                  windowSize={5}
                  removeClippedSubviews
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.contactsList}
                  ListEmptyComponent={
                    <Text style={styles.emptyContacts}>
                      No matching contacts found.
                    </Text>
                  }
                />
              )}
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flexOne: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  cancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.danger,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 12,
  },
  saveText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primaryText,
  },
  pickerSection: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 4,
  },
  compactTimePill: {
    marginTop: 10,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compactTimeText: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.primary,
  },
  compactTimeHint: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
    paddingBottom: 36,
  },
  countdownText: {
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
  countdownTextError: {
    color: COLORS.danger,
  },
  modeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  modeChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  modeChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  modeChipText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modeChipTextActive: {
    color: COLORS.primaryText,
  },
  dateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 10,
  },
  quickDateRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  quickDateChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickDateChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  quickDateText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  quickDateTextActive: {
    color: COLORS.primaryText,
  },
  calendarBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primaryLight,
  },
  calendarBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  selectedDateCaption: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  contactCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  input: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  contactsBtn: {
    marginTop: 2,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  contactsBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  deleteBtn: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.danger,
  },
  contactsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  contactsTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  headerSpacer: {
    width: 44,
  },
  searchWrap: {
    padding: 16,
    paddingBottom: 8,
  },
  searchInput: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  contactsLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  contactsList: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 24,
  },
  emptyContacts: {
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
    color: COLORS.textMuted,
  },
  contactRow: {
    height: CONTACT_ROW_HEIGHT - 8,
    marginBottom: 8,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contactRowInfo: {
    flex: 1,
    paddingRight: 12,
  },
  contactRowName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  contactRowPhone: {
    marginTop: 2,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  selectLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  pressed: {
    opacity: 0.78,
  },
});
