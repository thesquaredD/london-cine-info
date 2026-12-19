/* global require, module */
/* eslint-disable @typescript-eslint/no-require-imports -- Expo loads config plugins with CommonJS. */
const { withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

/**
 * expo-location's library manifest declares two location services (background location tasks
 * and the foreground-service variant). Readograph only reads location in the foreground, never
 * requests FOREGROUND_SERVICE or background location, and starts neither service, so they are
 * removed from the merged manifest. That keeps Play Console from asking about foreground-service
 * types the app does not use. Remove this plugin if the app ever needs background location.
 */
const SERVICES = [
  "expo.modules.location.services.LocationTaskService",
  "expo.modules.location.next.locationForegroundService.LocationForegroundService",
];

module.exports = function withoutLocationServices(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.$ = { ...manifest.$, "xmlns:tools": "http://schemas.android.com/tools" };
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    const services = (application.service ?? []).filter(
      (service) => !SERVICES.includes(service.$["android:name"]),
    );
    for (const name of SERVICES)
      services.push({ $: { "android:name": name, "tools:node": "remove" } });
    application.service = services;
    return config;
  });
};
