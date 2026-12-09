import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';

const TONE_MAP = {
  success: { bg: COLORS.successBg, fg: COLORS.success },
  warning: { bg: COLORS.warningBg, fg: COLORS.warning },
  danger: { bg: COLORS.dangerBg, fg: COLORS.danger },
  info: { bg: COLORS.infoBg, fg: COLORS.info },
  neutral: { bg: COLORS.neutralBadgeBg, fg: COLORS.neutralBadgeText },
};

export function StatusPill({ label, tone = 'neutral' }) {
  const palette = TONE_MAP[tone] || TONE_MAP.neutral;
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
