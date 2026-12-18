import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { PlaceholderScreen } from "@/navigation/placeholder";
import { SectionTabs } from "@/ui/section-tabs";
import { colors } from "@/ui/tokens";
import { ProfileScreen } from "@/account/profile";

const SECTIONS = [
  { value: "profile", label: "Profile" },
  { value: "calendar", label: "Calendar" },
  { value: "settings", label: "Settings" },
] as const;

export default function AccountScreen() {
  const [section, setSection] = useState<(typeof SECTIONS)[number]["value"]>("profile");
  // A watchlist setup handoff opens Profile, whose Letterboxd section is at the top; `at` makes
  // a repeated handoff count even when the section param is unchanged.
  const { section: wanted, at } = useLocalSearchParams<{ section?: string; at?: string }>();
  useEffect(() => {
    if (wanted === "profile") setSection("profile");
  }, [wanted, at]);
  return (
    <View style={styles.screen}>
      <SectionTabs
        label="Account sections"
        options={SECTIONS}
        value={section}
        onChange={setSection}
      />
      {section === "profile" ? (
        <ProfileScreen />
      ) : (
        <PlaceholderScreen
          title={section === "calendar" ? "Your saved screenings" : "App settings"}
          body={
            section === "calendar"
              ? "Your saved screenings will be available in a later update."
              : "Display and account preferences will be available in a later update."
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } });
