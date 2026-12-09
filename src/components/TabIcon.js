import React from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Minimal geometric icons rendered with React Native Views for Home and History tabs.
 * History icon shows an anticlockwise circular arrow around two clock hands.
 */
export function TabIcon({ name, color, focused }) {
  const fillStyle = focused
    ? { backgroundColor: color }
    : styles.transparentBg;
  const borderStyle = { borderColor: color };
  const solidBgStyle = { backgroundColor: color };

  switch (name) {
    case 'Home':
      return (
        <View style={styles.box}>
          <View style={[styles.homeRoof, { borderBottomColor: color }]} />
          <View style={[styles.homeBody, borderStyle, fillStyle]}>
            {focused ? <View style={styles.homeDoorInverse} /> : null}
          </View>
        </View>
      );

    case 'History':
    default:
      return (
        <View style={styles.box}>
          <View
            style={[
              styles.historyArc,
              {
                borderTopColor: color,
                borderRightColor: color,
                borderBottomColor: color,
              },
            ]}
          />
          <View
            style={[
              styles.historyArrowHead,
              { borderTopColor: color },
            ]}
          />
          <View style={[styles.clockHandVert, solidBgStyle]} />
          <View style={[styles.clockHandDiag, solidBgStyle]} />
        </View>
      );
  }
}

const styles = StyleSheet.create({
  transparentBg: {
    backgroundColor: 'transparent',
  },
  box: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeRoof: {
    width: 0,
    height: 0,
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  homeBody: {
    width: 14,
    height: 11,
    borderWidth: 2,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  homeDoorInverse: {
    width: 4,
    height: 5,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 1,
    borderTopRightRadius: 1,
  },
  historyArc: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    borderWidth: 2,
    borderLeftColor: 'transparent',
    transform: [{ rotate: '-18deg' }],
  },
  historyArrowHead: {
    position: 'absolute',
    left: 1.5,
    top: 4.5,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 5.5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    transform: [{ rotate: '22deg' }],
  },
  clockHandVert: {
    position: 'absolute',
    width: 2,
    height: 6,
    top: 6.5,
    left: 11,
    borderRadius: 1,
  },
  clockHandDiag: {
    position: 'absolute',
    width: 5,
    height: 2,
    top: 12.2,
    left: 11.2,
    borderRadius: 1,
    transform: [{ rotate: '32deg' }],
  },
});
