import { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { validAppUsername, normalizeUsername } from "@readograph/core/friends";
import { useSession } from "@/session/provider";
import { Notice } from "@/ui/notice";
import { Text } from "@/ui/text";
import { colors, space } from "@/ui/tokens";
import { AccountButton, AccountFeedback, AccountInput } from "./controls";
import { LetterboxdSection } from "./letterboxd";

export function ProfileScreen() {
  const { user, loading, busy, hasSession, error, store } = useSession();
  const [username, setUsername] = useState(user?.appUsername ?? "");
  useEffect(() => {
    setUsername(user?.appUsername ?? "");
  }, [user?.id, user?.appUsername]);
  const normalized = normalizeUsername(username);
  const changed = normalized !== (user?.appUsername ?? "");
  const invalid = !!username && !validAppUsername(normalized);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <AccountFeedback />
      {loading ? (
        <Notice title="Loading your account…" />
      ) : !user ? (
        <>
          <Notice
            title={hasSession ? "Your account could not be loaded" : "Your profile"}
            body={
              hasSession
                ? "Check your connection and try again."
                : "Sign in with a code from your email to use your Readograph account."
            }
            action={{
              label: hasSession ? "Try again" : "Sign in",
              onPress: () => {
                if (hasSession) void store.reload();
                else {
                  store.dismissNotice();
                  router.push("/sign-in");
                }
              },
            }}
          />
          {hasSession ? (
            <AccountButton
              label="Sign out"
              disabled={!!busy}
              onPress={() => void store.signOut()}
            />
          ) : null}
          {error && !hasSession ? (
            <AccountButton
              label="Try loading account again"
              disabled={!!busy}
              onPress={() => void store.reload()}
            />
          ) : null}
        </>
      ) : (
        <>
          <LetterboxdSection />
          <View style={styles.section}>
            <Text size={5} weight="medium">
              Your profile
            </Text>
            <Text tone="muted">Email</Text>
            <Text selectable>{user.email}</Text>
            <AccountInput
              label="Readograph username"
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={30}
              editable={!busy}
              autoComplete="username"
            />
            <Text size={2} tone="muted">
              Friends can find you by this username. Use 3–30 letters, numbers, underscores or
              hyphens.
            </Text>
            {invalid ? (
              <Text tone="soldOut">
                Start with a letter or number and use at least 3 characters.
              </Text>
            ) : null}
            <View style={styles.footer}>
              <Text size={2} tone="muted">
                {changed ? "Unsaved changes" : "Profile is up to date"}
              </Text>
              <AccountButton
                primary
                label={busy === "profile" ? "Saving…" : "Save profile"}
                disabled={!!busy || !changed || !validAppUsername(normalized)}
                onPress={() => void store.saveProfile(username)}
              />
            </View>
          </View>
          <View style={styles.section}>
            <AccountButton
              label={busy === "reload" ? "Checking…" : "Check account"}
              disabled={!!busy}
              onPress={() => void store.reload()}
            />
            <AccountButton
              label={busy === "logout" ? "Signing out…" : "Sign out"}
              disabled={!!busy}
              onPress={() => void store.signOut()}
            />
          </View>
          <View style={styles.section}>
            <Text size={4} weight="medium">
              Delete account
            </Text>
            <Text tone="muted">
              Permanently delete your profile, watchlist, saved cinemas, saved screenings and
              friendships.
            </Text>
            <AccountButton
              label={busy === "delete" ? "Deleting…" : "Delete account"}
              disabled={!!busy}
              onPress={() =>
                Alert.alert(
                  "Delete your account?",
                  "This permanently deletes your account and its saved data. This cannot be undone.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete account",
                      style: "destructive",
                      onPress: () => void store.deleteAccount(),
                    },
                  ],
                )
              }
            />
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xl, gap: space.xl, paddingBottom: space.xxxl * 2 },
  section: {
    gap: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: space.xl,
  },
  footer: { gap: space.m, marginTop: space.s },
});
