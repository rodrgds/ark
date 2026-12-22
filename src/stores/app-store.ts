import { create } from 'zustand';
import { DatabaseClient } from '@/services/db/client';
import { SettingsRepository } from '@/services/db/repositories/settings.repo';
import { useThemeStore } from '@/stores/theme-store';
import { unlockVaultForService } from '@/stores/auth-store';
import type { OnboardingState, VaultState } from '@/types/db';
import { isErrorLike } from '@/lib/decode';
import { logger } from '@/lib/logger';

type AppState = {
  booting: boolean;
  booted: boolean;
  bootProgress: number;
  bootStatus: string;
  onboarding: OnboardingState | null;
  vault: VaultState | null;
  error: string | null;
  boot: () => Promise<void>;
  retryBoot: () => Promise<void>;
  refresh: () => Promise<void>;
  completeOnboarding: () => Promise<void>;
};

let bootPromise: Promise<void> | null = null;
let maintenancePromise: Promise<void> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  booting: false,
  booted: false,
  bootProgress: 0,
  bootStatus: 'Preparing offline systems...',
  onboarding: null,
  vault: null,
  error: null,
  boot: async () => {
    if (bootPromise) return bootPromise;
    bootPromise = runBoot(set, get, false);
    try {
      await bootPromise;
    } finally {
      bootPromise = null;
    }
  },
  retryBoot: async () => {
    if (get().booting) return;
    bootPromise = runBoot(set, get, true);
    try {
      await bootPromise;
    } finally {
      bootPromise = null;
    }
  },
  refresh: async () => {
    const [onboarding, vault] = await Promise.all([
      SettingsRepository.getOnboardingState(),
      SettingsRepository.getVaultState(),
    ]);
    if (!vault.isInitialized) unlockVaultForService();
    set({ onboarding, vault });
  },
  completeOnboarding: async () => {
    await SettingsRepository.updateOnboardingState({
      hasSeenIntro: true,
      completedAt: Date.now(),
    });
    await get().refresh();
  },
}));

async function runBoot(
  set: (partial: Partial<AppState>) => void,
  get: () => AppState,
  isRetry: boolean
) {
  set({
    booting: true,
    booted: false,
    error: null,
    bootProgress: 0,
    bootStatus: isRetry ? 'Retrying offline systems...' : 'Preparing offline systems...',
  });
  try {
    set({ bootProgress: 0.2, bootStatus: 'Opening local storage' });
    await DatabaseClient.getDb();
    set({ bootProgress: 0.65, bootStatus: 'Loading preferences' });
    const [, onboarding, vault] = await Promise.all([
      useThemeStore.getState().init(),
      SettingsRepository.getOnboardingState(),
      SettingsRepository.getVaultState(),
    ]);
    if (!vault.isInitialized) unlockVaultForService();
    set({
      bootProgress: 1,
      bootStatus: 'Ready',
      booting: false,
      booted: true,
      onboarding,
      vault,
      error: null,
    });
    schedulePostBootMaintenance();
  } catch (error) {
    logger.error('App boot failed', error);
    set({
      booting: false,
      booted: false,
      error: describeBootError(error),
    });
    void get;
  }
}

function schedulePostBootMaintenance() {
  if (maintenancePromise) return maintenancePromise;
  maintenancePromise = waitForPostBootIdle()
    .then(runPostBootMaintenance)
    .finally(() => {
      maintenancePromise = null;
    });
  return maintenancePromise;
}

function waitForPostBootIdle() {
  return new Promise<void>((resolve) => {
    // SAFETY: requestIdleCallback exists in Hermes/globalThis where provided; the
    // declared shape matches the WHATWG signature without a DOM lib dependency.
    const idleGlobal = globalThis as typeof globalThis & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    };
    if (idleGlobal.requestIdleCallback) {
      idleGlobal.requestIdleCallback(resolve, { timeout: 1_500 });
      return;
    }
    if ('requestAnimationFrame' in globalThis) {
      globalThis.requestAnimationFrame(() => setTimeout(resolve, 0));
      return;
    }
    setTimeout(resolve, 0);
  });
}

async function runPostBootMaintenance() {
  await Promise.all([
    runMaintenanceTask('prepare app folders', async () => {
      const { FileSystemService } = await import('@/services/files/filesystem.service');
      await FileSystemService.ensureAppDirectories();
    }),
    runMaintenanceTask('prepare offline content', async () => {
      const [{ ContentRepository }, { AuthoredGuideSeedService }] = await Promise.all([
        import('@/services/db/repositories/content.repo'),
        import('@/services/content/authored-guide-seed.service'),
      ]);
      await ContentRepository.seedStarterPacks();
      await AuthoredGuideSeedService.seed();
    }),
    runMaintenanceTask('recover downloads', async () => {
      const { DownloadManagerService } = await import('@/services/files/download-manager.service');
      await DownloadManagerService.recoverPendingDownloads();
    }),
    runMaintenanceTask('prepare maps', async () => {
      const { MapService } = await import('@/services/maps/map.service');
      await MapService.loadMapLibre();
    }),
    runMaintenanceTask('recover track recording', async () => {
      const { TrackRecordingService } = await import('@/services/tracks/track-recording.service');
      await TrackRecordingService.recoverActiveRecording();
    }),
  ]);
}

async function runMaintenanceTask(label: string, task: () => Promise<void>) {
  try {
    await task();
  } catch (error) {
    logger.warn(`Post-start task failed: ${label}`, error);
  }
}

export function waitForAppMaintenanceForTests() {
  return maintenancePromise ?? Promise.resolve();
}

function describeBootError<T>(error: T) {
  if (isErrorLike(error)) return error.message;
  try {
    const serialized = JSON.stringify(error);
    if (serialized && serialized !== '{}') return serialized;
  } catch {
    // Fall back to the normal string conversion below.
  }
  return String(error);
}
