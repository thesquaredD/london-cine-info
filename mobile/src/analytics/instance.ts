import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { POSTHOG_HOST } from "@readograph/core/analytics";
import { createAnalyticsClient } from "./client";
import { createConsentStore } from "./consent";

/**
 * The app's single consent store and analytics client. They are module singletons because the
 * session's account API (created before any React provider runs) is given the consent store for
 * its header (`account-header.ts`).
 *
 * Release builds send to `POSTHOG_HOST` (the `works.london-cine.info` proxy). Development
 * bundles send nothing unless `EXPO_PUBLIC_ANALYTICS_URL` points at a local test endpoint,
 * whose events are marked `environment: "test"`.
 */
export const consent = createConsentStore({
  get: (key) => AsyncStorage.getItem(key),
  set: (key, value) => AsyncStorage.setItem(key, value),
  remove: (key) => AsyncStorage.removeItem(key),
});

const testEndpoint = __DEV__ ? process.env.EXPO_PUBLIC_ANALYTICS_URL || null : null;

export const analytics = createAnalyticsClient({
  consent,
  endpoint: __DEV__ ? testEndpoint : POSTHOG_HOST,
  transport: (url, init) => fetch(url, { ...init, credentials: "omit" }),
  randomId: randomUUID,
  environment: __DEV__ ? "test" : "production",
  appVersion: Constants.expoConfig?.version ?? "unknown",
});
