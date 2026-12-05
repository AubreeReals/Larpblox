import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { PortalShell } from "./_shared/PortalShell";
import "./SettingsPage.css";

type Theme = "light" | "dark";

const pronounOptions = [
  "He / him",
  "She / her",
  "They / them",
  "Prefer not to say",
];

export function SettingsPage() {
  const [pronouns, setPronouns] = useState("They / them");
  const [theme, setTheme] = useState<Theme>("light");
  const [saveMessage, setSaveMessage] = useState("Your settings are up to date.");
  const [soundName, setSoundName] = useState("");
  const [soundDuration, setSoundDuration] = useState<number | null>(null);
  const [soundUrl, setSoundUrl] = useState("");
  const [soundMessage, setSoundMessage] = useState("MP3, WAV, or OGG audio under 4 seconds.");
  const [soundError, setSoundError] = useState(false);
  const [soundSuccess, setSoundSuccess] = useState(false);
  const [isCheckingSound, setIsCheckingSound] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem("crossroads-settings-theme");
      const savedPronouns = window.localStorage.getItem("crossroads-settings-pronouns");
      if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);
      if (savedPronouns && [...pronounOptions, "Custom"].includes(savedPronouns)) {
        setPronouns(savedPronouns);
      }
    } catch {
      // Keep the page usable when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    return () => {
      if (soundUrl) URL.revokeObjectURL(soundUrl);
    };
  }, [soundUrl]);

  const updatePronouns = (value: string) => {
    setPronouns(value);
    setSaveMessage("Unsaved changes");
  };

  const updateTheme = (value: Theme) => {
    setTheme(value);
    setSaveMessage("Unsaved changes");
  };

  const inspectAudio = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setSoundError(false);
    setSoundSuccess(false);
    setSoundName("");
    setSoundDuration(null);
    setIsCheckingSound(false);

    if (!file.type.startsWith("audio/")) {
      setSoundMessage("That file is not audio. Choose an audio file to continue.");
      setSoundError(true);
      return;
    }

    const candidateUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.src = candidateUrl;
    setIsCheckingSound(true);
    setSoundMessage("Checking audio length…");

    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      setIsCheckingSound(false);
      if (!Number.isFinite(duration)) {
        URL.revokeObjectURL(candidateUrl);
        setSoundMessage("The audio length could not be read. Try another file.");
        setSoundError(true);
        return;
      }
      if (duration >= 4) {
        URL.revokeObjectURL(candidateUrl);
        setSoundMessage(`This clip is ${duration.toFixed(1)} seconds. It must be shorter than 4 seconds.`);
        setSoundError(true);
        return;
      }
      setSoundName(file.name);
      setSoundDuration(duration);
      setSoundUrl(candidateUrl);
      setSoundMessage(`${duration.toFixed(1)} seconds · ready to use as your death sound.`);
      setSoundSuccess(true);
      setSaveMessage("Unsaved changes");
    };

    audio.onerror = () => {
      URL.revokeObjectURL(candidateUrl);
      setIsCheckingSound(false);
      setSoundMessage("This audio could not be opened. Try another file.");
      setSoundError(true);
    };
  };

  const removeSound = () => {
    if (soundUrl) URL.revokeObjectURL(soundUrl);
    setSoundUrl("");
    setSoundName("");
    setSoundDuration(null);
    setSoundMessage("MP3, WAV, or OGG audio under 4 seconds.");
    setSoundError(false);
    setSoundSuccess(false);
    setSaveMessage("Unsaved changes");
  };

  const saveSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      window.localStorage.setItem("crossroads-settings-theme", theme);
      window.localStorage.setItem("crossroads-settings-pronouns", pronouns);
      setSaveMessage("Settings saved on this browser.");
    } catch {
      setSaveMessage("Settings are selected, but browser storage is unavailable.");
    }
  };

  return (
    <PortalShell activeAccount="Settings" username="blockbuilder14">
      <div className="cr-settings-page" data-theme={theme}>
        <div className="settings-content">
          <div className="settings-breadcrumb">
            <a href="#account">Account</a><span aria-hidden="true">›</span><span>Settings</span>
          </div>
          <div className="settings-heading">
            <div>
              <h1>Account Settings</h1>
              <p>Set up your Crossroads account the way you like it.</p>
            </div>
            <span className="settings-account-label">SIGNED IN AS blockbuilder14</span>
          </div>

          <div className="settings-layout">
            <nav className="settings-side-nav" aria-label="Settings sections">
              <div className="settings-side-title">My Settings</div>
              <ul>
                <li><button type="button" className="active" aria-current="page">Personal</button></li>
                <li><button type="button" onClick={() => document.getElementById("privacy-note")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Privacy</button></li>
                <li><button type="button" onClick={() => document.getElementById("audio-preferences")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Gameplay</button></li>
                <li><button type="button" onClick={() => document.getElementById("appearance-preferences")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Appearance</button></li>
              </ul>
              <p className="settings-side-note">Your account. Your settings. Changes are saved only when you press Save.</p>
            </nav>

            <section className="settings-panel" aria-labelledby="personal-settings-title">
              <div className="settings-panel-heading">
                <h2 id="personal-settings-title">Personal preferences</h2>
                <span>Last updated just now</span>
              </div>
              <form className="settings-form" onSubmit={saveSettings}>
                <section className="settings-section" id="privacy-note">
                  <div className="settings-section-title">
                    <h3>Pronouns</h3>
                    <small>Shown on your profile</small>
                  </div>
                  <p className="settings-description">Choose how friends should refer to you. This is optional.</p>
                  <div className="pronoun-list" role="radiogroup" aria-label="Pronouns">
                    {pronounOptions.map((option) => (
                      <label className={`pronoun-choice${pronouns === option ? " selected" : ""}`} key={option}>
                        <input
                          type="radio"
                          name="pronouns"
                          value={option}
                          checked={pronouns === option}
                          onChange={() => updatePronouns(option)}
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                </section>

                <section className="settings-section" id="appearance-preferences">
                  <div className="settings-section-title">
                    <h3>Site theme</h3>
                    <small>Just for you</small>
                  </div>
                  <p className="settings-description">Pick the look you want when you visit the Crossroads community.</p>
                  <div className="theme-options" role="group" aria-label="Site theme">
                    <button type="button" className={`theme-option${theme === "light" ? " selected" : ""}`} onClick={() => updateTheme("light")} aria-pressed={theme === "light"}>
                      <span className="theme-symbol sun" aria-hidden="true" /> Light
                    </button>
                    <button type="button" className={`theme-option${theme === "dark" ? " selected" : ""}`} onClick={() => updateTheme("dark")} aria-pressed={theme === "dark"}>
                      <span className="theme-symbol moon" aria-hidden="true" /> Dark
                    </button>
                  </div>
                </section>

                <section className="settings-section" id="audio-preferences">
                  <div className="settings-section-title">
                    <h3>Death sound</h3>
                    <small>Classic arena sound</small>
                  </div>
                  <p className="settings-description">Choose a short sound to play when your character is knocked out. Keep it quick.</p>
                  <div className="audio-drop">
                    <span className="audio-file-mark" aria-hidden="true">AUDIO</span>
                    <div className="audio-drop-copy">
                      <strong>{soundName || "Add your own death sound"}</strong>
                      <span>{soundMessage}</span>
                    </div>
                    {soundName ? (
                      <button type="button" className="settings-button secondary" onClick={removeSound}>Remove</button>
                    ) : (
                      <>
                        <input ref={fileInputRef} className="settings-file-input" type="file" accept="audio/*" onChange={inspectAudio} aria-label="Choose an audio death sound" />
                        <button type="button" className="settings-button" onClick={() => fileInputRef.current?.click()} disabled={isCheckingSound}>
                          {isCheckingSound ? "Checking…" : "Choose file"}
                        </button>
                      </>
                    )}
                  </div>
                  {soundUrl && (
                    <audio className="audio-preview" controls src={soundUrl} aria-label={`Preview ${soundName}`} />
                  )}
                  <p className={`audio-validation${soundError ? " is-error" : soundSuccess ? " is-success" : ""}`} role="status">
                    <i aria-hidden="true" />{soundDuration !== null && soundSuccess ? `${soundDuration.toFixed(1)} sec · ` : ""}{soundError ? soundMessage : soundSuccess ? "Audio checked and ready." : "Audio files only, under 4 seconds. Your file stays on this device."}
                  </p>
                </section>

                <div className="settings-save-row">
                  <span className={`settings-save-status${saveMessage.includes("saved") ? " is-saved" : ""}`} aria-live="polite">{saveMessage}</span>
                  <button type="submit" className="settings-button">Save changes</button>
                </div>
              </form>
            </section>

            <aside className="settings-aside">
              <section className="settings-aside-box">
                <div className="settings-aside-head">Your account</div>
                <div className="account-mini">
                  <img src="/__mockup/images/crossroads-icon.png" alt="Blockbuilder14 avatar" />
                  <div><strong>blockbuilder14</strong><span>Member since 2014</span></div>
                </div>
                <p className="settings-aside-copy">Your public profile is where friends see your name, character, and the things you enjoy.</p>
                <a className="aside-link" href="#profile">View your profile ›</a>
              </section>
              <section className="settings-aside-box">
                <div className="settings-aside-head">Back in the arena</div>
                <div className="recent-game">
                  <img src="/__mockup/images/crossroads-thumbnail.png" alt="Crossroads arena map" />
                  <div><a href="#crossroads">Crossroads</a><span>Classic arena · Ready to play</span></div>
                </div>
                <a className="aside-link" href="#game">Return to the game ›</a>
              </section>
              <section className="settings-aside-box">
                <div className="settings-aside-head">A quick note</div>
                <p className="settings-aside-copy">Your pronouns are optional and visible to other players on your profile. Sound files are checked before they can be used.</p>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
