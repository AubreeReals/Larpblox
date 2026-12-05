import { useState } from "react";
import type { FormEvent } from "react";
import { PortalShell } from "./_shared/PortalShell";
import "./GameDetailPage.css";

type GameTab = "Description" | "Store" | "Servers";

const publicServers = [
  { id: "srv-1", name: "Crossroads 01", players: 11, capacity: 16, ping: 42, region: "US East" },
  { id: "srv-2", name: "Crossroads 02", players: 8, capacity: 16, ping: 68, region: "US West" },
  { id: "srv-3", name: "Crossroads 03", players: 14, capacity: 16, ping: 91, region: "Europe" },
];

export function GameDetailPage() {
  const [activeTab, setActiveTab] = useState<GameTab>("Description");
  const [notice, setNotice] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [serverName, setServerName] = useState("Friends only");
  const [privateServer, setPrivateServer] = useState<string | null>(null);

  const playGame = () => {
    setNotice("Joining Crossroads…");
    window.setTimeout(() => setNotice("You're ready to play Crossroads."), 800);
  };

  const joinRandomServer = () => {
    const available = publicServers.filter((server) => server.players < server.capacity);
    const server = available[Math.floor(Math.random() * available.length)];
    setNotice(`Joining ${server.name} in ${server.region}…`);
  };

  const createPrivateServer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = serverName.trim();
    if (!cleanName) return;
    setPrivateServer(cleanName);
    setShowCreateForm(false);
    setNotice(`Private server “${cleanName}” is ready.`);
  };

  return (
    <PortalShell activePrimary="Games">
      <div className="cr-game-detail">
        <div className="cr-game-breadcrumb"><span>Games</span><b>›</b><strong>Crossroads</strong></div>
        <div className="cr-game-heading">
          <div className="cr-game-heading-main">
            <img src="/__mockup/images/crossroads-icon.png" alt="Crossroads game icon" />
            <div>
              <p className="cr-game-eyebrow">CLASSIC GAME · EST. 2006</p>
              <h1>Crossroads</h1>
              <p className="cr-game-creator">By <a href="#creator" onClick={(event) => event.preventDefault()}>Crossroads Community</a></p>
            </div>
          </div>
          <div className="cr-game-presence"><i /> <strong>126</strong> playing now</div>
        </div>

        <div className="cr-game-layout">
          <section className="cr-game-primary">
            <div className="cr-game-hero">
              <img src="/__mockup/images/crossroads-thumbnail.png" alt="Overhead view of the Crossroads arena map" />
              <div className="cr-game-hero-caption">
                <span>THE ORIGINAL BATTLEFIELD</span>
                <strong>Meet in the middle.</strong>
              </div>
              <button className="cr-game-play" type="button" onClick={playGame}>
                <span className="cr-play-triangle" aria-hidden="true" />
                <span>Play</span>
              </button>
            </div>

            <nav className="cr-game-tabs" aria-label="Game details">
              {(["Description", "Store", "Servers"] as GameTab[]).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  className={activeTab === tab ? "is-active" : ""}
                  aria-current={activeTab === tab ? "page" : undefined}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                  {tab === "Servers" && <span className="cr-tab-count">3</span>}
                </button>
              ))}
            </nav>

            <div className="cr-game-tab-panel">
              {activeTab === "Description" && (
                <section className="cr-game-description">
                  <div className="cr-section-title"><h2>Description</h2><span>LAST UPDATED · MAY 14, 2014</span></div>
                  <p className="cr-description-lead">The classic Crossroads arena is open again.</p>
                  <p>Pick up your gear, take the bridge, and meet your friends in the middle. The old towers, ramps, and battle lines are right where you left them. Choose your side and see who can hold the crossroads.</p>
                  <div className="cr-game-tags">
                    <span>Classic</span><span>Fighting</span><span>Multiplayer</span><span>All ages</span>
                  </div>
                  <div className="cr-game-facts">
                    <div><span>Created</span><strong>June 26, 2006</strong></div>
                    <div><span>Genre</span><strong>Fighting</strong></div>
                    <div><span>Max players</span><strong>16</strong></div>
                    <div><span>Visits</span><strong>2.8M</strong></div>
                  </div>
                </section>
              )}

              {activeTab === "Store" && (
                <section className="cr-store-empty">
                  <div className="cr-store-box" aria-hidden="true"><span /><i /></div>
                  <h2>Nothing in the store just yet</h2>
                  <p>There are no items for Crossroads right now. Check back after the next update.</p>
                </section>
              )}

              {activeTab === "Servers" && (
                <section className="cr-server-browser">
                  <div className="cr-section-title cr-server-title"><div><h2>Servers</h2><p>Find a place to meet up.</p></div><span>3 PUBLIC SERVERS</span></div>
                  <div className="cr-server-actions">
                    <div>
                      <strong>Just want to play?</strong>
                      <p>We'll find an open server with room for you.</p>
                    </div>
                    <button className="cr-classic-button cr-button-blue" type="button" onClick={joinRandomServer}>Join a random server</button>
                  </div>
                  <div className="cr-server-list" aria-label="Public servers">
                    {publicServers.map((server) => (
                      <article className="cr-server-row" key={server.id}>
                        <div className="cr-server-status"><i /><span>OPEN</span></div>
                        <div className="cr-server-name"><strong>{server.name}</strong><span>{server.region} · {server.ping} ms</span></div>
                        <div className="cr-server-occupancy"><strong>{server.players}<small> / {server.capacity}</small></strong><span>PLAYERS</span></div>
                        <button className="cr-classic-button cr-button-light" type="button" onClick={() => setNotice(`Joining ${server.name}…`)}>Join</button>
                      </article>
                    ))}
                  </div>
                  <div className="cr-private-heading">
                    <div><h3>Private servers</h3><p>Make a little room for your friends.</p></div>
                    {!privateServer && <button className="cr-text-button" type="button" onClick={() => setShowCreateForm((open) => !open)}>{showCreateForm ? "Cancel" : "Create private server"}</button>}
                  </div>
                  {showCreateForm && (
                    <form className="cr-private-form" onSubmit={createPrivateServer}>
                      <label htmlFor="cr-server-name">Server name</label>
                      <div className="cr-private-form-row">
                        <input id="cr-server-name" value={serverName} onChange={(event) => setServerName(event.target.value)} maxLength={32} required />
                        <button className="cr-classic-button cr-button-blue" type="submit">Create server</button>
                      </div>
                      <small>Only people with your invite can join.</small>
                    </form>
                  )}
                  {privateServer && (
                    <article className="cr-private-server">
                      <div className="cr-server-status"><i /><span>READY</span></div>
                      <div className="cr-server-name"><strong>{privateServer}</strong><span>Private server · Invite only</span></div>
                      <button className="cr-classic-button cr-button-light" type="button" onClick={playGame}>Join</button>
                    </article>
                  )}
                  {!privateServer && !showCreateForm && <div className="cr-private-hint">No private servers yet. Create one for your group.</div>}
                </section>
              )}
            </div>
          </section>

          <aside className="cr-game-sidebar">
            <section className="cr-sidebar-box cr-stats-box">
              <h2>Game Stats</h2>
              <div className="cr-stats-grid">
                <div><span>Players</span><strong>126</strong></div>
                <div><span>Visits</span><strong>2.8M</strong></div>
                <div><span>Favorites</span><strong>18.4K</strong></div>
                <div><span>Servers</span><strong>3</strong></div>
              </div>
              <div className="cr-rating-row"><span>Player rating</span><strong>★★★★☆</strong><small>4.2</small></div>
              <button className="cr-favorite-button" type="button" onClick={(event) => {
                const button = event.currentTarget;
                const isFavorite = button.getAttribute("aria-pressed") === "true";
                button.setAttribute("aria-pressed", String(!isFavorite));
                button.querySelector("span")!.textContent = isFavorite ? "Add to Favorites" : "Added to Favorites";
              }}>
                <span>Add to Favorites</span>
              </button>
            </section>
            <section className="cr-sidebar-box cr-social-box">
              <h2>Playing now</h2>
              <div className="cr-playing-count"><strong>126</strong><span>players online</span></div>
              <div className="cr-player-strip" aria-label="A few players in Crossroads">
                {["M", "R", "K", "T", "A", "J"].map((initial, index) => <span key={initial + index} className={`cr-player-avatar tone-${index + 1}`}>{initial}</span>)}
                <span className="cr-player-more">+120</span>
              </div>
              <button className="cr-text-button" type="button" onClick={() => { setActiveTab("Servers"); document.querySelector(".cr-game-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>See servers <b>›</b></button>
            </section>
            <div className="cr-sidebar-note"><span className="cr-note-mark">R</span><p>Some maps never get old. Send the link to your crew.</p></div>
          </aside>
        </div>
        {notice && <div className="cr-game-notice" role="status"><i />{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
      </div>
    </PortalShell>
  );
}
