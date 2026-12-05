import { LARP_MEDALS, OCTAGON_FRAME, SHIELD_FRAME } from './larpBadgeArt';

const INK = '#1b2024';

/** True when a polygon medal exists for this badge id (Crossroads and Rocket Arena badges). */
export const hasLarpBadgeIcon = (id: string) => id in LARP_MEDALS;

/**
 * One Crossroads or Rocket Arena badge medal as a standalone SVG, in the same low-poly style as the SFOTH medals.
 * It reuses the `sfoth-badge-icon` class so it picks up the same sizes everywhere badges are shown.
 */
export function LarpBadgeIcon({ id, className = 'sfoth-badge-icon' }: { id: string; className?: string }) {
  const medal = LARP_MEDALS[id];
  if (!medal) return null;
  const frame = medal.frame === 'shield' ? SHIELD_FRAME : OCTAGON_FRAME;
  return <svg className={className} viewBox="0 0 96 96" role="img" aria-label={id.replace(/-/g, ' ')}>
    <polygon points={frame.outer} fill={medal.base} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
    <polygon points={frame.top} fill="#fff" opacity=".2" />
    <polygon points={frame.bottom} fill="#000" opacity=".22" />
    <polygon points={frame.inner} fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.4" />
    {medal.shapes.map((shape, index) => <polygon key={index} points={shape.points} fill={shape.fill} opacity={shape.opacity} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />)}
  </svg>;
}
