import type { AuthResponse, RegisterInput } from "@template/contracts";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";

import { register } from "../../api/endpoints/auth.api";
import { authStore } from "../../store/auth.store";
import { setSession } from "../../store/session.store";
import { warnIfWebRefreshTokenMissing } from "./auth-diagnostics";

export function useRegister(): UseMutationResult<AuthResponse, Error, RegisterInput> {
  const queryClient = useQueryClient();

  return useMutation<AuthResponse, Error, RegisterInput>({
    mutationFn: register,
    onSuccess: async (response): Promise<void> => {
      warnIfWebRefreshTokenMissing(Boolean(response.refreshToken));
      await authStore.setTokens({
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
      });
      await setSession(response.user);
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}
