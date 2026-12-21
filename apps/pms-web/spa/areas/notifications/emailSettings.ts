// The Email panel's read and write (API-409, API-410). The key starts with 'pilot', so a write to any pilot page also reads it again.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { useWrite } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';

const SETTINGS_KEY = ['pilot', 'notify', 'settings'] as const;

export const emailSettingsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: SETTINGS_KEY,
    queryFn: async ({ signal }) => (await api.request(PILOT_NOTIFY_ENDPOINTS['API-409'], { signal })).data,
  });

export function useEmailSettings() {
  const { api } = useWorkspace();
  return useQuery(emailSettingsQuery(api));
}

/** Pauses or resumes the pilot's email; the settings are read again before the control stops being busy. */
export const usePauseEmail = (onDone?: () => void) =>
  useWrite((api, emailPaused: boolean, idempotencyKey) => api.request(PILOT_NOTIFY_ENDPOINTS['API-410'], { body: { emailPaused }, idempotencyKey }).then((answer) => answer.data), {
    invalidates: [SETTINGS_KEY],
    ...(onDone === undefined ? {} : { onDone }),
  });
