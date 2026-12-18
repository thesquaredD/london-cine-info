import { ScrollView, StyleSheet, View } from "react-native";
import { SITE_ORIGIN } from "@readograph/core/site";
import { openLink } from "@/ui/open-link";
import { colors, space } from "@/ui/tokens";
import { GroupHeading, LinkRow } from "./controls";
import { DisplaySection } from "./display-section";
import { EmailSection } from "./email-section";
import { PrivacySection } from "./privacy-section";

/**
 * Account → Settings (board "05 · Settings"). Each group is its own component, so the display,
 * email and privacy slices of plan 05 stay independent.
 */
export function SettingsScreen() {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <DisplaySection />
      <EmailSection />
      <PrivacySection />
      <View style={styles.group}>
        <GroupHeading>About</GroupHeading>
        <LinkRow label="Privacy" onPress={() => void openLink(`${SITE_ORIGIN}/privacy`)} />
        <LinkRow label="What’s new" onPress={() => void openLink(`${SITE_ORIGIN}/changelog`)} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, gap: space.xxl, paddingBottom: space.xxxl * 2 },
  group: { gap: space.xs },
});
