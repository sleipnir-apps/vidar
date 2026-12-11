import { zodResolver } from "@hookform/resolvers/zod";
import { RegisterInputSchema, type RegisterInput } from "@template/contracts";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { FontSizes, Spacing } from "@/constants/theme";
import { authErrorMessage } from "@/features/auth/auth-errors";
import { useRegister } from "@/features/auth/use-register";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

export default function RegisterScreen() {
  const router = useRouter();
  const { mutate: register, isPending, error } = useRegister();
  const theme = useTheme();

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(RegisterInputSchema),
    defaultValues: { email: "", displayName: "", password: "" },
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
          <Text style={[styles.title, { color: theme.text }]}>{labels.auth.registerTitle}</Text>

          <Controller
            control={control}
            name="displayName"
            render={({ field: { onChange, value } }) => (
              <LabeledInput
                label={labels.auth.displayName}
                value={value}
                onChangeText={onChange}
                autoComplete="name"
                textContentType="name"
                error={errors.displayName ? labels.auth.displayNameTooShort : undefined}
              />
            )}
          />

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
                autoComplete="new-password"
                textContentType="newPassword"
                error={errors.password ? labels.auth.passwordTooShort : undefined}
              />
            )}
          />

          {error ? (
            <Text style={[styles.error, { color: theme.danger }]}>{authErrorMessage(error)}</Text>
          ) : null}

          <Button
            label={labels.auth.registerAction}
            onPress={handleSubmit((data) => register(data))}
            loading={isPending}
          />

          <View style={styles.linkRow}>
            <Button
              label={labels.auth.goToLogin}
              variant="text"
              onPress={() => router.push("/(auth)/login")}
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
