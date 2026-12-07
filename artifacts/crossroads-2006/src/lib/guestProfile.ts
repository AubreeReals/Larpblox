import type { PlayerProfile, SavePlayerProfileRequest } from '@/components/PortalPages';

export const GUEST_PROFILE_STORAGE_KEY = 'larpblox:guest-profile:v1';

const DEFAULT_APPEARANCE = {
  femaleBody: false,
  headColor: '#F5CD30',
  torsoColor: '#0D69AC',
  leftArmColor: '#F5CD30',
  rightArmColor: '#F5CD30',
  leftLegColor: '#287F47',
  rightLegColor: '#287F47',
};

export function createGuestProfile(): PlayerProfile {
  return {
    username: null,
    displayName: 'Guest',
    appearance: DEFAULT_APPEARANCE,
    maxFramerate: 60,
    pronouns: '',
    theme: 'light',
    bio: '',
    bannerPath: null,
    backgroundPath: null,
    deathSoundPath: null,
    deathSoundDuration: null,
    deathEffect: 'bricks',
    crossroadsCurrency: 0,
    crossroadsBadges: [],
  };
}

export function loadGuestProfile(): PlayerProfile {
  try {
    const stored = window.localStorage.getItem(GUEST_PROFILE_STORAGE_KEY);
    if (!stored) return createGuestProfile();
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== 'object') return createGuestProfile();
    const profile = value as Partial<PlayerProfile>;
    const appearance = profile.appearance;
    const validColor = (color: unknown): color is string => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
    const validAppearance = appearance && typeof appearance === 'object'
      && typeof appearance.femaleBody === 'boolean'
      && validColor(appearance.headColor)
      && validColor(appearance.torsoColor)
      && validColor(appearance.leftArmColor)
      && validColor(appearance.rightArmColor)
      && validColor(appearance.leftLegColor)
      && validColor(appearance.rightLegColor);
    const theme = ['light', 'dark', 'halloween', 'christmas'].includes(profile.theme ?? '') ? profile.theme! : 'light';
    return {
      ...createGuestProfile(),
      ...(typeof profile.displayName === 'string' && profile.displayName.trim() ? { displayName: profile.displayName.slice(0, 24) } : {}),
      ...(validAppearance ? { appearance } : {}),
      theme,
      ...(profile.deathEffect === 'collapse' ? { deathEffect: 'collapse' as const } : {}),
      ...(typeof profile.maxFramerate === 'number' && [0, 30, 60, 120, 240].includes(profile.maxFramerate) ? { maxFramerate: profile.maxFramerate as PlayerProfile['maxFramerate'] } : {}),
    };
  } catch {
    return createGuestProfile();
  }
}

export function saveGuestProfile(data: SavePlayerProfileRequest): PlayerProfile {
  const profile: PlayerProfile = { ...createGuestProfile(), ...data, username: null, crossroadsCurrency: 0, crossroadsBadges: [] };
  window.localStorage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  return profile;
}
