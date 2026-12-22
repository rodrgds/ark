import type { NotificationResponse } from 'expo-notifications';

import '../polyfills';
import '@/global.css';
import '@/services/tracks/track-location-task';

import { getNavigationTheme } from '@/lib/theme';
import { BottomSheetProvider } from '@swmansion/react-native-bottom-sheet';
import { initExecutorch } from 'react-native-executorch';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher';
import { PortalHost } from '@rn-primitives/portal';
import { router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as React from 'react';
import { LogBox, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ArkMark } from '@/components/brand/ark-logo';
import { ArkKeyboardProvider } from '@/components/layout/keyboard-controller';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { SheetAlertProvider } from '@/components/ui/sheet-alert';
import { Text } from '@/components/ui/text';
import { AutoLockService } from '@/services/security/autolock.service';
import { useAppStore } from '@/stores/app-store';
import { useThemeStore } from '@/stores/theme-store';

initExecutorch({ resourceFetcher: ExpoResourceFetcher });
LogBox.ignoreLogs([
  'SafeAreaView has been deprecated',
  'ProgressBarAndroid has been extracted from react-native core',
  'Clipboard has been extracted from react-native core',
  'InteractionManager has been deprecated',
  '[React Native ExecuTorch] No content-length header',
]);
SplashScreen.setOptions({ duration: 220, fade: true });
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export default function RootLayout() {
  const boot = useAppStore((state) => state.boot);
  const retryBoot = useAppStore((state) => state.retryBoot);
  const booted = useAppStore((state) => state.booted);
  const booting = useAppStore((state) => state.booting);
  const bootProgress = useAppStore((state) => state.bootProgress);
  const bootStatus = useAppStore((state) => state.bootStatus);
  const error = useAppStore((state) => state.error);
  const effectiveTheme = useThemeStore((state) => state.effectiveTheme);
  const accentPreference = useThemeStore((state) => state.accentPreference);
  const systemAccentColors = useThemeStore((state) => state.systemAccentColors);

  React.useEffect(() => {
    boot();
  }, [boot]);

  React.useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  React.useEffect(() => AutoLockService.bindAppState(), []);

  React.useEffect(() => {
    let disposed = false;
    let unbindDownloads: (() => void) | undefined;
    let unbindMaps: (() => void) | undefined;
    void Promise.all([
      import('@/services/files/download-manager.service'),
      import('@/services/maps/offline-map.service'),
    ])
      .then(([{ DownloadManagerService }, { OfflineMapService }]) => {
        if (disposed) return;
        unbindDownloads = DownloadManagerService.bindLifecycle();
        unbindMaps = OfflineMapService.bindLifecycle();
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unbindDownloads?.();
      unbindMaps?.();
    };
  }, []);

  if (!booted) {
    return (
      <GestureHandlerRootView className="bg-background flex-1">
        <SafeAreaProvider>
          <StatusBar style={effectiveTheme === 'light' ? 'dark' : 'light'} />
          <StartupScreen
            booting={booting}
            error={error}
            progress={bootProgress}
            retry={retryBoot}
            status={bootStatus}
          />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView className="bg-background flex-1">
      <SafeAreaProvider>
        <ArkKeyboardProvider>
          <ThemedNavigator
            accentPreference={accentPreference}
            effectiveTheme={effectiveTheme}
            error={error}
            systemAccentColors={systemAccentColors}
          />
        </ArkKeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function StartupScreen({
  booting,
  error,
  progress,
  retry,
  status,
}: {
  booting: boolean;
  error: string | null;
  progress: number;
  retry: () => Promise<void>;
  status: string;
}) {
  return (
    <View className="bg-background flex-1 items-center justify-center px-8">
      <View className="w-full max-w-80 items-center gap-6">
        <ArkMark size={80} />
        <View className="items-center gap-2">
          <Text variant="h1" className="text-center">
            Ark
          </Text>
          <Text variant="muted" className="text-center">
            {error ? 'Ark could not finish starting.' : status}
          </Text>
        </View>
        {error ? (
          <View className="w-full gap-4">
            <Text variant="muted" className="text-center">
              {error}
            </Text>
            <Button onPress={retry} disabled={booting} accessibilityLabel="Try starting Ark again">
              <Text>{booting ? 'Trying again…' : 'Try again'}</Text>
            </Button>
          </View>
        ) : (
          <Progress value={progress} className="w-full" accessibilityLabel="Ark startup progress" />
        )}
      </View>
    </View>
  );
}

function ThemedNavigator({
  accentPreference,
  effectiveTheme,
  error,
  systemAccentColors,
}: {
  accentPreference: ReturnType<typeof useThemeStore.getState>['accentPreference'];
  effectiveTheme: ReturnType<typeof useThemeStore.getState>['effectiveTheme'];
  error: string | null;
  systemAccentColors: ReturnType<typeof useThemeStore.getState>['systemAccentColors'];
}) {
  const navTheme = React.useMemo(
    () => getNavigationTheme(effectiveTheme, accentPreference, systemAccentColors),
    [accentPreference, effectiveTheme, systemAccentColors]
  );
  const themeColors = navTheme.colors;
  useDownloadNotificationNavigation();

  return (
    <ThemeProvider value={navTheme}>
      <BottomSheetProvider>
        <SheetAlertProvider>
          <View className="flex-1" onTouchStart={AutoLockService.touch}>
            <StatusBar style={effectiveTheme === 'light' ? 'dark' : 'light'} />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: themeColors.background },
                headerTintColor: themeColors.text,
                contentStyle: { backgroundColor: themeColors.background },
              }}>
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="onboarding" options={{ headerShown: false }} />
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="chat" options={{ headerShown: false }} />
              <Stack.Screen name="tools" options={{ headerShown: false }} />
              <Stack.Screen name="content" options={{ headerShown: false }} />
              <Stack.Screen name="documents" options={{ headerShown: false }} />
              <Stack.Screen name="library" options={{ headerShown: false }} />
              <Stack.Screen name="easter-egg" options={{ headerShown: false }} />
              <Stack.Screen name="notes" options={{ headerShown: false }} />
              <Stack.Screen name="tracks" options={{ headerShown: false }} />
            </Stack>
            {error ? (
              <View className="bg-destructive p-3">
                <Text className="text-white">{error}</Text>
              </View>
            ) : null}
            <PortalHost />
          </View>
        </SheetAlertProvider>
      </BottomSheetProvider>
    </ThemeProvider>
  );
}

function useDownloadNotificationNavigation() {
  React.useEffect(() => {
    let subscription: { remove: () => void } | null = null;
    const handled = new Set<string>();

    function handleResponse(response: NotificationResponse | null) {
      const request = response?.notification?.request;
      const data = request?.content?.data;
      if (!data?.downloadId) return;
      const key = request?.identifier ?? String(data.downloadId);
      if (handled.has(key)) return;
      handled.add(key);
      const downloadId = String(data.downloadId);
      router.push({
        pathname: '/(tabs)/settings',
        params: { tab: 'downloads', downloadId },
      });
    }

    void import('expo-notifications')
      .then((Notifications) => {
        subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
        void Notifications.getLastNotificationResponseAsync?.()
          .then(handleResponse)
          .catch(() => undefined);
      })
      .catch(() => undefined);

    return () => subscription?.remove();
  }, []);
}
