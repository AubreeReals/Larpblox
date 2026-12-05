/** Relationship badge shown beside names: one person = friend, two people = best friend. */
export default function RelationshipIcon({ kind }: { kind: 'friend' | 'best-friend' }) {
  return kind === 'best-friend' ? (
    <svg className="legacy-relation legacy-relation--best" viewBox="0 0 22 14" role="img" aria-label="Best friend"><title>Best friend</title>
      <circle cx="6" cy="4" r="2.7" fill="#f5cd30" stroke="#7a5d00" strokeWidth=".8" /><path d="M1 13c0-3.6 2.2-5.2 5-5.2s5 1.6 5 5.2z" fill="#f5cd30" stroke="#7a5d00" strokeWidth=".8" />
      <circle cx="15.5" cy="4.4" r="2.7" fill="#ffe27a" stroke="#7a5d00" strokeWidth=".8" /><path d="M10.5 13c0-3.6 2.2-5.2 5-5.2s5 1.6 5 5.2z" fill="#ffe27a" stroke="#7a5d00" strokeWidth=".8" />
    </svg>
  ) : (
    <svg className="legacy-relation legacy-relation--friend" viewBox="0 0 14 14" role="img" aria-label="Friend"><title>Friend</title>
      <circle cx="7" cy="4" r="2.9" fill="#4aa3e8" stroke="#0b4a7a" strokeWidth=".8" /><path d="M1.5 13.2c0-3.8 2.4-5.4 5.5-5.4s5.5 1.6 5.5 5.4z" fill="#4aa3e8" stroke="#0b4a7a" strokeWidth=".8" />
    </svg>
  );
}
