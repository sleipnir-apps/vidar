import type { AuthResponse, LoginInput } from "@template/contracts";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";

import { login } from "../../api/endpoints/auth.api";
import { authStore } from "../../store/auth.store";
import { setSession } from "../../store/session.store";

export function useLogin(): UseMutationResult<AuthResponse, Error, LoginInput> {
  const queryClient = useQueryClient();

  return useMutation<AuthResponse, Error, LoginInput>({
    mutationFn: login,
    onSuccess: async (response): Promise<void> => {
      await authStore.setTokens({
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
      });
      await setSession(response.user);
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}
