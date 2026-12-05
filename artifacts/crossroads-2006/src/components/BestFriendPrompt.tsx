import { useState } from 'react';
import type { SocialOverview } from '@/lib/social';
import './BestFriendPrompt.css';

/** Shown on sign-in (and whenever one arrives) for each pending best friend request. */
export default function BestFriendPrompt({ requests, onRespond }: {
  requests: SocialOverview['incomingBestFriendRequests'];
  onRespond: (id: number, accept: boolean) => Promise<void>;
}) {
  const [dismissed, setDismissed] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const current = requests.find((request) => !dismissed.includes(request.id));
  if (!current) return null;
  const answer = async (accept: boolean) => {
    setBusy(true); setError('');
    try { await onRespond(current.id, accept); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not answer the request.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="bf-prompt" role="dialog" aria-modal="true" aria-labelledby="bf-prompt-title">
      <div className="bf-prompt__window">
        <div className="bf-prompt__title" id="bf-prompt-title">Best Friend Request</div>
        <div className="bf-prompt__body">
          <svg className="bf-prompt__icon" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="11" cy="10" r="5" fill="#0d69ac" /><path d="M2 27c0-6 4-9 9-9s9 3 9 9z" fill="#0d69ac" />
            <circle cx="22" cy="12" r="4.4" fill="#f5cd30" stroke="#8a6d0a" strokeWidth="1" /><path d="M13 28c0-5.4 3.6-8 9-8s9 2.6 9 8z" fill="#f5cd30" stroke="#8a6d0a" strokeWidth="1" />
          </svg>
          <p><strong>{current.displayName}</strong> <span>(@{current.username})</span> wants to be your best friend.</p>
        </div>
        {error && <p className="bf-prompt__error" role="alert">{error}</p>}
        <div className="bf-prompt__actions">
          <button type="button" className="bf-prompt__accept" disabled={busy} onClick={() => void answer(true)}>Accept</button>
          <button type="button" disabled={busy} onClick={() => void answer(false)}>Decline</button>
          <button type="button" disabled={busy} onClick={() => setDismissed((list) => [...list, current.id])}>Later</button>
        </div>
      </div>
    </div>
  );
}
