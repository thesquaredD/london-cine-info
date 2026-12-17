import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useCatalogue } from "@/catalogue/provider";
import { CatalogueStatus } from "@/catalogue/status";
import { useNow } from "@/films/use-now";
import { Poster } from "@/ui/poster";
import { SectionTabs } from "@/ui/section-tabs";
import { Text } from "@/ui/text";
import { colors, space, thumbnail } from "@/ui/tokens";
import { categorySummary, DISCOVERY_CATEGORIES, DISCOVERY_SECTIONS } from "./categories";

export default function DiscoverScreen() {
  const { section: requested } = useLocalSearchParams<{ section?: string }>();
  const section = requested === "events" || requested === "radar" ? requested : "browse";
  const { catalogue } = useCatalogue();
  const now = useNow();
  const cards = useMemo(
    () =>
      catalogue
        ? DISCOVERY_CATEGORIES.filter((category) => category.section === section).map(
            (category) => ({ category, ...categorySummary(catalogue, category, now) }),
          )
        : [],
    [catalogue, section, now],
  );
  return (
    <View style={styles.screen}>
      <SectionTabs
        label="Discover sections"
        options={DISCOVERY_SECTIONS}
        value={section}
        onChange={(next) => router.setParams({ section: next })}
      />
      {!catalogue ? (
        <CatalogueStatus />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text size={5} weight="medium" accessibilityRole="header">
            {section === "browse"
              ? "Browse films"
              : section === "events"
                ? "Cinema events"
                : "On your radar"}
          </Text>
          <Text tone="muted" style={styles.intro}>
            Choose a category, then narrow it with search and filters.
          </Text>
          {cards.map(({ category, count, cover }) => (
            <Pressable
              key={category.id}
              accessibilityRole="button"
              accessibilityLabel={`${category.title}, ${count} ${category.kind === "events" ? "events" : "films"}`}
              onPress={() =>
                router.push({
                  pathname: "/discover/[collection]",
                  params: { collection: category.id },
                })
              }
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <Poster
                film={cover ?? { id: category.id, po: null }}
                width={thumbnail.width}
                height={thumbnail.height}
              />
              <View style={styles.copy}>
                <Text size={4}>{category.title}</Text>
                <Text size={2} tone="muted">
                  {category.description}
                </Text>
                <Text size={2} tone="brass">
                  {count.toLocaleString("en-GB")}{" "}
                  {category.kind === "events"
                    ? count === 1
                      ? "event"
                      : "events"
                    : count === 1
                      ? "film"
                      : "films"}
                </Text>
              </View>
              <Text
                size={5}
                tone="brass"
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                ›
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.l, paddingBottom: space.xxxl },
  intro: { marginTop: space.l, marginBottom: space.m },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    paddingVertical: space.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  copy: { flex: 1, minWidth: 0, gap: space.xs },
  pressed: { backgroundColor: colors.shade },
});
