import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NativeModules, Switch, Text } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaProvider: ({ children }) =>
      ReactLib.createElement(View, null, children),
    SafeAreaView: ({ children, style }) =>
      ReactLib.createElement(View, { style }, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('@react-navigation/native', () => {
  const ReactLib = require('react');
  return {
    NavigationContainer: ({ children }) =>
      ReactLib.createElement(ReactLib.Fragment, null, children),
  };
});

jest.mock('@react-navigation/bottom-tabs', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    createBottomTabNavigator: () => ({
      Navigator: ({ children }) => ReactLib.createElement(View, null, children),
      Screen: ({ children }) =>
        typeof children === 'function'
          ? children({ navigation: { navigate: jest.fn() } })
          : null,
    }),
  };
});

NativeModules.AutoCallerModule = {
  scheduleCall: jest.fn(() =>
    Promise.resolve({
      id: 'sched_1',
      requestCode: 1001,
      scheduled: true,
      enabled: true,
      nextTriggerTimestamp: Date.now() + 60000,
      nextTriggerFormatted: '',
      canScheduleExactAlarms: true,
      errorCode: '',
      message: '',
    }),
  ),
  cancelSchedule: jest.fn(() =>
    Promise.resolve({ id: 'sched_1', cancelled: true, enabled: false }),
  ),
  deleteSchedule: jest.fn(() => Promise.resolve(true)),
  cancelCall: jest.fn(() => Promise.resolve({ cancelled: true, enabled: false })),
  getNativeSchedules: jest.fn(() => Promise.resolve([])),
  openDatePicker: jest.fn(() => Promise.resolve({ cancelled: true })),
  checkPermissions: jest.fn(() =>
    Promise.resolve({
      callPhoneGranted: true,
      readContactsGranted: false,
      readPhoneStateGranted: true,
      postNotificationsGranted: true,
      canScheduleExactAlarms: true,
      ignoringBatteryOptimizations: true,
      hasSimReady: true,
      isAirplaneModeOn: false,
      callCapableAccountCount: 1,
      hasDefaultOutgoingAccount: true,
      isDefaultDialer: false,
      androidSdkInt: 35,
      androidRelease: '15',
      deviceManufacturer: 'Google',
      deviceModel: 'Pixel',
    }),
  ),
  getNativeCallHistory: jest.fn(() => Promise.resolve([])),
  clearNativeCallHistory: jest.fn(() => Promise.resolve(true)),
};

const App = require('../App').default;

test('renders Auto Caller 2-tab home when required permissions are granted', async () => {
  let tree;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
    await Promise.resolve();
  });
  const texts = tree.root
    .findAllByType(Text)
    .map(n =>
      Array.isArray(n.props.children)
        ? n.props.children.join('')
        : String(n.props.children ?? ''),
    )
    .join(' | ');
  expect(texts).toContain('No Scheduled Calls');
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('renders startup permissions gate when required permissions are missing', async () => {
  NativeModules.AutoCallerModule.checkPermissions.mockResolvedValueOnce({
    callPhoneGranted: false,
    readContactsGranted: false,
    readPhoneStateGranted: false,
    postNotificationsGranted: false,
    canScheduleExactAlarms: false,
    ignoringBatteryOptimizations: true,
    hasSimReady: true,
    isAirplaneModeOn: false,
    callCapableAccountCount: 0,
    hasDefaultOutgoingAccount: false,
    isDefaultDialer: false,
    androidSdkInt: 35,
    androidRelease: '15',
    deviceManufacturer: 'Google',
    deviceModel: 'Pixel',
  });

  let tree;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
    await Promise.resolve();
  });
  const json = JSON.stringify(tree.toJSON());
  expect(json).toContain('Allow the required permissions');
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('HomeScreen renders schedule rows with date/name or fallback number and toggle', async () => {
  const ReactLib = require('react');
  const { HomeScreen } = require('../src/screens/HomeScreen');

  const onToggleItem = jest.fn();
  const onPressItem = jest.fn();
  let tree;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      ReactLib.createElement(HomeScreen, {
        schedules: [
          {
            id: '1',
            hour: 5,
            minute: 0,
            repeatDaily: true,
            scheduledDate: '',
            contactName: 'Mom',
            phoneNumber: '+15551234567',
            enabled: true,
          },
          {
            id: '2',
            hour: 9,
            minute: 30,
            repeatDaily: false,
            scheduledDate: '2030-01-15',
            contactName: '',
            phoneNumber: '+15559876543',
            enabled: false,
          },
        ],
        permissions: { isAirplaneModeOn: false, hasSimReady: true },
        onAddNew: jest.fn(),
        onPressItem,
        onToggleItem,
      }),
    );
  });

  const texts = tree.root
    .findAllByType(Text)
    .map(n =>
      Array.isArray(n.props.children)
        ? n.props.children.join('')
        : String(n.props.children ?? ''),
    )
    .join(' | ');
  expect(texts).toContain('5:00 AM');
  expect(texts).toContain('Every day | Mom');
  expect(texts).toContain('9:30 AM');
  expect(texts).toContain('+15559876543');

  const switches = tree.root.findAllByType(Switch);
  expect(switches).toHaveLength(2);

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('AppAlert renders primary filled button and red text cancel button', async () => {
  const ReactLib = require('react');
  const { AlertProvider, useAppAlert } = require('../src/components/AppAlert');

  let trigger;
  function Probe() {
    const { showAlert } = useAppAlert();
    trigger = showAlert;
    return null;
  }

  let tree;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      ReactLib.createElement(
        AlertProvider,
        null,
        ReactLib.createElement(Probe),
      ),
    );
  });

  await ReactTestRenderer.act(async () => {
    trigger({
      title: 'Time Has Passed',
      message: 'Pick a future time.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Edit Time', role: 'primary' },
      ],
    });
  });

  const json = JSON.stringify(tree.toJSON());
  expect(json).toContain('Time Has Passed');
  expect(json).toContain('Cancel');
  expect(json).toContain('Edit Time');

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('TimeWheelPicker renders and updates 24-hour time on item press', async () => {
  const ReactLib = require('react');
  const { TimeWheelPicker } = require('../src/components/TimeWheelPicker');

  const onChange = jest.fn();
  let tree;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      ReactLib.createElement(TimeWheelPicker, {
        hour: 5,
        minute: 0,
        onChange,
      }),
    );
  });

  const textNodes = tree.root.findAllByType(Text);
  const minute59Text = textNodes.find(n => n.props.children === '59');
  const pmText = textNodes.find(n => n.props.children === 'PM');

  expect(minute59Text).toBeTruthy();
  expect(pmText).toBeTruthy();

  const findPressableParent = node => {
    let cur = node.parent;
    while (cur && typeof cur.props?.onPress !== 'function') {
      cur = cur.parent;
    }
    return cur;
  };

  await ReactTestRenderer.act(async () => {
    findPressableParent(minute59Text).props.onPress();
    findPressableParent(pmText).props.onPress();
  });

  expect(onChange).toHaveBeenCalledWith({ hour: 5, minute: 59 });
  expect(onChange).toHaveBeenCalledWith({ hour: 17, minute: 0 });

  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});
