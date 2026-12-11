import { zodResolver } from "@hookform/resolvers/zod";
import { LoginInputSchema, type LoginInput } from "@template/contracts";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { FontSizes, Spacing } from "@/constants/theme";
import { authErrorMessage } from "@/features/auth/auth-errors";
import { useLogin } from "@/features/auth/use-login";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

export default function LoginScreen() {
  const router = useRouter();
  const { mutate: login, isPending, error } = useLogin();
  const theme = useTheme();

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginInputSchema),
    defaultValues: { email: "", password: "" },
  });

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.title, { color: theme.text }]}>{labels.auth.loginTitle}</Text>

          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, value } }) => (
              <LabeledInput
                label={labels.auth.email}
                value={value}
                onChangeText={onChange}
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
                error={errors.email ? labels.auth.emailInvalid : undefined}
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, value } }) => (
              <LabeledInput
                label={labels.auth.password}
                value={value}
                onChangeText={onChange}
                secureTextEntry
                autoComplete="current-password"
                textContentType="password"
                error={errors.password ? labels.auth.passwordRequired : undefined}
              />
            )}
          />

          {error ? (
            <Text style={[styles.error, { color: theme.danger }]}>{authErrorMessage(error)}</Text>
          ) : null}

          <Button
            label={labels.auth.loginAction}
            onPress={handleSubmit((data) => login(data))}
            loading={isPending}
          />

          <View style={styles.linkRow}>
            <Button
              label={labels.auth.goToRegister}
              variant="text"
              onPress={() => router.push("/(auth)/register")}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: Spacing.four,
    gap: Spacing.three,
  },
  title: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
    textAlign: "center",
    marginBottom: Spacing.three,
  },
  error: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  linkRow: {
    alignItems: "center",
  },
});
