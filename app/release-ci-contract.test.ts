import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// The parsed JSON files are repo-owned, versioned inputs whose shape the
// assertions below pin down; a drift fails this suite instead of runtime.
type ExpoPluginConfig = { [key: string]: string | number | boolean | undefined };

function parseJsonFile<T>(path: string): T {
  // SAFETY: these JSON files are repo-owned, versioned inputs; a shape drift
  // fails the assertions in this suite rather than shipping.
  return JSON.parse(readFileSync(join(process.cwd(), path), 'utf8')) as T;
}

describe('release CI contracts', () => {
  test('package scripts expose the local release gates', () => {
    const pkg = parseJsonFile<{ scripts: Record<string, string> }>('package.json');

    expect(pkg.scripts.typecheck).toContain('bun run typecheck:app');
    expect(pkg.scripts.typecheck).toContain('bun run typecheck:tests');
    expect(pkg.scripts['typecheck:app']).toBe('tsc --noEmit');
    expect(pkg.scripts['typecheck:tests']).toContain('tsconfig.tests.json');
    expect(pkg.scripts.lint).toBe('oxlint');
    expect(pkg.scripts.format).toBe('oxfmt .');
    expect(pkg.scripts.check).toContain('bun run typecheck');
    expect(pkg.scripts.check).toContain('bun run lint');
    expect(pkg.scripts.check).toContain('bun run test');
    expect(pkg.scripts.check).toContain('bun run check:repo');
    expect(pkg.scripts['check:repo']).toBe('node scripts/check-repo-hygiene.mjs');
    expect(existsSync(join(process.cwd(), 'scripts/check-repo-hygiene.mjs'))).toBe(true);
    expect(pkg.scripts.test).toBe('bun scripts/run-tests.mjs');
    expect(pkg.scripts.verify).toContain('bun run format:check');
    expect(pkg.scripts.verify).toContain('bun run check');
    expect(pkg.scripts.verify).toContain('bun run build-or-docs');
    const testRunner = readFileSync(join(process.cwd(), 'scripts/run-tests.mjs'), 'utf8');
    expect(testRunner).toContain("const TEST_ROOTS = ['app', 'src', 'modules']");
    expect(testRunner).toContain('UNIT_TEST_PATTERN');
    expect(testRunner).toContain('RNTL_TEST_PATTERN');
    expect(testRunner).toContain("for (const test of unitTests) run(['test', test])");
    expect(testRunner).toContain(
      "for (const test of mountedTests) run(['test', test, '--timeout', '12000'])"
    );
    expect(pkg.scripts['android:build:dev']).toContain('assembleStandardDebug');
    expect(pkg.scripts['android:build:prod']).toContain('assembleStandardRelease');
    expect(pkg.scripts['android:build:fdroid']).toContain('assembleFdroidRelease');
    expect(pkg.scripts['android:build:fdroid']).toContain('arkAbiSplits');
    expect(pkg.scripts['android:release:apks']).toBe('bash scripts/android-release-apks.sh');
    expect(pkg.scripts['ios:build:sim']).toBe('bash scripts/ios-simulator-build.sh');
    expect(pkg.scripts['agent:preflight']).toBe('node scripts/agent-preflight.mjs');
    expect(pkg.scripts['agent:preflight:native']).toContain('--native');
    expect(pkg.scripts['agent:preflight:release']).toContain('--release');
    expect(pkg.scripts.web).toBe('node scripts/start-web.mjs');

    const agentPreflight = readFileSync(join(process.cwd(), 'scripts/agent-preflight.mjs'), 'utf8');
    expect(agentPreflight).toContain("run('git', ['status', '--short', '--branch'])");
    expect(agentPreflight).toContain("run('adb', ['devices', '-l'])");
    expect(agentPreflight).toContain('statfsSync(repoRoot)');
    expect(agentPreflight).toContain(
      'android/app/build/outputs/apk/standard/release/app-standard-universal-release.apk'
    );

    const buildSend = readFileSync(join(process.cwd(), 'scripts/build-send.mjs'), 'utf8');
    expect(buildSend).toContain('MIN_FREE_BUILD_BYTES');
    expect(buildSend).toContain('checkBuildSpace()');

    const webScript = readFileSync(join(process.cwd(), 'scripts/start-web.mjs'), 'utf8');
    const metroConfig = readFileSync(join(process.cwd(), 'metro.config.js'), 'utf8');
    expect(webScript).toContain("ARK_DISABLE_WORKLETS_BUNDLE_MODE: '1'");
    expect(metroConfig).toContain('react-native-executorch.web.ts');
    expect(metroConfig).toContain('react-native-bottom-sheet.web.ts');
    expect(metroConfig).toContain("Cross-Origin-Embedder-Policy', 'require-corp'");
    expect(metroConfig).toContain("Cross-Origin-Opener-Policy', 'same-origin'");

    const iosBuildScript = readFileSync(
      join(process.cwd(), 'scripts/ios-simulator-build.sh'),
      'utf8'
    );
    expect(iosBuildScript).toContain('ARK_IOS_SIM_ARCHS');
    expect(iosBuildScript).toContain('ARK_IOS_XCODEBUILD_QUIET');
    expect(iosBuildScript).toContain('ARK_IOS_XCODEBUILD_LOG');
    expect(iosBuildScript).toContain('ARCHS="${ios_sim_archs}"');
  });

  test('pre-commit runs the same local checks as release gates', () => {
    // Pre-commit hooks are now declared in devenv.nix (git-hooks.hooks.*)
    // and materialized by `devenv:git-hooks:install` on every shell
    // entry. The legacy `.githooks/pre-commit` shell script was removed
    // in 5ff6f93; do not reintroduce it.
    const devenvNix = readFileSync(join(process.cwd(), 'devenv.nix'), 'utf8');

    // The devenv-installed hook config must drive the same gates as the
    // GitHub Actions release workflow: typecheck, lint, format, and tests.
    for (const hook of ['typecheck', 'lint', 'test', 'format-check']) {
      expect(devenvNix).toContain(`${hook} = {`);
      expect(devenvNix).toContain(`name = "${hook}-wrapper"`);
    }
    expect(devenvNix).toContain('bun run format:check');
    expect(devenvNix).toContain('bunx tsc --noEmit');
    expect(devenvNix).toContain('bun run lint');
    expect(devenvNix).toContain('bun run test');

    const oxlintConfig = readFileSync(join(process.cwd(), '.oxlintrc.json'), 'utf8');
    expect(oxlintConfig).toContain('anti-slop');
    expect(existsSync(join(process.cwd(), 'tools/oxlint/anti-slop/index.ts'))).toBe(true);

    const gitignore = readFileSync(join(process.cwd(), '.gitignore'), 'utf8');
    expect(gitignore).toContain('.githooks/');
    expect(gitignore).toContain('.pre-commit-config.yaml');

    const trackedGeneratedHooks = spawnSync(
      'git',
      ['ls-files', '.githooks/pre-commit', '.pre-commit-config.yaml'],
      {
        cwd: process.cwd(),
        encoding: 'utf8',
      }
    );
    expect(trackedGeneratedHooks.status).toBe(0);
    expect(trackedGeneratedHooks.stdout.trim()).toBe('');

    // The CI workflow must wire the same checks. The current shape calls
    // the dev-shell scripts (format-check / typecheck / lint) directly and
    // 'bun run test' for the rntl-suite (package.json script, not a Bash
    // builtin). Earlier shapes called 'bun run typecheck' / 'bun run lint' /
    // 'bun run test' directly; both forms are accepted here so future
    // refactors don't have to keep the indirection-or-not decision in sync
    // with this contract.
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/ci.yml'), 'utf8');
    expect(workflow).toContain("'.gitignore'");
    expect(workflow).toContain("'devenv.nix'");
    expect(workflow).toContain("'devenv.yaml'");
    expect(workflow).toContain("'devenv.lock'");
    expect(workflow).toContain("'scripts/**'");
    expect(workflow).toContain("'plugins/**'");
    expect(workflow).toContain('iOS Simulator Build');

    const workflowUsesVerify = /(^|\s)verify(\s|$)/m.test(workflow);
    const devShellName = (name: string) =>
      // Either the dev-shell script name appears in the workflow OR the
      // workflow invokes the package.json script directly via `bun run`.
      workflow.includes(name) || workflow.includes(`bun run ${name}`);
    expect(workflowUsesVerify || devShellName('typecheck')).toBe(true);
    expect(workflowUsesVerify || devShellName('lint')).toBe(true);
    expect(workflowUsesVerify || workflow.includes('bun run test')).toBe(true);
    expect(workflow).toContain('bun run ios:build:sim');
    expect(workflow).toContain('ARK_IOS_PREBUILD');
  });

  test('GitHub Actions runs install, checks, tests, and an iOS simulator build', () => {
    // Ark delegates Android debug builds to a separate project for now;
    // the in-repo CI runs devenv shell scripts (format-check / typecheck
    // / lint) and `bun run test` for the scoped rntl-suite. The Android gate is
    // documented in docs/release-readiness.md and will be re-added to this
    // workflow once a CI SDK cache strategy is decided. The strings that
    // used to live here (`bun run android:build:dev`,
    // `actions/upload-artifact@v4`, `android/app/build/outputs/apk/debug/*.apk`)
    // are intentionally absent and asserted so.
    const workflowPath = join(process.cwd(), '.github/workflows/ci.yml');
    expect(existsSync(workflowPath)).toBe(true);

    const workflow = readFileSync(workflowPath, 'utf8');
    expect(workflow).not.toContain('bun run android:build:dev');
    expect(workflow).not.toContain('actions/upload-artifact@v4');
    expect(workflow).not.toContain('android/app/build/outputs/apk/debug/*.apk');
    // CI may call the package-level `verify` umbrella or the individual
    // gates. The package contract above proves what `verify` expands to.
    const workflowUsesVerify = /(^|\s)verify(\s|$)/m.test(workflow);
    expect(workflowUsesVerify || /(^|\s)format-check(\s|$)/m.test(workflow)).toBe(true);
    const devShellName = (name: string) =>
      workflow.includes(name) || workflow.includes(`bun run ${name}`);
    expect(workflowUsesVerify || devShellName('typecheck')).toBe(true);
    expect(workflowUsesVerify || devShellName('lint')).toBe(true);
    expect(workflowUsesVerify || workflow.includes('bun run test')).toBe(true);
    expect(workflow).toContain('runs-on: macos-26');
    expect(workflow).toContain('bun run ios:build:sim');
  });

  test('Android release workflow builds signed APK assets for GitHub releases', () => {
    const workflowPath = join(process.cwd(), '.github/workflows/android-release.yml');
    expect(existsSync(workflowPath)).toBe(true);

    const workflow = readFileSync(workflowPath, 'utf8');
    expect(workflow).toContain('types: [published]');
    expect(workflow).toContain('workflow_dispatch');
    expect(workflow).toContain('contents: write');
    expect(workflow).toContain('ARK_ANDROID_KEYSTORE_BASE64');
    expect(workflow).toContain('ARK_ANDROID_KEYSTORE_PASSWORD');
    expect(workflow).toContain('ARK_ANDROID_KEY_ALIAS');
    expect(workflow).toContain('ARK_ANDROID_KEY_PASSWORD');
    expect(workflow).toContain('bun run android:release:apks');
    expect(workflow).toContain('gh release upload');
    expect(workflow).toContain('SHA256SUMS.txt');

    const app = parseJsonFile<{
      expo: { plugins: Array<string | [string, ExpoPluginConfig]> };
    }>('app.json');
    expect(app.expo.plugins).toContain('./plugins/with-ark-android-release');

    const releasePlugin = readFileSync(
      join(process.cwd(), 'plugins/with-ark-android-release.js'),
      'utf8'
    );
    expect(releasePlugin).toContain('universalApk true');
    expect(releasePlugin).toContain('"arm64-v8a"');
    expect(releasePlugin).toContain('ARK_ANDROID_KEYSTORE_PATH');
    expect(releasePlugin).toContain('flavorDimensions += "distribution"');
    expect(releasePlugin).toContain('fdroid {');
    expect(releasePlugin).toContain("enable project.findProperty('arkAbiSplits')");

    const releaseScript = readFileSync(
      join(process.cwd(), 'scripts/android-release-apks.sh'),
      'utf8'
    );
    expect(releaseScript).toContain('prewarm_worklets_bundle_mode');
    expect(releaseScript).toContain('expo export:embed');
    expect(releaseScript).toContain('react-native-worklets/\\.worklets/');
    expect(releaseScript).toContain('bun run android:build:prod');
    expect(releaseScript).toContain('outputs/apk/standard/release');
    expect(releaseScript).toContain('APK_MANIFEST.txt');
    expect(releaseScript).toContain('SHA256SUMS.txt');
  });

  test('store permission declarations match runtime capabilities', () => {
    const app = parseJsonFile<{
      expo: {
        ios: { infoPlist: Record<string, string> };
        android: { blockedPermissions: string[]; permissions: string[] };
        plugins: Array<string | [string, ExpoPluginConfig]>;
      };
    }>('app.json');
    const infoPlist = app.expo.ios.infoPlist;

    for (const key of [
      'NSFaceIDUsageDescription',
      'NSMotionUsageDescription',
      'NSLocationWhenInUseUsageDescription',
      'NSLocationAlwaysAndWhenInUseUsageDescription',
      'NSMicrophoneUsageDescription',
      'NSCameraUsageDescription',
      'NSPhotoLibraryUsageDescription',
    ]) {
      expect(infoPlist[key]?.length ?? 0).toBeGreaterThan(20);
    }

    expect(app.expo.android.permissions).toContain('ACCESS_FINE_LOCATION');
    expect(app.expo.android.permissions).toContain('ACCESS_COARSE_LOCATION');
    expect(app.expo.android.permissions).toContain('ACCESS_BACKGROUND_LOCATION');
    expect(app.expo.android.permissions).toContain('FOREGROUND_SERVICE');
    expect(app.expo.android.permissions).toContain('FOREGROUND_SERVICE_LOCATION');
    expect(app.expo.android.permissions).not.toContain('ACTIVITY_RECOGNITION');
    expect(app.expo.android.blockedPermissions).toContain(
      'android.permission.ACTIVITY_RECOGNITION'
    );
    expect(app.expo.android.blockedPermissions).toContain(
      'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE'
    );
    expect(app.expo.android.permissions).toContain('RECORD_AUDIO');

    const audioPlugin = findPlugin(app.expo.plugins, 'expo-audio');
    expect(audioPlugin?.enableBackgroundPlayback).toBe(false);
    expect(audioPlugin?.enableBackgroundRecording).toBe(false);

    const locationPlugin = findPlugin(app.expo.plugins, 'expo-location');
    expect(locationPlugin?.locationWhenInUsePermission).toContain('record tracks');
    expect(locationPlugin?.locationAlwaysAndWhenInUsePermission).toContain('screen is locked');
    expect(locationPlugin?.isIosBackgroundLocationEnabled).toBe(true);
    expect(locationPlugin?.isAndroidBackgroundLocationEnabled).toBe(true);
    expect(locationPlugin?.isAndroidForegroundServiceEnabled).toBe(true);

    const imagePickerPlugin = findPlugin(app.expo.plugins, 'expo-image-picker');
    expect(imagePickerPlugin?.cameraPermission).toContain('tracks');
    expect(imagePickerPlugin?.cameraPermission).toContain('Ask Arky chats');
    expect(imagePickerPlugin?.photosPermission).toContain('tracks');
    expect(imagePickerPlugin?.photosPermission).toContain('Ask Arky chats');
  });

  test('release readiness notes cover privacy, offline launch, stores, and low-end Android', () => {
    const readinessPath = join(process.cwd(), 'docs/release-readiness.md');
    expect(existsSync(readinessPath)).toBe(true);

    const readiness = readFileSync(readinessPath, 'utf8');
    for (const phrase of [
      'Privacy and data safety',
      'Ark has no backend account system',
      'Boot must not require successful network access',
      'Play Console data safety',
      'App Store privacy labels',
      'low-end Android',
      'SQLCipher',
      'docs/android-device-smoke.md',
    ]) {
      expect(readiness).toContain(phrase);
    }
  });

  test('Android device smoke checklist covers native runtime launch risks', () => {
    const smokePath = join(process.cwd(), 'docs/android-device-smoke.md');
    expect(existsSync(smokePath)).toBe(true);

    const smoke = readFileSync(smokePath, 'utf8');
    for (const phrase of [
      'Plaintext database',
      'Encrypt DB',
      'Routing engine: active',
      'Routing data: ready',
      'Download visible area',
      'Document Actions',
      'ark-hash-v2',
      'Android Material You',
      'optional SQLCipher',
    ]) {
      expect(smoke).toContain(phrase);
    }
  });
});

function findPlugin(
  plugins: Array<string | [string, ExpoPluginConfig]>,
  name: string
): ExpoPluginConfig | null {
  const plugin = plugins.find((entry) => (Array.isArray(entry) ? entry[0] : entry) === name);
  if (!Array.isArray(plugin)) return {};
  return plugin[1] ?? {};
}
