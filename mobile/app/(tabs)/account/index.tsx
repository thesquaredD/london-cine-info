import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { PlaceholderScreen } from "@/navigation/placeholder";
import { SectionTabs } from "@/ui/section-tabs";
import { colors } from "@/ui/tokens";

const SECTIONS = [
  { value: "profile", label: "Profile" },
  { value: "calendar", label: "Calendar" },
  { value: "settings", label: "Settings" },
] as const;

export default function AccountScreen() {
  const [section, setSection] = useState<(typeof SECTIONS)[number]["value"]>("profile");
  return (
    <View style={styles.screen}>
      <SectionTabs
        label="Account sections"
        options={SECTIONS}
        value={section}
        onChange={setSection}
      />
      <PlaceholderScreen
        title={
          section === "profile"
            ? "Your profile"
            : section === "calendar"
              ? "Your saved screenings"
              : "App settings"
        }
        body={
          section === "profile"
            ? "Sign in with a code from your email, choose your cinemas and connect Letterboxd. Coming in a later update."
            : section === "calendar"
              ? "Screenings you save will appear here when accounts arrive in the app."
              : "Display and account preferences will be available in a later update."
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } });
