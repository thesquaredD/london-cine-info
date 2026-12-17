import { Platform, Pressable } from "react-native";
import { router, Stack } from "expo-router";
import type { ViewState } from "@readograph/core/catalogue";
import { ViewScope, type ViewScopeName } from "@/films/view-context";
import { headerOptions } from "@/ui/header";
import { colors } from "@/ui/tokens";
import { Wordmark } from "@/ui/wordmark";
import { Text } from "@/ui/text";
import { touchTarget } from "@/ui/tokens";
import { ListRouteContext } from "./list-route";

/**
 * The Films or Discover-category stack: list, pushed film detail and Filters sheet. Films
 * uses the wordmark; categories use named titles and return to their parent overview.
 *
 * iOS uses a native formSheet route. Android's toolbar presents a BottomSheetModal above the
 * tabs (AndroidFiltersProvider); the filters route only forwards deep links to that modal.
 */
export function ListStack({
  scope,
  title,
  route = `/${scope}`,
  storeKey,
  initial,
  fixed,
}: {
  scope: ViewScopeName;
  title?: string;
  route?: string;
  storeKey?: string;
  initial?: ViewState;
  fixed?: Partial<ViewState>;
}) {
  return (
    <ViewScope name={scope} storeKey={storeKey} initial={initial} fixed={fixed}>
      <ListRouteContext.Provider value={route}>
        <Stack screenOptions={headerOptions}>
          <Stack.Screen
            name="index"
            options={
              title
                ? {
                    title,
                    headerLeft: () => (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Back to Discover"
                        onPress={() =>
                          router.canGoBack() ? router.back() : router.replace("/discover")
                        }
                        style={{
                          minWidth: touchTarget,
                          minHeight: touchTarget,
                          justifyContent: "center",
                        }}
                      >
                        <Text tone="onRed" size={6}>
                          ‹
                        </Text>
                      </Pressable>
                    ),
                  }
                : { headerTitle: () => <Wordmark /> }
            }
          />
          {/* The list's title is the wordmark image, so the back button needs its own label. */}
          <Stack.Screen
            name="[id]"
            options={{
              title: "",
              headerBackTitle: title ?? "Films",
            }}
          />
          <Stack.Screen
            name="filters"
            options={
              Platform.OS === "ios"
                ? {
                    presentation: "formSheet",
                    headerShown: false,
                    sheetAllowedDetents: [1],
                    sheetGrabberVisible: true,
                    sheetCornerRadius: 12,
                    contentStyle: { backgroundColor: colors.panel },
                  }
                : { headerShown: false, animation: "none" }
            }
          />
        </Stack>
      </ListRouteContext.Provider>
    </ViewScope>
  );
}
