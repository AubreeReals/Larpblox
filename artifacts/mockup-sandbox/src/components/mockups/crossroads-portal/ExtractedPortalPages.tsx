import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import './PortalPages.css';

export interface AuthUser {
  id: string;
  email: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImageUrl: string | null;
}

export interface PlayerAppearance {
  femaleBody: boolean;
  headColor: string;
  torsoColor: string;
  leftArmColor: string;
  rightArmColor: string;
  leftLegColor: string;
  rightLegColor: string;
}

export interface PlayerProfile {
  username: string | null;
  displayName: string;
  appearance: PlayerAppearance;
}

export interface SavePlayerProfileRequest {
  displayName: string;
  appearance: PlayerAppearance;
}

export type PortalPage = 'home' | 'games' | 'customization';

export interface PortalPagesProps {
  page: PortalPage;
  user: AuthUser | null;
  profile: PlayerProfile | null;
  profileLoading: boolean;
  profileSaving: boolean;
  profileError?: string;
  onNavigate: (page: PortalPage) => void;
  onStartGame: () => void;
  onContinueAsGuest: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSaveProfile: (data: SavePlayerProfileRequest) => void;
}

const COLOR_FIELDS: Array<{ key: keyof Omit<PlayerAppearance, 'femaleBody'>; label: string }> = [
  { key: 'headColor', label: 'Head' },
  { key: 'torsoColor', label: 'Torso' },
  { key: 'leftArmColor', label: 'Left arm' },
  { key: 'rightArmColor', label: 'Right arm' },
  { key: 'leftLegColor', label: 'Left leg' },
  { key: 'rightLegColor', label: 'Right leg' },
];

function AvatarPreview({ appearance, imageUrl }: { appearance: PlayerAppearance; imageUrl?: string | null }) {
  if (imageUrl) {
    return <img className="portal-avatar-image" src={imageUrl} alt="Player profile" />;
  }
  return (
    <svg className="portal-avatar" viewBox="0 0 180 220" role="img" aria-label="Block character preview">
      <ellipse cx="90" cy="208" rx="59" ry="8" fill="#b8c4cf" />
      <rect x="62" y="26" width="56" height="55" rx={appearance.femaleBody ? '18' : '2'} fill={appearance.headColor} stroke="#424a52" strokeWidth="3" />
      <rect x="69" y="47" width="8" height="8" fill="#28394d" />
      <rect x="103" y="47" width="8" height="8" fill="#28394d" />
      <path d="M77 67h26" stroke="#9e563f" strokeWidth="3" />
      <rect x="49" y="87" width="82" height="58" rx={appearance.femaleBody ? '14' : '2'} fill={appearance.torsoColor} stroke="#424a52" strokeWidth="3" />
      <rect x="22" y="91" width="23" height="60" rx="3" fill={appearance.leftArmColor} stroke="#424a52" strokeWidth="3" />
      <rect x="135" y="91" width="23" height="60" rx="3" fill={appearance.rightArmColor} stroke="#424a52" strokeWidth="3" />
      <rect x="53" y="149" width="34" height="51" rx="2" fill={appearance.leftLegColor} stroke="#424a52" strokeWidth="3" />
      <rect x="93" y="149" width="34" height="51" rx="2" fill={appearance.rightLegColor} stroke="#424a52" strokeWidth="3" />
      <path d="M62 36h56" stroke="rgba(255,255,255,.22)" strokeWidth="4" />
    </svg>
  );
}

function PortalHeader({ page, user, onNavigate, onSignIn, onSignOut }: Pick<PortalPagesProps, 'page' | 'user' | 'onNavigate' | 'onSignIn' | 'onSignOut'>) {
  const tabs: Array<{ id: PortalPage; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'games', label: 'Games' },
    ...(user ? [{ id: 'customization' as const, label: 'Character' }] : []),
  ];
  return (
    <header className="portal-header">
      <div className="portal-topbar">
        <div className="portal-topbar-inner">
          <button className="portal-brand" onClick={() => onNavigate('home')} aria-label="Crossroads home">
            <span className="portal-brand-mark">C</span><span>Crossroads</span>
          </button>
          <nav className="portal-main-nav" aria-label="Main navigation">
            {tabs.map((tab) => (
              <button key={tab.id} className={`portal-nav-link ${page === tab.id ? 'is-active' : ''}`} onClick={() => onNavigate(tab.id)}>
                {tab.label}
              </button>
            ))}
          </nav>
          <div className="portal-account">
            {user ? (
              <>
                <span className="portal-account-name">{user.username || user.firstName || 'Player'}</span>
                <button className="portal-account-action" onClick={onSignOut}>Log out</button>
              </>
            ) : (
              <button className="portal-account-action" onClick={onSignIn}>Sign in</button>
            )}
          </div>
        </div>
      </div>
      <div className="portal-subbar">
        <div className="portal-subbar-inner">
          <span className="portal-subbar-label">{user ? 'PLAYER' : 'GUEST'}</span>
          <span className="portal-subbar-divider" />
          <span className="portal-subbar-copy">{user ? 'Your Crossroads account' : 'Playing as a guest'}</span>
          {!user && <button className="portal-subbar-link" onClick={onSignIn}>Connect an account</button>}
        </div>
      </div>
    </header>
  );
}

