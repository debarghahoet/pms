import { useWorkspace } from '../../../shared/workspace.ts';

/** Whether the signed-in person manages anyone or is an admin: the Requested tab is theirs. */
export function useFeedbackRoles(): { manager: boolean; admin: boolean } {
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  return { admin, manager: admin || session.capabilities.includes('workspace.manager') };
}
