import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { router, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountButton, AccountFeedback, AccountInput } from "@/account/controls";
import { useSession } from "@/session/provider";
import { Text } from "@/ui/text";
import { colors, space } from "@/ui/tokens";

export default function SignInScreen() {
  const { store, busy, hasSession } = useSession();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const mounted = useRef(true);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const request = async () => {
    if (await store.requestCode(email)) {
      setSentTo(email.trim().toLowerCase());
      setCode("");
    }
  };
  const verify = async () => {
    await store.verifyCode(sentTo, code);
    // A saved session can be retried from Profile if the first account read is offline.
    if (mounted.current && store.getState().hasSession) router.back();
  };
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={100}
    >
      <Stack.Screen
        options={{
          title: "Sign in",
          headerBackVisible: false,
          headerRight: () => <AccountButton label="Close" onPress={() => router.back()} />,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxxl }]}
      >
        <Text size={5} weight="medium">
          {sentTo ? "Check your email" : "Sign in to Readograph"}
        </Text>
        <Text>
          {sentTo
            ? `Enter the six-digit code sent to ${sentTo}. It expires in 15 minutes.`
            : "We’ll email you a one-time code. No password needed."}
        </Text>
        <AccountFeedback />
        {hasSession ? (
          <AccountButton primary label="Return to profile" onPress={() => router.back()} />
        ) : (
          <>
            {sentTo ? (
              <>
                <AccountInput
                  key="code"
                  label="Sign-in code"
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/\s/g, ""))}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  editable={!busy}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (/^\d{6}$/.test(code) && !busy) void verify();
                  }}
                />
                <View style={styles.footer}>
                  <AccountButton
                    primary
                    label={busy === "verify" ? "Signing in…" : "Sign in"}
                    disabled={!!busy || !/^\d{6}$/.test(code)}
                    onPress={() => void verify()}
                  />
                  <AccountButton
                    label={busy === "request" ? "Sending…" : "Send a new code"}
                    disabled={!!busy}
                    onPress={() => void request()}
                  />
                  <AccountButton
                    label="Use a different email"
                    disabled={!!busy}
                    onPress={() => {
                      setSentTo("");
                      setCode("");
                      store.dismissNotice();
                    }}
                  />
                </View>
              </>
            ) : (
              <>
                <AccountInput
                  key="email"
                  label="Email address"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={254}
                  autoFocus
                  editable={!busy}
                  returnKeyType="send"
                  onSubmitEditing={() => {
                    if (email.trim() && !busy) void request();
                  }}
                />
                <View style={styles.footer}>
                  <Text size={2} tone="muted">
                    Signing in also creates an account if you don’t have one.
                  </Text>
                  <AccountButton
                    primary
                    label={busy === "request" ? "Sending…" : "Send sign-in code"}
                    disabled={!!busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
                    onPress={() => void request()}
                  />
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.xl, gap: space.xl },
  footer: {
    gap: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: space.l,
  },
});
