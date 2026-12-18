import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { POSTHOG_HOST } from "@readograph/core/analytics";
import { createAnalyticsClient } from "./client";
import { CONSENT_STORAGE, createConsentStore } from "./consent";

/**
 * The app's single consent store and analytics client. They are module singletons because the
 * session's account API (created before any React provider runs) reads the consent header on
 * every request.
 *
 * Release builds send to `POSTHOG_HOST` (the `works.london-cine.info` proxy). Development
 * bundles send nothing unless `EXPO_PUBLIC_ANALYTICS_URL` points at a local test endpoint,
 * whose events are marked `environment: "test"`.
 */
export const consent = createConsentStore({
  read: () => AsyncStorage.getItem(CONSENT_STORAGE),
  write: (value) => AsyncStorage.setItem(CONSENT_STORAGE, value),
  remove: () => AsyncStorage.removeItem(CONSENT_STORAGE),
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
