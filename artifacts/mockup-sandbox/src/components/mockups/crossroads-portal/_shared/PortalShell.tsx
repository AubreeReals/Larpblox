import type { ReactNode } from "react";
import "./PortalShell.css";

export type PortalPrimaryPage = "Home" | "Games" | "More";
export type PortalAccountPage = "Profile" | "Character" | "Friends" | "Settings";

interface PortalShellProps {
  activePrimary?: PortalPrimaryPage;
  activeAccount?: PortalAccountPage;
  username?: string;
  children: ReactNode;
}

const primaryItems: PortalPrimaryPage[] = ["Home", "Games", "More"];
const accountItems: PortalAccountPage[] = [
  "Profile",
  "Character",
  "Friends",
  "Settings",
];

export function PortalShell({
  activePrimary = "Home",
  activeAccount,
  username = "blockbuilder14",
  children,
}: PortalShellProps) {
  return (
    <div className="cr-portal-shell">
      <header className="cr-portal-header">
        <div className="cr-portal-bluebar">
          <div className="cr-portal-bluebar-inner">
            <button className="cr-portal-wordmark" type="button" aria-label="Roblox home">
              <span>ROBLOX</span>
            </button>
            <nav className="cr-portal-primary-nav" aria-label="Main navigation">
              {primaryItems.map((item) => (
                <button
                  className={`cr-portal-primary-link${activePrimary === item ? " is-active" : ""}`}
                  key={item}
                  type="button"
                >
                  {item}
                </button>
              ))}
            </nav>
            <label className="cr-portal-search">
              <span className="cr-sr-only">Search games and players</span>
              <input placeholder="Search games and players" />
              <button type="button" aria-label="Search">⌕</button>
            </label>
            <div className="cr-portal-identity">
              <span className="cr-portal-avatar-dot" aria-hidden="true">B</span>
              <span className="cr-portal-username">{username}</span>
              <button type="button" className="cr-portal-logout">Log out</button>
            </div>
          </div>
        </div>
        <div className="cr-portal-blackbar">
          <nav className="cr-portal-account-nav" aria-label="Account navigation">
            {accountItems.map((item) => (
              <button
                className={`cr-portal-account-link${activeAccount === item ? " is-active" : ""}`}
                key={item}
                type="button"
              >
                {item}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="cr-portal-main">{children}</main>
      <footer className="cr-portal-footer">
        <span><b>ROBLOX</b> Crossroads community</span>
        <span>Classic games, shared again.</span>
      </footer>
    </div>
  );
}
