import { useState } from "react";
import { PortalShell } from "./_shared/PortalShell";
import "./ProfilePage.css";

const profile = {
  username: "fatboy122",
  displayName: "fatboy122",
  status: "Building something better than yesterday.",
  joined: "June 18, 2010",
  lastSeen: "Today, 2:14 PM",
  visits: "1,284",
  friends: 38,
  bio: "Hey, I'm Fatboy. I still remember when the bridge was the best place to meet up. Usually on after school — send me a request and let's run a few rounds.",
  favorite: "Crossroads",
  banner: "/__mockup/images/crossroads-thumbnail.png",
};

const friends = [
  { name: "BrickMaster_09", since: "online now", tone: "red", initial: "B" },
  { name: "swordslayer", since: "last seen 12m ago", tone: "blue", initial: "S" },
  { name: "LimeBlock", since: "online now", tone: "green", initial: "L" },
  { name: "oldschoolroblox", since: "last seen yesterday", tone: "gold", initial: "O" },
  { name: "xX_RocketKid_Xx", since: "last seen 2d ago", tone: "purple", initial: "R" },
  { name: "pixelpilot", since: "online now", tone: "teal", initial: "P" },
];

function PlayerAvatar() {
  return (
    <svg className="cr-profile-avatar" viewBox="0 0 150 178" role="img" aria-label="fatboy122's classic block avatar">
      <ellipse cx="75" cy="169" rx="48" ry="6" fill="#a8b0b7" />
      <rect x="51" y="20" width="48" height="48" rx="2" fill="#d7a76d" stroke="#635344" strokeWidth="2" />
      <rect x="62" y="38" width="7" height="7" fill="#342f2b" />
      <rect x="82" y="38" width="7" height="7" fill="#342f2b" />
      <path d="M65 56h21" stroke="#744637" strokeWidth="2.5" />
      <path d="M48 23h54l-4-12H53z" fill="#862e26" stroke="#5e2d28" strokeWidth="2" />
      <rect x="68" y="4" width="14" height="10" fill="#d3b458" stroke="#6c5832" strokeWidth="1.5" />
      <rect x="39" y="72" width="72" height="51" fill="#8d3028" stroke="#514442" strokeWidth="2" />
      <rect x="17" y="75" width="19" height="53" fill="#d7a76d" stroke="#514442" strokeWidth="2" />
      <rect x="114" y="75" width="19" height="53" fill="#d7a76d" stroke="#514442" strokeWidth="2" />
      <rect x="42" y="125" width="30" height="39" fill="#273e62" stroke="#414348" strokeWidth="2" />
      <rect x="78" y="125" width="30" height="39" fill="#273e62" stroke="#414348" strokeWidth="2" />
      <path d="M54 83h42v23H54z" fill="#aa4335" />
      <path d="M66 87h17v13H66z" fill="#d5b451" />
    </svg>
  );
}

function ProfileSectionTitle({ children }: { children: string }) {
  return <div className="cr-profile-section-title"><span>{children}</span></div>;
}

