import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme/colors';

const ITEM_HEIGHT = 40;
const VISIBLE_COUNT = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_COUNT;
const SIDE_PADDING = ITEM_HEIGHT * 2;

const HOURS_12 = Array.from({ length: 12 }, (_, idx) => {
  const val = idx + 1;
  return { value: val, label: String(val).padStart(2, '0') };
});

const MINUTES_60 = Array.from({ length: 60 }, (_, idx) => ({
  value: idx,
  label: String(idx).padStart(2, '0'),
}));

const PERIODS = [
  { value: 'AM', label: 'AM' },
  { value: 'PM', label: 'PM' },
];

const TOP_SPACERS = [
  { key: '__pad_top_0', spacer: true },
  { key: '__pad_top_1', spacer: true },
];

const BOTTOM_SPACERS = [
  { key: '__pad_bot_0', spacer: true },
  { key: '__pad_bot_1', spacer: true },
];

const WheelRow = memo(function WheelRow({
  item,
  virtualIdx,
  isSelected,
  onPressIndex,
}) {
  if (item.spacer) {
    return <View style={styles.wheelItem} />;
  }
  return (
    <Pressable
      onPress={() => onPressIndex(virtualIdx)}
      style={styles.wheelItem}>
      <Text
        style={[
          styles.wheelText,
          isSelected && styles.wheelTextSelected,
        ]}>
        {item.label}
      </Text>
    </Pressable>
  );
});

const WheelColumn = memo(function WheelColumn({
  items,
  selectedValue,
  infinite = false,
  loopRepeat = 1,
  onValueChange,
  onTouchLockChange,
  accessibilityLabel,
}) {
  const listRef = useRef(null);
  const baseLen = items.length;
  const repeatCount = infinite ? loopRepeat : 1;
  const middleBlock = infinite ? Math.floor(repeatCount / 2) : 0;

  // Core displayItems without spacers (used for index <-> value mapping)
  const displayItems = useMemo(() => {
    if (!infinite) {
      return items.map(it => ({ ...it, key: String(it.value) }));
    }
    const expanded = [];
    for (let r = 0; r < repeatCount; r += 1) {
      for (let i = 0; i < baseLen; i += 1) {
        expanded.push({
          ...items[i],
          key: `${r}_${items[i].value}`,
        });
      }
    }
    return expanded;
  }, [items, infinite, repeatCount, baseLen]);

  // Add 2 spacer rows top & bottom so displayItems[k] centers at scrollOffset = k * ITEM_HEIGHT.
  const listData = useMemo(
    () => [...TOP_SPACERS, ...displayItems, ...BOTTOM_SPACERS],
    [displayItems],
  );

  const baseSelectedIdx = Math.max(
    0,
    items.findIndex(item => item.value === selectedValue),
  );
  const initialVirtualIdx = middleBlock * baseLen + baseSelectedIdx;

  const currentVirtualIdxRef = useRef(initialVirtualIdx);
  const lastCommittedValueRef = useRef(selectedValue);
  const snapTimerRef = useRef(null);
  const recenterTimerRef = useRef(null);

  const scrollToVirtualIndex = useCallback((index, animated) => {
    if (
      listRef.current &&
      typeof listRef.current.scrollToOffset === 'function'
    ) {
      listRef.current.scrollToOffset({
        offset: index * ITEM_HEIGHT,
        animated,
      });
    }
  }, []);

  const recenterIfNearEdge = useCallback(
    virtualIdx => {
      if (!infinite) {
        return virtualIdx;
      }
      const minSafe = baseLen;
      const maxSafe = (repeatCount - 1) * baseLen;
      if (virtualIdx >= minSafe && virtualIdx < maxSafe) {
        return virtualIdx;
      }
      const modIdx = ((virtualIdx % baseLen) + baseLen) % baseLen;
      const centeredIdx = middleBlock * baseLen + modIdx;
      currentVirtualIdxRef.current = centeredIdx;
      scrollToVirtualIndex(centeredIdx, false);
      return centeredIdx;
    },
    [infinite, baseLen, repeatCount, middleBlock, scrollToVirtualIndex],
  );

  // Sync only when selectedValue changes externally (e.g., tapping a preset chip).
  useEffect(() => {
    if (lastCommittedValueRef.current !== selectedValue) {
      lastCommittedValueRef.current = selectedValue;
      const targetMod = Math.max(
        0,
        items.findIndex(item => item.value === selectedValue),
      );
      const targetVirtualIdx = middleBlock * baseLen + targetMod;
      currentVirtualIdxRef.current = targetVirtualIdx;
      scrollToVirtualIndex(targetVirtualIdx, true);
    }
  }, [selectedValue, items, middleBlock, baseLen, scrollToVirtualIndex]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      if (recenterTimerRef.current) {
        clearTimeout(recenterTimerRef.current);
      }
    };
  }, []);

  const commitOffset = useCallback(
    offsetY => {
      const rawIdx = Math.round(offsetY / ITEM_HEIGHT);
      const clampedIdx = Math.max(0, Math.min(displayItems.length - 1, rawIdx));
      const alignedY = clampedIdx * ITEM_HEIGHT;
      if (Math.abs(offsetY - alignedY) > 1) {
        scrollToVirtualIndex(clampedIdx, true);
      }
      currentVirtualIdxRef.current = clampedIdx;
      const item = displayItems[clampedIdx];
      if (item && item.value !== lastCommittedValueRef.current) {
        lastCommittedValueRef.current = item.value;
        onValueChange(item.value);
      }
      recenterIfNearEdge(clampedIdx);
    },
    [displayItems, onValueChange, recenterIfNearEdge, scrollToVirtualIndex],
  );

  const handleScrollEndDrag = useCallback(
    event => {
      const offsetY = event.nativeEvent.contentOffset.y;
      const velocityY = event.nativeEvent.velocity?.y ?? 0;
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      if (Math.abs(velocityY) < 0.08) {
        snapTimerRef.current = setTimeout(() => {
          commitOffset(offsetY);
          onTouchLockChange?.(false);
        }, 40);
      }
    },
    [commitOffset, onTouchLockChange],
  );

  const handleMomentumScrollEnd = useCallback(
    event => {
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      commitOffset(event.nativeEvent.contentOffset.y);
      onTouchLockChange?.(false);
    },
    [commitOffset, onTouchLockChange],
  );

  const handleItemPress = useCallback(
    virtualIdx => {
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
      }
      if (recenterTimerRef.current) {
        clearTimeout(recenterTimerRef.current);
      }
      const item = displayItems[virtualIdx];
      if (!item) {
        return;
      }
      currentVirtualIdxRef.current = virtualIdx;
      lastCommittedValueRef.current = item.value;
      scrollToVirtualIndex(virtualIdx, true);
      onValueChange(item.value);
      onTouchLockChange?.(false);

      if (infinite) {
        recenterTimerRef.current = setTimeout(() => {
          recenterIfNearEdge(virtualIdx);
        }, 320);
      }
    },
    [
      displayItems,
      infinite,
      onTouchLockChange,
      onValueChange,
      recenterIfNearEdge,
      scrollToVirtualIndex,
    ],
  );

  const getItemLayout = useCallback(
    (_, index) => ({
      length: ITEM_HEIGHT,
      offset: ITEM_HEIGHT * index,
      index,
    }),
    [],
  );

  const renderItem = useCallback(
    ({ item, index }) => (
      <WheelRow
        item={item}
        virtualIdx={index - 2}
        isSelected={!item.spacer && item.value === selectedValue}
        onPressIndex={handleItemPress}
      />
    ),
    [selectedValue, handleItemPress],
  );

  return (
    <View
      style={styles.columnWrap}
      accessibilityLabel={accessibilityLabel}
      onTouchStart={() => onTouchLockChange?.(true)}
      onTouchEnd={() => onTouchLockChange?.(false)}
      onTouchCancel={() => onTouchLockChange?.(false)}>
      <View pointerEvents="none" style={styles.selectionBand} />
      <FlatList
        ref={listRef}
        data={listData}
        keyExtractor={item => item.key}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        initialScrollIndex={initialVirtualIdx}
        initialNumToRender={9}
        maxToRenderPerBatch={10}
        windowSize={3}
        removeClippedSubviews
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        snapToAlignment="start"
        decelerationRate="normal"
        overScrollMode="never"
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
      />
    </View>
  );
});

