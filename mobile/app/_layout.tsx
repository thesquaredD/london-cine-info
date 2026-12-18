import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AndroidFiltersProvider } from "@/filters/android-filters";
import { useFonts } from "expo-font";
import { enableLegacyHeaderAppearance, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CatalogueProvider } from "@/catalogue/provider";
import { ViewStoresProvider } from "@/films/view-context";
import { colors, fonts } from "@/ui/tokens";
import { SessionProvider } from "@/session/provider";
import { WatchlistProvider } from "@/watchlist/provider";
import { FriendsProvider } from "@/friends/provider";
import { CinemasProvider } from "@/cinemas/provider";
import { CalendarProvider } from "@/calendar/provider";
import { MyCinemasSync } from "@/cinemas/sync";
import { SeeMyWatchlistCommand } from "@/watchlist/command-host";
import { headerOptions } from "@/ui/header";
import { DisplayProvider } from "@/display/provider";
import { EmailSettingsProvider } from "@/settings/email-provider";
import { AnalyticsSession } from "@/analytics/provider";

// Expo Router 58 makes native stack headers transparent on iOS 26 and later, with the content
// drawn underneath and the system's fonts. The approved design has an opaque header in the
// masthead red, so the app keeps the earlier appearance (docs/mobile.md, "Navigation").
enableLegacyHeaderAppearance();

// League Spartan is embedded by the expo-font config plugin in builds, but Expo Go ignores config
// plugins, so it is also loaded at start. In a build the fonts are already there and this
// resolves at once.
/* eslint-disable @typescript-eslint/no-require-imports -- Metro resolves font requires to asset IDs. */
const leagueSpartan = {
  [fonts.regular]: require("../assets/fonts/LeagueSpartan-Regular.ttf") as number,
  [fonts.medium]: require("../assets/fonts/LeagueSpartan-Medium.ttf") as number,
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** Providers and the root native stack. The tabs are one screen of this stack. */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(leagueSpartan);
  // Draw nothing (the splash screen stays up) until the fonts load; a failed load falls back to
  // the system font rather than blocking the app.
  if (!fontsLoaded && !fontError) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <AnalyticsSession />
          <WatchlistProvider>
            <CinemasProvider>
              <CalendarProvider>
                <EmailSettingsProvider>
                  <FriendsProvider>
                    <CatalogueProvider>
                      <ViewStoresProvider>
                        <DisplayProvider>
                          <MyCinemasSync />
                          <SeeMyWatchlistCommand />
                          <AndroidFiltersProvider>
                            <StatusBar style="light" />
                            <Stack
                              screenOptions={{
                                headerShown: false,
                                contentStyle: { backgroundColor: colors.bg },
                              }}
                            >
                              <Stack.Screen name="(tabs)" />
                              <Stack.Screen
                                name="sign-in"
                                options={{
                                  ...headerOptions,
                                  headerShown: true,
                                  presentation: "modal",
                                  animation: "slide_from_bottom",
                                  title: "Sign in",
                                }}
                              />
                            </Stack>
                          </AndroidFiltersProvider>
                        </DisplayProvider>
                      </ViewStoresProvider>
                    </CatalogueProvider>
                  </FriendsProvider>
                </EmailSettingsProvider>
              </CalendarProvider>
            </CinemasProvider>
          </WatchlistProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
