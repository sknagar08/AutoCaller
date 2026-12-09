import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearNativeCallHistory,
  getNativeCallHistory,
  getNativeSchedules,
} from '../native/AutoCallerNative';
import { getTodayDateString, sortSchedules } from '../utils/timeUtils';

const LEGACY_SETTINGS_KEY = '@autocaller/settings_v1';
const SCHEDULES_KEY = '@autocaller/schedules_v2';
const HISTORY_KEY = '@autocaller/history_v1';
const MAX_HISTORY_ITEMS = 250;

export function createDraftSchedule() {
  return {
    id: '',
    contactName: '',
    phoneNumber: '',
    hour: 5,
    minute: 0,
    repeatDaily: true,
    scheduledDate: getTodayDateString(),
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function normalizeScheduleItem(raw) {
  return {
    id:
      raw?.id ||
      `sched_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    contactName: typeof raw?.contactName === 'string' ? raw.contactName : '',
    phoneNumber: typeof raw?.phoneNumber === 'string' ? raw.phoneNumber : '',
    hour:
      Number.isInteger(raw?.hour) && raw.hour >= 0 && raw.hour <= 23
        ? raw.hour
        : 5,
    minute:
      Number.isInteger(raw?.minute) && raw.minute >= 0 && raw.minute <= 59
        ? raw.minute
        : 0,
    repeatDaily: raw?.repeatDaily !== false,
    scheduledDate:
      typeof raw?.scheduledDate === 'string' ? raw.scheduledDate : '',
    enabled: Boolean(raw?.enabled),
    createdAt: Number(raw?.createdAt) || Date.now(),
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  };
}

export async function loadSchedules() {
  try {
    const raw = await AsyncStorage.getItem(SCHEDULES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return sortSchedules(parsed.map(normalizeScheduleItem));
      }
    }

    // One-time migration from legacy single-schedule storage if present
    const legacyRaw = await AsyncStorage.getItem(LEGACY_SETTINGS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && legacy.phoneNumber) {
        const migrated = [
          normalizeScheduleItem({
            id: 'schedule_legacy_1',
            contactName: legacy.contactName || '',
            phoneNumber: legacy.phoneNumber,
            hour: legacy.hour,
            minute: legacy.minute,
            repeatDaily: true,
            scheduledDate: '',
            enabled: Boolean(legacy.enabled),
            createdAt: legacy.updatedAt || Date.now(),
            updatedAt: legacy.updatedAt || Date.now(),
          }),
        ];
        await AsyncStorage.setItem(SCHEDULES_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
    return [];
  } catch (err) {
    console.warn('Failed to load schedules from AsyncStorage:', err);
    return [];
  }
}

export async function saveSchedules(schedules) {
  const normalized = Array.isArray(schedules)
    ? sortSchedules(schedules.map(normalizeScheduleItem))
    : [];
  await AsyncStorage.setItem(SCHEDULES_KEY, JSON.stringify(normalized));
  return normalized;
}

/**
 * Reconciles AsyncStorage schedules with native Device-Protected schedule state
 * (for example, when a one-time dated call fires in the background and disables itself).
 */
export async function syncSchedulesFromNative() {
  const localList = await loadSchedules();
  let nativeList = [];
  try {
    nativeList = await getNativeSchedules();
  } catch (err) {
    console.warn('Unable to read native schedules:', err);
    return localList;
  }

  if (!Array.isArray(nativeList) || nativeList.length === 0) {
    return localList;
  }

  const byId = new Map();
  localList.forEach(item => {
    byId.set(item.id, item);
  });

  nativeList.forEach(nativeItem => {
    if (!nativeItem || !nativeItem.id) {
      return;
    }
    const existing = byId.get(nativeItem.id);
    if (existing) {
      byId.set(nativeItem.id, {
        ...existing,
        enabled: Boolean(nativeItem.enabled),
      });
    } else if (nativeItem.phoneNumber) {
      byId.set(nativeItem.id, normalizeScheduleItem(nativeItem));
    }
  });

  return saveSchedules(Array.from(byId.values()));
}

export async function loadCallHistory() {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Failed to load call history from AsyncStorage:', err);
    return [];
  }
}

export async function saveCallHistory(entries) {
  const trimmed = Array.isArray(entries)
    ? entries.slice(0, MAX_HISTORY_ITEMS)
    : [];
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  return trimmed;
}

export async function syncNativeHistoryIntoAsyncStorage() {
  const existing = await loadCallHistory();
  let nativeEntries = [];
  try {
    nativeEntries = await getNativeCallHistory();
  } catch (err) {
    console.warn('Unable to read native call history buffer:', err);
    return existing;
  }

  if (!Array.isArray(nativeEntries) || nativeEntries.length === 0) {
    return existing;
  }

  const byId = new Map();
  existing.forEach(item => {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  });
  nativeEntries.forEach(item => {
    if (item && item.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  });

  const merged = Array.from(byId.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, MAX_HISTORY_ITEMS);

  await saveCallHistory(merged);
  try {
    await clearNativeCallHistory();
  } catch (err) {
    console.warn('Failed to clear native history buffer after sync:', err);
  }
  return merged;
}

export async function clearAllCallHistory() {
  await AsyncStorage.removeItem(HISTORY_KEY);
  try {
    await clearNativeCallHistory();
  } catch (err) {
    console.warn('Failed to clear native call history buffer:', err);
  }
  return [];
}
