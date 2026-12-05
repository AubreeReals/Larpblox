import { useState } from "react";
import { PortalShell } from "./_shared/PortalShell";
import "./HomePage.css";

const recentGames = [
  { title: "Crossroads", detail: "The classic arena", players: "128 players online", image: "/__mockup/images/crossroads-thumbnail.png" },
  { title: "Rocket Arena", detail: "Old friends, old rockets", players: "24 players online", image: "/__mockup/images/crossroads-icon.png" },
  { title: "Sword Fight on the Heights", detail: "A familiar climb", players: "17 players online", image: "/__mockup/images/crossroads-thumbnail.png" },
  { title: "Paintball!", detail: "Blue team needs you", players: "9 players online", image: "/__mockup/images/crossroads-icon.png" },
  { title: "Classic Base Wars", detail: "The Land", players: "31 players online", image: "/__mockup/images/crossroads-thumbnail.png" },
];

const updates = [
  { title: "Crossroads is open again", copy: "Meet in the middle. The arena is ready for another round.", time: "12 minutes ago", initials: "C" },
  { title: "A little work on the old map", copy: "The bridge and towers are back where you remember them.", time: "Yesterday", initials: "RB" },
];

export function HomePage() {
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  const [playing, setPlaying] = useState(false);

  const shareStatus = () => {
    if (!status.trim()) {
      setNotice("Write a note before sharing it with your friends.");
      return;
    }
    setNotice("Your update has been added to your feed.");
    setStatus("");
  };

  const launchGame = () => {
    setPlaying(true);
    setNotice("Crossroads is ready. Your place in the arena is waiting.");
  };

  const showSection = (section: string) => {
    setNotice(`${section} is ready to open from your Crossroads account.`);
  };

  return (
    <PortalShell activePrimary="Home" username="fatboy122">
      <div className="cr-home">
        <div className="cr-home-greeting">
          <div>
            <div className="cr-home-breadcrumb">HOME <span>/</span> PLAYER CENTER</div>
            <h1>Hello, fatboy122!</h1>
          </div>
          <div className="cr-home-date"><span>WELCOME BACK</span><strong>PLAYER SINCE 2012</strong></div>
        </div>

        {notice && (
          <div className="cr-home-notice" role="status">
            <span className="cr-notice-mark">i</span>
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}>×</button>
          </div>
        )}

        <div className="cr-home-layout">
          <aside className="cr-home-left">
            <section className="cr-home-player-panel">
              <div className="cr-panel-title"><span>MY PROFILE</span><button type="button" onClick={() => showSection("Profile")}>View</button></div>
              <button className="cr-player-avatar" type="button" onClick={() => showSection("Profile")} aria-label="Open fatboy122 profile">
                <span className="cr-avatar-head"><i /></span>
                <span className="cr-avatar-body"><i /><b /></span>
                <span className="cr-avatar-legs" />
              </button>
              <strong className="cr-player-name">fatboy122</strong>
              <span className="cr-player-motto">Ready for another round.</span>
              <div className="cr-profile-stats"><span><b>18</b> friends</span><span><b>42</b> visits</span></div>
              <button className="cr-small-blue-button" type="button" onClick={() => showSection("Character customization")}>Edit character</button>
            </section>

            <section className="cr-home-box cr-news-box">
              <div className="cr-panel-title"><span>ROBLOX NEWS</span><button type="button" onClick={() => showSection("News")}>See all</button></div>
              <ul>
                <li><button type="button" onClick={() => setNotice("The community is meeting at Crossroads this afternoon.")}>The arena is open for the weekend</button></li>
                <li><button type="button" onClick={() => setNotice("Build something worth sharing with the community.")}>Builders share their latest creations</button></li>
                <li><button type="button" onClick={() => setNotice("The classic games list has been refreshed.")}>A new look at classic games</button></li>
              </ul>
              <button className="cr-plain-link" type="button" onClick={() => showSection("Roblox news")}>See more <span>›</span></button>
            </section>

            <section className="cr-home-box cr-friends-box">
              <div className="cr-panel-title"><span>MY BEST FRIENDS</span><button type="button" onClick={() => showSection("Friends")}>Edit</button></div>
              <div className="cr-friend-list">
                <button type="button" onClick={() => showSection("Profile: brickmaster")}>
                  <span className="cr-friend-avatar friend-red">B</span><span><b>brickmaster</b><small>Last online 8 min ago</small></span><i className="cr-friend-online" />
                </button>
                <button type="button" onClick={() => showSection("Profile: pixelpilot")}>
                  <span className="cr-friend-avatar friend-green">P</span><span><b>pixelpilot</b><small>Last online yesterday</small></span><i />
                </button>
              </div>
              <button className="cr-plain-link" type="button" onClick={() => showSection("Friends")}>View all friends <span>›</span></button>
            </section>
          </aside>

          <main className="cr-home-center">
            <section className="cr-status-box">
              <label htmlFor="cr-status-message">What are you up to?</label>
              <div className="cr-status-entry">
                <input id="cr-status-message" value={status} onChange={(event) => setStatus(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") shareStatus(); }} placeholder="Tell your friends what you're playing..." maxLength={140} />
                <button type="button" onClick={shareStatus}>Share</button>
              </div>
              <div className="cr-status-meta"><span>Keep it friendly. Your update appears on your profile.</span><span>{status.length}/140</span></div>
            </section>

            <section className="cr-feed">
              <div className="cr-feed-heading">
                <h2>My Feed</h2>
                <div className="cr-feed-tabs"><button className="is-active" type="button">All updates</button><button type="button" onClick={() => showSection("Friends feed")}>Friends</button></div>
              </div>
              <div className="cr-featured-game">
                <img className="cr-featured-thumb" src="/__mockup/images/crossroads-thumbnail.png" alt="Classic Crossroads arena map" />
                <div className="cr-featured-overlay">
                  <span className="cr-live-tag"><i /> GAME OPEN</span>
                  <div className="cr-featured-title"><span>CLASSIC PLACE</span><h3>Crossroads</h3><p>Built for old friends and new rivalries.</p></div>
                  <button type="button" onClick={launchGame}>{playing ? "Join again" : "Play now"} <span>›</span></button>
                </div>
              </div>
              {updates.map((update) => (
                <article className="cr-feed-item" key={update.title}>
                  <span className="cr-feed-avatar">{update.initials}</span>
                  <div className="cr-feed-copy"><div><strong>{update.title}</strong><time>{update.time}</time></div><p>{update.copy}</p><button type="button" onClick={() => setNotice(`You liked “${update.title}”.`)}>Like</button><span className="cr-feed-separator">·</span><button type="button" onClick={() => showSection("Comments")}>Comment</button></div>
                </article>
              ))}
              <div className="cr-feed-end">You’re all caught up. Check back after your next adventure.</div>
            </section>
          </main>

          <aside className="cr-home-right">
            <section className="cr-right-section cr-recent-section">
              <div className="cr-right-heading"><h2>Recently Played Games</h2><button type="button" onClick={() => showSection("Games")}>See all</button></div>
              <div className="cr-recent-list">
                {recentGames.map((game, index) => (
                  <button className="cr-recent-game" type="button" key={game.title} onClick={index === 0 ? launchGame : () => showSection(game.title)}>
                    <img src={game.image} alt="" />
                    <span className="cr-recent-copy"><b>{game.title}</b><small>{game.players}</small></span>
                  </button>
                ))}
              </div>
              <button className="cr-plain-link cr-see-more-games" type="button" onClick={() => showSection("Games")}>See more games <span>›</span></button>
            </section>

            <section className="cr-shortcuts">
              <div className="cr-right-heading"><h2>Quick Links</h2></div>
              <button type="button" onClick={() => showSection("Character customization")}><span className="cr-shortcut-icon">A</span><span><b>Character</b><small>Change your look</small></span><i>›</i></button>
              <button type="button" onClick={() => showSection("Account settings")}><span className="cr-shortcut-icon">S</span><span><b>Account Settings</b><small>Manage your account</small></span><i>›</i></button>
            </section>

            <div className="cr-home-ad">
              <div className="cr-ad-stamp">C</div>
              <span>YOUR NEXT ADVENTURE</span>
              <strong>Starts at the crossroads.</strong>
              <button type="button" onClick={launchGame}>Enter the arena ›</button>
            </div>
          </aside>
        </div>
      </div>
    </PortalShell>
  );
}
