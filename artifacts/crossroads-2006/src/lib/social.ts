import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

/** Blocking, following and best friends (see api-server/src/routes/social.ts). */
export interface SocialPresenceEntry { username: string; displayName: string; online: boolean; game: 'Crossroads' | 'Rocket Arena' | 'Sword Fight on the Heights IV' | 'Dodge The Teapots of Doom!' | null }
export interface SocialOverview {
  friends: string[];
  bestFriends: SocialPresenceEntry[];
  following: SocialPresenceEntry[];
  blocked: Array<{ username: string; displayName: string }>;
  incomingBestFriendRequests: Array<{ id: number; username: string; displayName: string }>;
  outgoingBestFriendRequests: string[];
}

const EMPTY: SocialOverview = { friends: [], bestFriends: [], following: [], blocked: [], incomingBestFriendRequests: [], outgoingBestFriendRequests: [] };
export const SOCIAL_QUERY_KEY = ['larpblox', 'social-overview'] as const;

async function socialRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
  if (!response.ok) {
    const message = (data as { error?: string } | null)?.error;
    throw new Error(message ?? 'That did not work. Please try again.');
  }
  return data as T;
}

export type SocialAction = 'follow' | 'unfollow' | 'block' | 'unblock' | 'best-friend' | 'remove-best-friend';

export function useSocial(enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SOCIAL_QUERY_KEY,
    queryFn: () => socialRequest<SocialOverview>('/social/overview'),
    enabled,
    staleTime: 20_000,
    refetchInterval: enabled ? 60_000 : false,
    retry: false,
  });
  const overview = enabled ? (query.data ?? EMPTY) : EMPTY;
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEY }), [queryClient]);

  /** Runs a social action and returns a short, player-facing confirmation. Throws with a readable message on failure. */
  const perform = useCallback(async (action: SocialAction, username: string): Promise<string> => {
    const handle = encodeURIComponent(username);
    let message = '';
    switch (action) {
      case 'follow': await socialRequest('/social/follow', 'POST', { username }); message = `You are now following @${username}.`; break;
      case 'unfollow': await socialRequest(`/social/follow/${handle}`, 'DELETE'); message = `You stopped following @${username}.`; break;
      case 'block': await socialRequest('/social/block', 'POST', { username }); message = `@${username} is blocked.`; break;
      case 'unblock': await socialRequest(`/social/block/${handle}`, 'DELETE'); message = `@${username} is unblocked.`; break;
      case 'best-friend': {
        const result = await socialRequest<{ status: string }>('/social/best-friend', 'POST', { username });
        message = result.status === 'accepted' ? `You and @${username} are best friends.` : `Best friend request sent to @${username}. They will see it next time they sign in.`;
        break;
      }
      case 'remove-best-friend': await socialRequest(`/social/best-friend/${handle}`, 'DELETE'); message = `@${username} is no longer a best friend.`; break;
    }
    await refresh();
    return message;
  }, [refresh]);

  const respondToBestFriend = useCallback(async (id: number, accept: boolean) => {
    await socialRequest(`/social/best-friend/${id}/respond`, 'POST', { accept });
    await refresh();
  }, [refresh]);

  const lookups = useMemo(() => {
    const lower = (value: string) => value.toLowerCase();
    return {
      friends: new Set(overview.friends.map(lower)),
      bestFriends: new Set(overview.bestFriends.map((entry) => lower(entry.username))),
      following: new Set(overview.following.map((entry) => lower(entry.username))),
      blocked: new Set(overview.blocked.map((entry) => lower(entry.username))),
      pendingBestFriend: new Set(overview.outgoingBestFriendRequests.map(lower)),
    };
  }, [overview]);

  return { overview, lookups, perform, respondToBestFriend, refresh, loading: query.isLoading };
}
