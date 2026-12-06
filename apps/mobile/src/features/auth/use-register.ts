import type { AuthResponse, RegisterInput } from "@template/contracts";
import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";

import { register } from "../../api/endpoints/auth.api";
import { authStore } from "../../store/auth.store";
import { setSession } from "../../store/session.store";

export function useRegister(): UseMutationResult<AuthResponse, Error, RegisterInput> {
  const queryClient = useQueryClient();

  return useMutation<AuthResponse, Error, RegisterInput>({
    mutationFn: register,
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
