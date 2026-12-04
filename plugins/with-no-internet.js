/**
 * plugins/with-no-internet.js
 *
 * Expo config plugin that enforces Sediment's privacy promise on Android:
 * release builds are generated WITHOUT the INTERNET permission, even if a
 * library tries to add it (tools:node="remove" wins during manifest merge).
 *
 * Development builds still need the network to talk to the Metro bundler,
 * so the permission is only removed when SEDIMENT_RELEASE=1 is set, e.g.:
 *   SEDIMENT_RELEASE=1 npx expo prebuild --clean
 *   (or set it in the EAS build profile's "env")
 *
 * iOS has no INTERNET permission to remove; there the promise is enforced by
 * src/__tests__/no-network.test.ts (no network APIs in app code).
 */

const { withAndroidManifest } = require('expo/config-plugins');

/** Android permissions that must never ship in a release build. */
const BLOCKED_PERMISSIONS = ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE'];

/**
 * @param {import('expo/config').ExpoConfig} config
 * @returns {import('expo/config').ExpoConfig}
 */
function withNoInternet(config) {
  const isReleaseBuild = process.env.SEDIMENT_RELEASE === '1';
  if (!isReleaseBuild) {
    return config;
  }

  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    // The "tools" namespace is needed for tools:node="remove".
    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

    const existingPermissions = manifest['uses-permission'] || [];
    // Drop any plain declarations of the blocked permissions...
    const keptPermissions = existingPermissions.filter(
      (permission) => !BLOCKED_PERMISSIONS.includes(permission.$['android:name'])
    );
    // ...and add explicit "remove" markers so library manifests can't merge them back in.
    for (const permissionName of BLOCKED_PERMISSIONS) {
      keptPermissions.push({ $: { 'android:name': permissionName, 'tools:node': 'remove' } });
    }
    manifest['uses-permission'] = keptPermissions;
    return modConfig;
  });
}

module.exports = withNoInternet;
