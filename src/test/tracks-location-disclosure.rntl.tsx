import { beforeEach, describe, expect, mock, test } from 'bun:test';
import * as React from 'react';
import { installCommonRntlMocks } from '@/test/rntl-mocks';
import type { Track } from '@/types/tracks';

type SvgMockProps = { [key: string]: string | number | boolean | undefined };

installCommonRntlMocks(mock);

const { fireEvent, render, waitFor } = await import('@testing-library/react-native');

const startRecording = mock(async () => undefined);
const requestPermission = mock(async () => ({
  foregroundPermissionGranted: true,
  backgroundPermissionGranted: true,
  needsSettings: false,
}));
const openSettings = mock(async () => undefined);

// SAFETY: the expo modules global only needs an EventEmitter stub in this test build
const expoGlobal = globalThis as { expo?: object };
expoGlobal.expo ??= {
  EventEmitter: class {
    addListener() {
      return { remove: () => undefined };
    }
    removeAllListeners() {
      return undefined;
    }
    removeListener() {
      return undefined;
    }
    emit() {
      return undefined;
    }
    listenerCount() {
      return 0;
    }
  },
};

const { Linking } = await import('react-native');
const openUrl = mock(async () => undefined);
Linking.openURL = openUrl;
Linking.openSettings = openSettings;

const fieldPreferences = {
  unitSystem: 'metric',
  rateMode: 'activity',
  defaultTrackActivity: 'hike',
  recordingProfile: 'normal',
} as const;

function trackStoreState(permissions: { foreground: boolean; background: boolean }) {
  return {
    activeTrack: null,
    lastPoint: null,
    markers: [],
    foregroundPermissionGranted: permissions.foreground,
    backgroundPermissionGranted: permissions.background,
    loading: false,
    error: null,
    refresh: async () => undefined,
    requestLocationPermission: requestPermission,
    start: startRecording,
    pause: async () => undefined,
    resume: async () => undefined,
    finish: async () => undefined,
    discard: async () => undefined,
  };
}

const storeWithoutPermissions = trackStoreState({ foreground: true, background: false });
const storeWithoutPermissionsModule = () => ({
  useTrackStore: Object.assign(
    <T,>(selector: (state: ReturnType<typeof trackStoreState>) => T) =>
      selector(storeWithoutPermissions),
    {
      getState: () => storeWithoutPermissions,
    }
  ),
});

const storeWithPermissions = trackStoreState({ foreground: true, background: true });
const storeWithPermissionsModule = () => ({
  useTrackStore: Object.assign(
    <T,>(selector: (state: ReturnType<typeof trackStoreState>) => T) =>
      selector(storeWithPermissions),
    {
      getState: () => storeWithPermissions,
    }
  ),
});

mock.module('expo-router', () => ({
  router: {
    push: () => undefined,
  },
  useFocusEffect: (effect: () => void | (() => void)) => {
    React.useEffect(effect, [effect]);
  },
}));

mock.module('@/services/db/repositories/tracks.repo', () => ({
  TracksRepository: {
    listTracks: async (): Promise<Track[]> => [],
    listPoints: async () => [],
    getActiveTrack: async () => null,
    getLastPoint: async () => null,
    listMarkers: async () => [],
  },
}));

mock.module('@/services/tracks/track-recording.service', () => ({
  TrackRecordingService: {
    subscribe: () => () => undefined,
    getSnapshot: async () => ({
      activeTrack: null,
      lastPoint: null,
      markers: [],
      foregroundPermissionGranted: true,
      backgroundPermissionGranted: true,
    }),
  },
}));

mock.module('@/services/preferences/preferences.service', () => ({
  PreferencesService: {
    getFieldPreferences: async () => fieldPreferences,
    subscribeFieldPreferences: () => () => undefined,
  },
}));

mock.module('@/stores/track-store', storeWithoutPermissionsModule);

