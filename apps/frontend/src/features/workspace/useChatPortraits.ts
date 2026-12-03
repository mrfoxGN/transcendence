import { useEffect, useState } from 'react';
import { workspaceRequest } from './workspace-api';
import type { Member } from './workspace-tasks';

/** Direct conversations are account-wide; their participants may belong to another workspace. */
export function useChatPortraits(
  token: string,
  workspaceId: string,
  roster: Member[],
  participantIds: string[],
) {
  const [snapshot, setSnapshot] = useState<{ token: string; members: Member[] }>();
  const missing = participantIds
    .filter((id) => !roster.some((member) => member.userId === id))
    .sort()
    .join(',');

  useEffect(() => {
    if (!missing) return;

    const controller = new AbortController();
    const options = { signal: controller.signal };

    async function load() {
      try {
        const response = await workspaceRequest('workspaces', token, options);
        const workspaces: { id: string }[] = await response.json();
        const results = await Promise.allSettled(
          workspaces
            .filter((workspace) => workspace.id !== workspaceId)
            .map(async (workspace) => {
              const response = await workspaceRequest(
                'workspaces/' + encodeURIComponent(workspace.id) + '/members',
                token,
                options,
              );

              return (await response.json()) as Member[];
            }),
        );

        if (!controller.signal.aborted)
          setSnapshot({
            token,
            members: results.flatMap((result) =>
              result.status === 'fulfilled' ? result.value : [],
            ),
          });
      } catch {
        // Keep the initials fallback when a workspace is unavailable or access changes.
      }
    }

    void load();

    return () => controller.abort();
  }, [token, workspaceId, missing]);

  return (id: string | null | undefined) => {
    const current = roster.find((member) => member.userId === id);

    if (current) return current.avatarUrl;

    return snapshot?.token === token
      ? snapshot.members.find((member) => member.userId === id)?.avatarUrl
      : undefined;
  };
}