function GameTile({ onStartGame, compact = false }: { onStartGame: () => void; compact?: boolean }) {
  return (
    <article className={`portal-game-tile ${compact ? 'is-compact' : ''}`}>
      <div className="portal-game-art" aria-hidden="true">
        <div className="portal-game-sky" />
        <div className="portal-game-sun" />
        <div className="portal-game-hill portal-game-hill-back" />
        <div className="portal-game-hill portal-game-hill-front" />
        <div className="portal-game-platform" />
        <div className="portal-game-avatar"><span /></div>
        <span className="portal-game-art-title">CROSSROADS</span>
      </div>
      <div className="portal-game-info">
        <div className="portal-game-title-line">
          <div>
            <p className="portal-kicker">CLASSIC GAME</p>
            <h3>Crossroads</h3>
          </div>
          <span className="portal-game-status"><i /> Available</span>
        </div>
        <p className="portal-game-description">A familiar battlefield. Find your footing, choose your gear, and meet in the middle.</p>
        <button className="portal-button portal-button-primary portal-play-button" onClick={onStartGame}>
          Play Crossroads <span aria-hidden="true">›</span>
        </button>
      </div>
    </article>
  );
}

function HomePage({ user, profile, profileLoading, onNavigate, onStartGame, onContinueAsGuest, onSignIn }: PortalPagesProps) {
  const name = user ? (profile?.displayName || user.username || user.firstName || 'Player') : 'Guest player';
  return (
    <main className="portal-content portal-home">
      <div className="portal-page-heading">
        <div>
          <p className="portal-kicker">THE CLASSIC BROWSER PORTAL</p>
          <h1>{user ? `Hello, ${name}.` : 'Welcome to Crossroads.'}</h1>
          <p className="portal-heading-subtitle">{user ? 'Your next round is one click away.' : 'Step into the classic 2006 game, right here in your browser.'}</p>
        </div>
        <div className="portal-heading-stamp"><span>EST.</span><strong>2006</strong></div>
      </div>
      <div className="portal-home-grid">
        <section className="portal-primary-column">
          <div className="portal-feature-panel">
            <div className="portal-feature-copy">
              <p className="portal-kicker">NOW PLAYING</p>
              <h2>Back to the battlefield.</h2>
              <p>The old meeting place is open again. Bring your colors, pick a side, and see who makes it across.</p>
              <button className="portal-button portal-button-primary" onClick={onStartGame}>Enter Crossroads <span aria-hidden="true">›</span></button>
            </div>
            <div className="portal-feature-scene" aria-hidden="true">
              <div className="portal-scene-cloud cloud-one" /><div className="portal-scene-cloud cloud-two" />
              <div className="portal-scene-sun" /><div className="portal-scene-ground" />
              <div className="portal-scene-tower tower-left" /><div className="portal-scene-tower tower-right" />
              <div className="portal-scene-cross"><i /><b /></div>
            </div>
          </div>
          <section className="portal-section">
            <div className="portal-section-heading">
              <div><p className="portal-kicker">READY WHEN YOU ARE</p><h2>Available game</h2></div>
              <button className="portal-text-link" onClick={() => onNavigate('games')}>See all games <span aria-hidden="true">›</span></button>
            </div>
            <GameTile onStartGame={onStartGame} compact />
          </section>
        </section>
        <aside className="portal-side-column">
          <section className="portal-box portal-player-box">
            <div className="portal-box-heading"><h2>Player card</h2><span className="portal-online"><i /> READY</span></div>
            <div className="portal-player-card-content">
              <div className="portal-avatar-frame">
                {user && profileLoading ? <div className="portal-avatar-skeleton" /> : user && profile ? <AvatarPreview appearance={profile.appearance} imageUrl={user.profileImageUrl} /> : <div className="portal-avatar-placeholder">{user ? 'PROFILE' : 'GUEST'}</div>}
              </div>
              <div className="portal-player-details">
                <strong>{name}</strong>
                <span>{user ? (profile?.username ? `@${profile.username}` : 'Signed-in player') : 'Temporary guest'}</span>
                {user && <button className="portal-text-link" onClick={() => onNavigate('customization')}>Edit character <span aria-hidden="true">›</span></button>}
              </div>
            </div>
            <div className="portal-card-footer">{user ? 'Your look is saved to your account.' : 'Guest progress is not saved.'}</div>
          </section>
          <section className="portal-box portal-access-box">
            <div className="portal-box-heading"><h2>{user ? 'Account access' : 'Playing as a guest'}</h2></div>
            <p>{user ? 'Your account can save a display name and character colors.' : 'Guests can play Crossroads. Sign in to customize a character and save your display name.'}</p>
            {user ? (
              <button className="portal-button portal-button-light" onClick={() => onNavigate('customization')}>Customize character</button>
            ) : (
              <div className="portal-access-actions">
                <button className="portal-button portal-button-light" onClick={onContinueAsGuest}>Continue as guest</button>
                <button className="portal-text-link" onClick={onSignIn}>Sign in to customize</button>
              </div>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}

function GamesPage({ onStartGame }: PortalPagesProps) {
  return (
    <main className="portal-content portal-games-page">
      <div className="portal-page-heading">
        <div><p className="portal-kicker">THE PLAY LIST</p><h1>Games</h1><p className="portal-heading-subtitle">One classic. All the room you need.</p></div>
        <div className="portal-heading-count"><strong>01</strong><span>AVAILABLE</span></div>
      </div>
      <div className="portal-games-toolbar"><span>AVAILABLE GAMES</span><span className="portal-toolbar-rule" /><span>1 GAME</span></div>
      <GameTile onStartGame={onStartGame} />
      <div className="portal-games-note"><span className="portal-note-mark">C</span><p>Crossroads is the only game available in this portal.</p></div>
    </main>
  );
}

function CustomizationPage({ user, profile, profileLoading, profileSaving, profileError, onSaveProfile }: PortalPagesProps) {
  const [displayName, setDisplayName] = useState('');
  const [appearance, setAppearance] = useState<PlayerAppearance | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saveUnconfirmed, setSaveUnconfirmed] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setAppearance({ ...profile.appearance });
      setSaved(true);
      setSubmitted(false);
      setSaveUnconfirmed(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!profileSaving && submitted) {
      const serverHasSubmittedValues = profile?.displayName === displayName.trim()
        && COLOR_FIELDS.every(({ key }) => profile.appearance[key] === appearance?.[key])
        && profile.appearance.femaleBody === appearance?.femaleBody;
      setSaved(serverHasSubmittedValues);
      setSaveUnconfirmed(!serverHasSubmittedValues);
      setSubmitted(false);
    }
  }, [profileSaving, submitted, profile, displayName, appearance]);

  const changeAppearance = (key: keyof PlayerAppearance, value: string | boolean) => {
    setAppearance((current) => current ? ({ ...current, [key]: value }) : current);
    setSaved(false);
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !profile || !appearance || profileLoading || profileSaving) return;
    const normalized = displayName.trim();
    if (!normalized) return;
    setSubmitted(true);
    setSaved(false);
    setSaveUnconfirmed(false);
    onSaveProfile({ displayName: normalized, appearance });
  };
  const isUnavailable = !user;
  return (
    <main className="portal-content portal-customize-page">
      <div className="portal-page-heading">
        <div><p className="portal-kicker">YOUR PLAYER</p><h1>Character</h1><p className="portal-heading-subtitle">Set your colors. Choose the name everyone sees.</p></div>
        <div className="portal-heading-stamp"><span>PROFILE</span><strong>EDIT</strong></div>
      </div>
      {isUnavailable ? (
        <section className="portal-message-panel"><h2>Sign in to edit your character</h2><p>Guest players can play, but saved profile controls are only available to account holders.</p></section>
      ) : profileLoading ? (
        <div className="portal-customizer-loading" aria-label="Loading player profile">
          <div className="portal-skeleton-card"><div className="portal-skeleton-avatar" /><div className="portal-skeleton-lines"><i /><i /><i /></div></div>
          <div className="portal-skeleton-card"><div className="portal-skeleton-lines"><i /><i /><i /><i /></div></div>
        </div>
      ) : !profile ? (
        <section className="portal-message-panel portal-message-error"><h2>Profile could not be loaded</h2><p>Your character details are not available right now. Please return to the portal and try again.</p></section>
      ) : !appearance ? (
        <div className="portal-customizer-loading" aria-label="Loading player profile">
          <div className="portal-skeleton-card"><div className="portal-skeleton-avatar" /><div className="portal-skeleton-lines"><i /><i /><i /></div></div>
          <div className="portal-skeleton-card"><div className="portal-skeleton-lines"><i /><i /><i /><i /></div></div>
        </div>
      ) : (
        <form className="portal-customizer" onSubmit={save}>
          <div className="portal-customizer-preview">
            <div className="portal-box-heading"><h2>Preview</h2><span className="portal-preview-label">CLASSIC BLOCK BODY</span></div>
            <div className="portal-large-avatar-frame"><AvatarPreview appearance={appearance} /></div>
            <div className="portal-preview-name"><span>DISPLAY NAME</span><strong>{displayName.trim() || profile.displayName}</strong></div>
            <div className="portal-preview-identity"><span>ACCOUNT USERNAME</span><strong>{profile.username || user.username || 'Not provided'}</strong><em>Cannot be changed</em></div>
          </div>
          <div className="portal-customizer-controls">
            <section className="portal-edit-section">
              <div className="portal-edit-section-title"><span className="portal-section-number">01</span><div><h2>Identity</h2><p>Choose the name shown in the game.</p></div></div>
              <label className="portal-field-label" htmlFor="portal-display-name">Display name</label>
              <input id="portal-display-name" className="portal-text-input" value={displayName} onChange={(event) => { setDisplayName(event.target.value.slice(0, 24)); setSaved(false); }} maxLength={24} required />
              <div className="portal-field-meta"><span>Account username</span><strong>{profile.username || user.username || 'Not provided'}</strong></div>
              <p className="portal-field-hint">Your account username is fixed and will not be changed.</p>
            </section>
            <section className="portal-edit-section">
              <div className="portal-edit-section-title"><span className="portal-section-number">02</span><div><h2>Body type</h2><p>Choose your classic character silhouette.</p></div></div>
              <div className="portal-body-options" role="group" aria-label="Body type">
                <button type="button" className={`portal-body-option ${!appearance.femaleBody ? 'selected' : ''}`} onClick={() => changeAppearance('femaleBody', false)} aria-pressed={!appearance.femaleBody}>
                  <span className="portal-mini-body classic-body"><i /><b /></span><span>Classic</span>
                </button>
                <button type="button" className={`portal-body-option ${appearance.femaleBody ? 'selected' : ''}`} onClick={() => changeAppearance('femaleBody', true)} aria-pressed={appearance.femaleBody}>
                  <span className="portal-mini-body fitted-body"><i /><b /></span><span>Female</span>
                </button>
              </div>
            </section>
            <section className="portal-edit-section portal-color-section">
              <div className="portal-edit-section-title"><span className="portal-section-number">03</span><div><h2>Body colors</h2><p>Click a swatch to choose a new color.</p></div></div>
              <div className="portal-color-grid">
                {COLOR_FIELDS.map(({ key, label }) => (
                  <label className="portal-color-control" key={key}>
                    <span>{label}</span>
                    <span className="portal-color-input-wrap"><input type="color" value={appearance[key]} onChange={(event) => changeAppearance(key, event.target.value)} aria-label={`${label} color`} /><b>{appearance[key].toUpperCase()}</b></span>
                  </label>
                ))}
              </div>
            </section>
            <div className="portal-save-row">
              <div className="portal-save-status" aria-live="polite">{profileSaving ? <><i className="portal-status-dot is-saving" />Saving changes…</> : saved ? <><i className="portal-status-dot" />Changes saved</> : saveUnconfirmed ? profileError || 'Save could not be confirmed. Try again.' : profileError || 'Changes are not saved yet'}</div>
              <button className="portal-button portal-button-primary portal-save-button" type="submit" disabled={profileSaving || !displayName.trim()}>{profileSaving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </div>
        </form>
      )}
    </main>
  );
}

export function PortalPages(props: PortalPagesProps) {
  return (
    <div className="crossroads-portal">
      <PortalHeader page={props.page} user={props.user} onNavigate={props.onNavigate} onSignIn={props.onSignIn} onSignOut={props.onSignOut} />
      {props.page === 'home' && <HomePage {...props} />}
      {props.page === 'games' && <GamesPage {...props} />}
      {props.page === 'customization' && <CustomizationPage {...props} />}
      <footer className="portal-footer"><div><span className="portal-footer-mark">C</span><span>Crossroads <b>2006</b></span></div><span>THE CLASSIC, CONTINUED.</span></footer>
    </div>
  );
}

export default PortalPages;
