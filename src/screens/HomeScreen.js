import React from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { ScreenHeader } from '../components/ScreenHeader';
import { COLORS } from '../theme/colors';
import { formatShortDateLabel, formatTime12h } from '../utils/timeUtils';

function PlusIcon() {
  return (
    <View style={styles.plusWrap}>
      <View style={styles.plusHoriz} />
      <View style={styles.plusVert} />
    </View>
  );
}

export function HomeScreen({
  schedules,
  permissions,
  onAddNew,
  onPressItem,
  onToggleItem,
}) {
  const deviceAlerts = [];
  if (permissions?.isAirplaneModeOn) {
    deviceAlerts.push('Airplane mode is on. Turn it off so calls can connect.');
  }
  if (permissions && !permissions.hasSimReady) {
    deviceAlerts.push('No active SIM card was found on this phone.');
  }

  const listHeader =
    deviceAlerts.length > 0 ? (
      <View style={styles.alertCard}>
        {deviceAlerts.map(msg => (
          <Text key={msg} style={styles.alertText}>
            {msg}
          </Text>
        ))}
      </View>
    ) : null;

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Auto Caller"
        subtitle="Scheduled calls"
        rightElement={
          <Pressable
            onPress={onAddNew}
            accessibilityLabel="Schedule new call"
            style={({ pressed }) => [
              styles.addButton,
              pressed && styles.pressed,
            ]}
          >
            <PlusIcon />
          </Pressable>
        }
      />

      <FlatList
        data={schedules}
        keyExtractor={item => item.id}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No Scheduled Calls</Text>
            <Text style={styles.emptyBody}>
              Tap the + button at the top right to schedule your first call.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const timeLabel = formatTime12h(item.hour, item.minute);
          const dateLabel =
            item.repeatDaily !== false
              ? 'Every day'
              : formatShortDateLabel(item.scheduledDate);
          const targetLabel = item.contactName?.trim()
            ? item.contactName.trim()
            : item.phoneNumber;

          return (
            <Pressable
              onPress={() => onPressItem(item)}
              style={({ pressed }) => [
                styles.itemCard,
                !item.enabled && styles.itemCardPaused,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.itemLeft}>
                <Text
                  style={[
                    styles.itemTime,
                    !item.enabled && styles.itemTimePaused,
                  ]}
                >
                  {timeLabel}
                </Text>
                <Text style={styles.itemSub} numberOfLines={1}>
                  {dateLabel} | {targetLabel}
                </Text>
              </View>

              <View style={styles.itemRight}>
                <Switch
                  value={Boolean(item.enabled)}
                  onValueChange={nextVal => onToggleItem(item, nextVal)}
                  trackColor={{ false: '#CBD5E1', true: '#7DD3FC' }}
                  thumbColor={item.enabled ? COLORS.primary : '#F8FAFC'}
                />
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  plusWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusHoriz: {
    position: 'absolute',
    width: 18,
    height: 2.6,
    borderRadius: 1.5,
    backgroundColor: COLORS.primaryText,
  },
  plusVert: {
    position: 'absolute',
    width: 2.6,
    height: 18,
    borderRadius: 1.5,
    backgroundColor: COLORS.primaryText,
  },
  listContent: {
    padding: 18,
    gap: 12,
    paddingBottom: 104,
  },
  alertCard: {
    backgroundColor: COLORS.warningBg,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 4,
    gap: 4,
  },
  alertText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#78350F',
    lineHeight: 18,
  },
  emptyCard: {
    marginTop: 28,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  emptyBody: {
    marginTop: 8,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  itemCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    elevation: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  itemCardPaused: {
    backgroundColor: '#F8FAFC',
  },
  itemLeft: {
    flex: 1,
  },
  itemTime: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  itemTimePaused: {
    color: COLORS.textMuted,
  },
  itemSub: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  itemRight: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