/**
 * Three-column virtualized wheel picker for selecting 12-hour time (Hour, Minute, AM/PM).
 * Hour and Minute columns loop infinitely with minimal mounted views for fast scrolling.
 */
export const TimeWheelPicker = memo(function TimeWheelPicker({
  hour,
  minute,
  onChange,
  onTouchLockChange,
}) {
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;

  const to24Hour = useCallback((nextHour12, nextPeriod) => {
    if (nextPeriod === 'AM') {
      return nextHour12 === 12 ? 0 : nextHour12;
    }
    return nextHour12 === 12 ? 12 : nextHour12 + 12;
  }, []);

  const handleHourChange = useCallback(
    nextHour12 => {
      onChange({ hour: to24Hour(nextHour12, period), minute });
    },
    [onChange, to24Hour, period, minute],
  );

  const handleMinuteChange = useCallback(
    nextMinute => {
      onChange({ hour, minute: nextMinute });
    },
    [onChange, hour],
  );

  const handlePeriodChange = useCallback(
    nextPeriod => {
      onChange({ hour: to24Hour(hour12, nextPeriod), minute });
    },
    [onChange, to24Hour, hour12, minute],
  );

  return (
    <View style={styles.container}>
      <WheelColumn
        items={HOURS_12}
        selectedValue={hour12}
        infinite
        loopRepeat={9}
        onValueChange={handleHourChange}
        onTouchLockChange={onTouchLockChange}
        accessibilityLabel="Hour wheel"
      />
      <Text style={styles.colon}>:</Text>
      <WheelColumn
        items={MINUTES_60}
        selectedValue={minute}
        infinite
        loopRepeat={5}
        onValueChange={handleMinuteChange}
        onTouchLockChange={onTouchLockChange}
        accessibilityLabel="Minute wheel"
      />
      <View style={styles.periodGap} />
      <WheelColumn
        items={PERIODS}
        selectedValue={period}
        infinite={false}
        onValueChange={handlePeriodChange}
        onTouchLockChange={onTouchLockChange}
        accessibilityLabel="AM or PM wheel"
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  columnWrap: {
    width: 72,
    height: WHEEL_HEIGHT,
    overflow: 'hidden',
    position: 'relative',
  },
  selectionBand: {
    position: 'absolute',
    top: SIDE_PADDING,
    left: 4,
    right: 4,
    height: ITEM_HEIGHT,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelText: {
    fontSize: 19,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  wheelTextSelected: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.primary,
  },
  colon: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginHorizontal: 4,
  },
  periodGap: {
    width: 10,
  },
});
