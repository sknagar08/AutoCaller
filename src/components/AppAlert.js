import React, {
  createContext,
  useCallback,
  useContext,
  useState,
} from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS } from '../theme/colors';

const AlertContext = createContext({
  showAlert: () => {},
});

/**
 * Provides a clean, custom alert dialog across all screens.
 * - Primary action button uses a primary filled style.
 * - Cancel and secondary buttons use a red text-only style.
 */
export function AlertProvider({ children }) {
  const [alertState, setAlertState] = useState(null);

  const showAlert = useCallback(({ title, message, buttons }) => {
    const resolvedButtons =
      Array.isArray(buttons) && buttons.length > 0
        ? buttons
        : [{ text: 'OK', role: 'primary' }];
    setAlertState({
      title: title || '',
      message: message || '',
      buttons: resolvedButtons,
    });
  }, []);

  const dismiss = useCallback(() => {
    setAlertState(null);
  }, []);

  const handleButtonPress = btn => {
    setAlertState(null);
    if (typeof btn.onPress === 'function') {
      btn.onPress();
    }
  };

  const handleRequestClose = () => {
    if (!alertState) {
      return;
    }
    const cancelBtn = alertState.buttons.find(b => b.role === 'cancel');
    dismiss();
    if (cancelBtn && typeof cancelBtn.onPress === 'function') {
      cancelBtn.onPress();
    }
  };

  // Order buttons cleanly: secondary/cancel text-red buttons first, primary filled button on the right.
  const orderedButtons = alertState
    ? [
        ...alertState.buttons.filter(b => b.role !== 'primary'),
        ...alertState.buttons.filter(b => b.role === 'primary'),
      ]
    : [];

  return (
    <AlertContext.Provider value={{ showAlert }}>
      {children}
      <Modal
        visible={Boolean(alertState)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleRequestClose}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            {alertState?.title ? (
              <Text style={styles.title}>{alertState.title}</Text>
            ) : null}
            {alertState?.message ? (
              <Text style={styles.message}>{alertState.message}</Text>
            ) : null}

            <View style={styles.actionsRow}>
              {orderedButtons.map((btn, index) => {
                const isPrimary = btn.role === 'primary';
                return (
                  <Pressable
                    key={`${btn.text}-${index}`}
                    onPress={() => handleButtonPress(btn)}
                    style={({ pressed }) => [
                      isPrimary ? styles.primaryBtn : styles.cancelTextBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Text
                      style={
                        isPrimary ? styles.primaryBtnText : styles.cancelText
                      }>
                      {btn.text}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </AlertContext.Provider>
  );
}

export function useAppAlert() {
  return useContext(AlertContext);
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    elevation: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  message: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  actionsRow: {
    marginTop: 22,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
    minWidth: 84,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: COLORS.primaryText,
    fontSize: 14,
    fontWeight: '700',
  },
  cancelTextBtn: {
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  cancelText: {
    color: COLORS.danger,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
