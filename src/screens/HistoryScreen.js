import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppAlert } from '../components/AppAlert';
import { ScreenHeader } from '../components/ScreenHeader';
import { StatusPill } from '../components/StatusPill';
import { COLORS } from '../theme/colors';
import { formatDateTime, getCallStatusMeta } from '../utils/timeUtils';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'test', label: 'Tests' },
  { key: 'issues', label: 'Issues' },
];

export function HistoryScreen({
  history,
  onSyncHistory,
  onClearHistory,
}) {
  const { showAlert } = useAppAlert();
  const [filter, setFilter] = useState('all');

  const filtered = useMemo(() => {
    if (filter === 'scheduled') {
      return history.filter(item => !item.isTestCall);
    }
    if (filter === 'test') {
      return history.filter(item => Boolean(item.isTestCall));
    }
    if (filter === 'issues') {
      return history.filter(item => item.status !== 'INITIATED_TO_TELECOM');
    }
    return history;
  }, [history, filter]);

  const confirmClear = () => {
    showAlert({
      title: 'Clear Call History?',
      message: 'This will remove all call history entries from your phone.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Clear', role: 'primary', onPress: onClearHistory },
      ],
    });
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="History"
        subtitle="Recent call attempts"
        rightElement={
          <View style={styles.headerActions}>
            <Pressable onPress={onSyncHistory} style={styles.headerBtn}>
              <Text style={styles.headerBtnText}>Refresh</Text>
            </Pressable>
            {history.length > 0 ? (
              <Pressable onPress={confirmClear} style={styles.clearBtn}>
                <Text style={styles.clearBtnText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />

      <View style={styles.filterRow}>
        {FILTERS.map(f => {
          const active = filter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              style={[styles.filterChip, active && styles.filterChipActive]}>
              <Text
                style={[styles.filterText, active && styles.filterTextActive]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item, idx) => item.id || `${item.timestamp}-${idx}`}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No Call History Yet</Text>
            <Text style={styles.emptyBody}>
              Your scheduled calls and test calls will show up here.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const meta = getCallStatusMeta(item.status);
          return (
            <View style={styles.entryCard}>
              <View style={styles.entryTop}>
                <StatusPill label={meta.label} tone={meta.tone} />
                <Text style={styles.entryKind}>
                  {item.isTestCall ? 'Test Call' : 'Scheduled'}
                </Text>
              </View>

              <Text style={styles.entryTarget}>
                {item.contactName
                  ? `${item.contactName} (${item.phoneNumber || 'No number'})`
                  : item.phoneNumber || 'No number selected'}
              </Text>
              <Text style={styles.entryTime}>
                {formatDateTime(item.timestamp)}
              </Text>
              {item.detail ? (
                <Text style={styles.entryDetail}>{item.detail}</Text>
              ) : null}
            </View>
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
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
  },
  headerBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.dangerBg,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 6,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterTextActive: {
    color: COLORS.primaryText,
  },
  listContent: {
    padding: 20,
    paddingTop: 10,
    gap: 12,
    paddingBottom: 104,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  emptyBody: {
    marginTop: 6,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  entryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  entryKind: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  entryTarget: {
    marginTop: 10,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  entryTime: {
    marginTop: 3,
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  entryDetail: {
    marginTop: 8,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
});
