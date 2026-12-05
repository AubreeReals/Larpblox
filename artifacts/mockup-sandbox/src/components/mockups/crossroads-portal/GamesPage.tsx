import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { PortalShell } from "./_shared/PortalShell";
import "./GamesPage.css";

const game = {
  title: "Crossroads",
  creator: "Crossroads Community",
  description: "The classic battlefield is open again. Meet your friends at the crossroads.",
  players: 18,
  visits: "1,284",
  genre: "Fighting",
  href: "/games/crossroads",
};

export function GamesPage() {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"Popular" | "Recently Updated">("Popular");
  const [submittedQuery, setSubmittedQuery] = useState("");

  const visibleGames = useMemo(() => {
    const term = submittedQuery.trim().toLowerCase();
    return !term || `${game.title} ${game.creator} ${game.description} ${game.genre}`.toLowerCase().includes(term)
      ? [game]
      : [];
  }, [submittedQuery]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(query);
  };

  return (
    <PortalShell activePrimary="Games">
      <div className="cr-games-page">
        <div className="cr-games-breadcrumb"><span>Games</span><b>/</b><span>All Games</span></div>

        <div className="cr-games-layout">
          <main className="cr-games-main">
            <header className="cr-games-heading">
              <div>
                <h1>Games</h1>
                <p>Find a place to play with friends.</p>
              </div>
              <div className="cr-games-count"><strong>1</strong><span>GAME AVAILABLE</span></div>
            </header>

            <form className="cr-games-search" onSubmit={submitSearch} role="search">
              <label htmlFor="cr-game-search">Search games</label>
              <div className="cr-games-search-field">
                <input
                  id="cr-game-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by title or creator"
                />
                <button type="submit">Search</button>
              </div>
            </form>

            <div className="cr-games-toolbar">
              <div className="cr-games-tabs" role="tablist" aria-label="Game sorting">
                {(["Popular", "Recently Updated"] as const).map((item) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sort === item}
                    className={sort === item ? "is-selected" : ""}
                    key={item}
                    onClick={() => setSort(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <span>{visibleGames.length} result{visibleGames.length === 1 ? "" : "s"}</span>
            </div>

            {visibleGames.length ? (
              <section className="cr-game-results" aria-label="Games list">
                <article className="cr-game-row">
                  <a className="cr-game-cover-link" href={game.href} aria-label="View Crossroads details">
                    <img className="cr-game-cover" src="/__mockup/images/crossroads-thumbnail.png" alt="Aerial view of the Crossroads arena" />
                    <span className="cr-game-image-label">CLASSIC ARENA</span>
                  </a>
                  <div className="cr-game-row-copy">
                    <div className="cr-game-row-topline">
                      <div className="cr-game-title-lockup">
                        <a href={game.href} className="cr-game-icon-link" aria-label="View Crossroads details">
                          <img src="/__mockup/images/crossroads-icon.png" alt="" />
                        </a>
                        <div>
                          <a className="cr-game-title" href={game.href}>{game.title}</a>
                          <span className="cr-game-creator">by <a href={game.href}>{game.creator}</a></span>
                        </div>
                      </div>
                      <span className="cr-game-online"><i />Available</span>
                    </div>
                    <p className="cr-game-description">{game.description}</p>
                    <div className="cr-game-meta">
                      <span><b>{game.players}</b> playing</span>
                      <span><b>{game.visits}</b> visits</span>
                      <span>{game.genre}</span>
                    </div>
                    <div className="cr-game-row-actions">
                      <a className="cr-game-details-button" href={game.href}>View Game</a>
                      <span>Details before you join</span>
                    </div>
                  </div>
                </article>
              </section>
            ) : (
              <section className="cr-games-empty" aria-live="polite">
                <div className="cr-empty-mark">?</div>
                <h2>No games found</h2>
                <p>Try a different title or creator name.</p>
                <button type="button" onClick={() => { setQuery(""); setSubmittedQuery(""); }}>Clear search</button>
              </section>
            )}

            <div className="cr-games-footer-note">
              <span className="cr-note-icon">i</span>
              <p>Crossroads is the only game in the directory right now. More places to play will appear here.</p>
            </div>
          </main>

          <aside className="cr-games-sidebar">
            <section className="cr-games-side-panel">
              <h2>Browse</h2>
              <button className="cr-games-side-link is-current" type="button"><span>All Games</span><b>1</b></button>
              <button className="cr-games-side-link" type="button" onClick={() => { setQuery("Fighting"); setSubmittedQuery("Fighting"); }}><span>Fighting</span><b>1</b></button>
              <button className="cr-games-side-link" type="button" onClick={() => { setQuery("Classic"); setSubmittedQuery("Classic"); }}><span>Classic</span><b>1</b></button>
            </section>
            <section className="cr-games-side-panel cr-games-community-panel">
              <div className="cr-community-top"><span className="cr-community-stamp">C</span><div><h2>Back at the crossroads</h2><span>CLASSIC • 2006</span></div></div>
              <p>Pick a side, find your people, and meet in the middle.</p>
              <a href={game.href}>See Crossroads <span aria-hidden="true">›</span></a>
            </section>
            <div className="cr-games-side-foot">A little corner of the old internet, rebuilt for friends.</div>
          </aside>
        </div>
      </div>
    </PortalShell>
  );
}
