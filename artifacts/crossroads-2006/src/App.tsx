import { Suspense, lazy, useEffect, useState } from 'react';
import { useAuth } from '@workspace/replit-auth-web';
import { useQueryClient } from '@tanstack/react-query';
import { getGetPlayerProfileQueryKey, useGetPlayerProfile, useUpdatePlayerProfile } from '@workspace/api-client-react';
import type { PortalPage, GameTab, PortalGameId } from '@/components/PortalPages';
import type { PlayerProfile, SavePlayerProfileRequest } from '@/components/PortalPages';
import { PortalPages } from '@/components/PortalPages';
import LoadingScreen from '@/components/LoadingScreen';
import BestFriendPrompt from '@/components/BestFriendPrompt';
import { useSocial } from '@/lib/social';
// Keep the heavy Three.js game engine out of the portal's initial bundle.
import { GAME_ENTRIES } from '@/games/registry';
import { GAME_DISPLAY_NAMES as GAME_NAMES } from '@/game/toolMeta';
import { loadGuestProfile, saveGuestProfile } from '@/lib/guestProfile';
import { loadGuestCatalogState } from '@/lib/guestCatalog';

export default function App() {
  const isStaticPreview = import.meta.env.BASE_URL !== '/';
  const isGuestOnly = import.meta.env.VITE_GUEST_ONLY === 'true';
  const { user, isLoading, login, logout } = useAuth();
  const [guestProfile, setGuestProfile] = useState(loadGuestProfile);
  const [page, setPage] = useState<PortalPage>('home');
  const [gameTab, setGameTab] = useState<GameTab>('description');
  const [selectedUsername, setSelectedUsername] = useState('');
  const [inGame, setInGame] = useState(false);
  const [privateCode, setPrivateCode] = useState<string | undefined>();
  const [gameId, setGameId] = useState<PortalGameId>('crossroads');
  /** The server the player is in right now, reported by the game so friends can join them. */
  const [currentServerCode, setCurrentServerCode] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const profileQuery = useGetPlayerProfile({ query: { enabled: !!user, queryKey: getGetPlayerProfileQueryKey(), retry: false } });
  const profile = isStaticPreview ? guestProfile : user ? profileQuery.data as PlayerProfile | undefined : undefined;
  const updateProfile = useUpdatePlayerProfile();
  // Best friend requests pop up the next time the recipient signs in (and while they are playing).
  const social = useSocial(!!user);
  const bestFriendPrompt = <BestFriendPrompt requests={social.overview.incomingBestFriendRequests} onRespond={social.respondToBestFriend} />;

  useEffect(() => {
    // Match the title to the real PortalPage union instead of stale route names.
    const pageTitle = inGame
      ? `${GAME_NAMES[gameId]} - Playing`
      : page === 'profile'
        ? (selectedUsername || profile?.displayName || user?.username || 'Player')
        : page === 'forums'
          ? 'Forums'
          : page === 'game-detail'
            ? 'Crossroads - Game Page'
            : page === 'rocket-arena-detail'
              ? 'Rocket Arena - Game Page'
            : page === 'sfoth-detail'
              ? 'Sword Fight on the Heights IV - Game Page'
            : page === 'badge-detail'
              ? 'Badge - Larpblox'
            : page === 'games'
              ? 'Games'
              : page === 'catalog'
                ? 'Catalog'
                : page === 'customization'
                  ? 'Character'
                  : page === 'settings'
                    ? 'Settings'
                    : 'Home';
    document.title = pageTitle === 'Home' ? 'Larpblox' : `Larpblox - ${pageTitle}`;
  }, [page, inGame, selectedUsername, profile?.displayName, user?.username, gameId]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', profile?.theme === 'dark');
    document.documentElement.classList.toggle('halloween', profile?.theme === 'halloween');
    document.documentElement.classList.toggle('christmas', profile?.theme === 'christmas');
    return () => { document.documentElement.classList.remove('dark'); document.documentElement.classList.remove('halloween'); document.documentElement.classList.remove('christmas'); };
  }, [profile?.theme]);

  // A small same-origin heartbeat powers the friends-online strip without adding
  // presence columns or frequent database writes. In-game status is reported by
  // the existing App state, so the same heartbeat works on every page.
  useEffect(() => {
    if (!user?.id) return;
    let disposed = false;
    const sendPresence = () => {
      if (disposed) return;
      void fetch('/api/presence/heartbeat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: inGame ? GAME_NAMES[gameId] : null, serverCode: inGame ? currentServerCode : null }),
      }).catch(() => undefined);
    };
    sendPresence();
    const interval = window.setInterval(sendPresence, 25_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') sendPresence();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user?.id, inGame, gameId, currentServerCode]);

  const saveProfile = async (data: SavePlayerProfileRequest) => {
    if (isStaticPreview) {
      setGuestProfile(saveGuestProfile(data));
      return;
    }
    await updateProfile.mutateAsync({ data });
    await queryClient.invalidateQueries({ queryKey: getGetPlayerProfileQueryKey() });
  };
  const openProfile = (username: string) => {
    setSelectedUsername(username);
    setPage('profile');
  };
  const startGame = (serverCode?: string, nextGameId: PortalGameId = 'crossroads') => {
    try {
      const storageKey = `larpblox:recently-played:v2:${user?.id ?? 'guest'}`;
      const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]') as Array<{ gameId: string; playedAt: number }>;
      const next = [{ gameId: nextGameId, playedAt: Date.now() }, ...saved.filter(entry => entry?.gameId !== nextGameId && typeof entry?.gameId === 'string')].slice(0, 8);
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event('larpblox:recent-played'));
    } catch { /* Recently played is best-effort when browser storage is blocked. */ }
    setPrivateCode(isStaticPreview ? undefined : serverCode);
    setGameId(nextGameId);
    setInGame(true);
  };

  if (inGame) {
    const ActiveGame = GAME_ENTRIES[gameId];
    return <><Suspense fallback={<LoadingScreen title={GAME_NAMES[gameId]} />}>
      <ActiveGame
        key={`${gameId}-${privateCode ? `private-${privateCode}` : 'public-server'}`}
      gameId={gameId}
        username={user?.username ?? null}
        displayName={profile?.displayName ?? user?.firstName ?? user?.username ?? 'Guest'}
        appearance={profile?.appearance}
        deathSoundPath={profile?.deathSoundPath}
        deathEffect={profile?.deathEffect ?? 'bricks'}
        currency={profile?.crossroadsCurrency ?? 0}
        localSinglePlayer={isStaticPreview}
        catalogAppearance={isStaticPreview ? loadGuestCatalogState() : undefined}
        serverCode={privateCode}
        onServerCode={setCurrentServerCode}
        maxFramerate={profile?.maxFramerate ?? 60}
        onMaxFramerateChange={async (value: SavePlayerProfileRequest['maxFramerate']) => {
          if (profile) {
            await saveProfile({
              ...profile,
              maxFramerate: value,
            });
          }
        }}
        guest={!user}
        onLeaveGame={() => {
          void queryClient.invalidateQueries({ queryKey: getGetPlayerProfileQueryKey() });
          setInGame(false);
          setPrivateCode(undefined);
          setPage('home');
        }}
      />
    </Suspense>{bestFriendPrompt}</>;
  }
  if (isLoading && !isStaticPreview) return <div className="portal-startup" role="status">Loading your account…</div>;

  return <>{isStaticPreview
    ? <div className="static-preview-notice">Single-player browser edition — guest profile, themes, avatars, and catalog inventory save on this device.</div>
    : isGuestOnly
      ? <div className="static-preview-notice">Temporary multiplayer server — guest play is on; accounts and saved profiles are off.</div>
      : null}<PortalPages
    page={page}
    user={user}
    profile={profile ?? null}
    guestMode={isStaticPreview}
    profileLoading={!!user && profileQuery.isLoading}
    profileSaving={updateProfile.isPending}
    profileError={profileQuery.error instanceof Error ? profileQuery.error.message : updateProfile.error instanceof Error ? updateProfile.error.message : ''}
    onNavigate={(next) => { setPage(next); if (next !== 'profile') setSelectedUsername(''); }}
    onStartGame={startGame}
    onContinueAsGuest={() => startGame()}
    onSignIn={() => {
      if (isStaticPreview || isGuestOnly) {
        window.alert(isStaticPreview
          ? 'Account sign-in needs the Larpblox server, which is not part of this static preview.'
          : 'This temporary server supports guest play only; accounts are not enabled.');
        return;
      }
      login();
    }}
    onSignOut={logout}
    onSaveProfile={saveProfile}
    selectedUsername={selectedUsername}
    onOpenProfile={openProfile}
    gameTab={gameTab}
    onGameTab={setGameTab}
  />{bestFriendPrompt}</>;
}
