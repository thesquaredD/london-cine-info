import { ScrollView, StyleSheet } from "react-native";
import { Notice } from "@/ui/notice";
import { colors } from "@/ui/tokens";

/** Account and Friends remain explicit placeholders until their API flows are implemented. */
export function PlaceholderScreen({ title, body }: { title: string; body: string }) {
  return (
    <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic">
      <Notice title={title} body={body} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } });
