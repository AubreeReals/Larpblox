import './LoadingScreen.css';

/**
 * Game loading screen modelled on Roblox's 2017 loader: flat grey background and a
 * blue spinner in the middle, with the place name in the lower-left corner.
 */
export default function LoadingScreen({ title, subtitle = 'Larpblox', message = 'Loading…' }: { title: string; subtitle?: string; message?: string }) {
  return (
    <div className="larp-loading" role="status" aria-live="polite" data-testid="status-map-loading">
      <div className="larp-loading__spinner" aria-hidden="true">
        <span /><span /><span /><span />
      </div>
      <div className="larp-loading__place">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
      <div className="larp-loading__message">{message}</div>
    </div>
  );
}