mock.module('@swmansion/react-native-bottom-sheet', () => ({
  BottomSheetProvider: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

mock.module('react-native-svg', () => ({
  default: ({ children, ...props }: React.PropsWithChildren<SvgMockProps>) =>
    React.createElement('Svg', props, children),
  Path: (props: SvgMockProps) => React.createElement('Path', props),
}));

mock.module('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  launchCameraAsync: async () => ({ canceled: true, assets: [] }),
  requestCameraPermissionsAsync: async () => ({ granted: false }),
}));

mock.module('@/components/layout/keyboard-controller', () => ({
  ArkKeyboardAwareScrollView: ({
    children,
    contentContainerStyle,
    ...props
  }: React.PropsWithChildren<{ contentContainerStyle?: unknown }>) =>
    React.createElement(
      'ScrollView',
      props,
      React.createElement('View', { style: contentContainerStyle }, children)
    ),
  ArkKeyboardAvoidingView: ({ children }: React.PropsWithChildren) =>
    React.createElement('View', null, children),
}));

mock.module('@/components/ui/input', () => ({
  Input: (props: React.ComponentProps<typeof import('react-native').TextInput>) =>
    React.createElement('TextInput', props),
}));

describe('TracksScreen location disclosure', () => {
  beforeEach(() => {
    mock.module('@/stores/track-store', storeWithoutPermissionsModule);
    openUrl.mockClear();
    openSettings.mockClear();
    startRecording.mockClear();
    requestPermission.mockResolvedValue({
      foregroundPermissionGranted: true,
      backgroundPermissionGranted: true,
      needsSettings: false,
    });
  });

  test('shows the prominent disclosure and requests permission before starting', async () => {
    const { default: TracksScreen } = await import('@/app/(tabs)/tracks');

    const view = await render(<TracksScreen />);

    await view.findByText('Recordings');
    await fireEvent.press(view.getByText('New'));
    await fireEvent.press(view.getByText('Start Recording'));

    expect(view.getByText('Location access')).toBeOnTheScreen();
    expect(view.getByText(/keeps recording when the screen is locked/)).toBeOnTheScreen();
    expect(view.getByText('Read the privacy policy')).toBeOnTheScreen();

    await fireEvent.press(view.getByText('Allow Location Access'));
    expect(requestPermission).toHaveBeenCalled();
    await waitFor(() => {
      expect(startRecording).toHaveBeenCalled();
    });
  });

  test('skips the disclosure when location permissions are already granted', async () => {
    mock.module('@/stores/track-store', storeWithPermissionsModule);

    const { default: TracksScreen } = await import('@/app/(tabs)/tracks');
    const view = await render(<TracksScreen />);

    await view.findByText('Recordings');
    await fireEvent.press(view.getByText('New'));
    await fireEvent.press(view.getByText('Start Recording'));

    expect(view.queryByText('Location access')).toBeNull();
    await waitFor(() => {
      expect(startRecording).toHaveBeenCalled();
    });
  });

  test('opens device settings when the permission cannot be asked again', async () => {
    requestPermission.mockResolvedValue({
      foregroundPermissionGranted: false,
      backgroundPermissionGranted: false,
      needsSettings: true,
    });

    const { default: TracksScreen } = await import('@/app/(tabs)/tracks');
    const view = await render(<TracksScreen />);

    await view.findByText('Recordings');
    await fireEvent.press(view.getByText('New'));
    await fireEvent.press(view.getByText('Start Recording'));

    await fireEvent.press(view.getByText('Allow Location Access'));
    await waitFor(() => {
      expect(openSettings).toHaveBeenCalled();
    });
    expect(startRecording).not.toHaveBeenCalled();
  });

  test('privacy policy link opens the Ark privacy policy', async () => {
    const { default: TracksScreen } = await import('@/app/(tabs)/tracks');
    const view = await render(<TracksScreen />);

    await view.findByText('Recordings');
    await fireEvent.press(view.getByText('New'));
    await fireEvent.press(view.getByText('Start Recording'));

    await fireEvent.press(view.getByText('Read the privacy policy'));
    await waitFor(() => {
      expect(openUrl).toHaveBeenCalledWith('https://ark.rgo.pt/privacy-policy');
    });
  });
});