export function ProfilePage() {
  const [requestSent, setRequestSent] = useState(false);
  const [activeTab, setActiveTab] = useState("Profile");
  const [notice, setNotice] = useState("");

  const handleMessage = () => setNotice("You need to be friends with fatboy122 to send a message.");

  return (
    <PortalShell activeAccount="Profile" username="blockbuilder14">
      <div className="cr-profile-page">
        <div className="cr-profile-breadcrumb"><span>Players</span><b>›</b><strong>{profile.username}</strong></div>
        <div className="cr-profile-heading">
          <div>
            <p className="cr-profile-kicker">PLAYER PROFILE</p>
            <h1>{profile.displayName}</h1>
            <p className="cr-profile-heading-meta">A familiar face from the Crossroads community</p>
          </div>
          <div className="cr-profile-id">PLAYER ID <strong>1842097</strong></div>
        </div>

        <div className="cr-profile-columns">
          <aside className="cr-profile-left">
            <section className="cr-profile-panel cr-profile-player-card">
              <div className="cr-profile-panel-heading"><h2>Player</h2><span className="cr-profile-online"><i /> ONLINE</span></div>
              <div className="cr-profile-avatar-stage"><PlayerAvatar /></div>
              <div className="cr-profile-player-name"><strong>{profile.displayName}</strong><span>@{profile.username}</span></div>
              <div className="cr-profile-player-actions">
                <button type="button" className={`cr-profile-button cr-profile-add${requestSent ? " is-sent" : ""}`} onClick={() => { setRequestSent((sent) => !sent); setNotice(requestSent ? "Friend request cancelled." : "Friend request sent to fatboy122."); }}>
                  {requestSent ? "Request sent" : "Send friend request"}
                </button>
                <button type="button" className="cr-profile-button cr-profile-message" onClick={handleMessage}>Message</button>
              </div>
              <div className="cr-profile-card-foot"><span>Member since</span><strong>{profile.joined}</strong></div>
            </section>

            <section className="cr-profile-panel cr-profile-friends">
              <div className="cr-profile-panel-heading"><h2>Friends</h2><a href="#friends" onClick={(event) => { event.preventDefault(); setActiveTab("Friends"); }}>See all <b>({profile.friends})</b></a></div>
              <div className="cr-profile-friend-grid">
                {friends.map((friend) => (
                  <button type="button" className="cr-profile-friend" key={friend.name} onClick={() => setNotice(`${friend.name}'s profile is not part of this preview.`)}>
                    <span className={`cr-profile-friend-avatar tone-${friend.tone}`}>{friend.initial}</span>
                    <span className="cr-profile-friend-copy"><strong>{friend.name}</strong><small>{friend.since}</small></span>
                  </button>
                ))}
              </div>
            </section>
          </aside>

          <main className="cr-profile-main">
            <section className="cr-profile-banner" aria-label="Player's custom Crossroads banner">
              <img src={profile.banner} alt="Crossroads map banner uploaded by fatboy122" />
              <div className="cr-profile-banner-shade" />
              <div className="cr-profile-banner-caption"><span>PLAYER BANNER</span><strong>meet me at the bridge</strong></div>
              <span className="cr-profile-banner-tag">CUSTOM IMAGE</span>
            </section>

            <nav className="cr-profile-tabs" aria-label="Profile sections">
              {["Profile", "Friends", "Groups", "Favorites"].map((tab) => (
                <button type="button" key={tab} className={activeTab === tab ? "is-active" : ""} onClick={() => { setActiveTab(tab); setNotice(tab === "Profile" ? "" : `${tab} details are shown in this profile preview.`); }}>
                  {tab}
                </button>
              ))}
            </nav>

            {notice && <div className="cr-profile-notice" role="status"><span>{notice}</span><button type="button" aria-label="Dismiss notice" onClick={() => setNotice("")}>×</button></div>}

            <div className="cr-profile-content-grid">
              <div className="cr-profile-primary">
                <section className="cr-profile-panel cr-profile-about">
                  <ProfileSectionTitle>About Me</ProfileSectionTitle>
                  <div className="cr-profile-wallpaper">
                    <div className="cr-profile-wallpaper-content">
                      <p className="cr-profile-status">{profile.status}</p>
                      <p>{profile.bio}</p>
                    </div>
                    <span className="cr-profile-wallpaper-credit">PROFILE BACKGROUND · CUSTOM MAP ART</span>
                  </div>
                  <div className="cr-profile-detail-row"><span>Last online</span><strong>{profile.lastSeen}</strong></div>
                  <div className="cr-profile-detail-row"><span>Profile visits</span><strong>{profile.visits}</strong></div>
                </section>

                <section className="cr-profile-panel cr-profile-favorite">
                  <ProfileSectionTitle>Favorite Game</ProfileSectionTitle>
                  <div className="cr-profile-game">
                    <div className="cr-profile-game-thumb"><img src="/__mockup/images/crossroads-icon.png" alt="Crossroads game icon" /></div>
                    <div className="cr-profile-game-copy"><a href="#crossroads" onClick={(event) => { event.preventDefault(); setNotice("Crossroads is ready to play from the Games page."); }}>{profile.favorite}</a><span>Classic arena · Added October 2013</span><small>98 players have visited this week</small></div>
                    <span className="cr-profile-game-arrow">›</span>
                  </div>
                </section>
              </div>

              <aside className="cr-profile-secondary">
                <section className="cr-profile-panel cr-profile-stats">
                  <ProfileSectionTitle>Statistics</ProfileSectionTitle>
                  <div className="cr-profile-stat"><span>Friends</span><strong>{profile.friends}</strong></div>
                  <div className="cr-profile-stat"><span>Followers</span><strong>126</strong></div>
                  <div className="cr-profile-stat"><span>Following</span><strong>74</strong></div>
                  <div className="cr-profile-stat"><span>Forum posts</span><strong>213</strong></div>
                </section>
                <section className="cr-profile-panel cr-profile-background-note">
                  <div className="cr-profile-panel-heading"><h2>Profile background</h2><span className="cr-profile-custom-label">CUSTOM</span></div>
                  <div className="cr-profile-background-preview" aria-label="Custom profile background preview" />
                  <p>fatboy122's Crossroads map wallpaper</p>
                </section>
                <section className="cr-profile-panel cr-profile-quote">
                  <span className="cr-profile-quote-mark">“</span>
                  <p>First one to the fort wins.</p>
                  <span>FATBOY122'S MOTTO</span>
                </section>
              </aside>
            </div>
          </main>
        </div>
        <div className="cr-profile-bottomline"><span>Crossroads Community</span><b>·</b><span>Classic games, shared again.</span><span className="cr-profile-report">Report player</span></div>
      </div>
    </PortalShell>
  );
}
