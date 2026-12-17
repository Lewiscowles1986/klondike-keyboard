import type { Card } from '@/lib/cards';
import { cn, isRedSuitCard } from '@/lib/utils';

/** A card drawn from type and CSS, legible at phone size and free to load (D22). */

const FACE_LETTERS = new Set(['J', 'Q', 'K']);

export type PlayingCardProps = {
  card: Card;
  selected?: boolean;
  /** Wraps the card in a click target; omit for a card that cannot be used. */
  onClick?: () => void;
  onDoubleClick?: () => void;
  className?: string;
  /** Inline positioning, used by the fanned tableau columns. */
  style?: React.CSSProperties;
};

export function PlayingCard({
  card,
  selected = false,
  onClick,
  onDoubleClick,
  className,
  style,
}: PlayingCardProps) {
  const red = isRedSuitCard(card.suit);
  const face = FACE_LETTERS.has(card.rank);

  return (
    <div
      data-testid={card.faceUp ? 'card' : 'card-back'}
      // The card's identity as data, `A♣`, since the visible rank is printed three times (D21).
      data-card={card.faceUp ? `${card.rank}${card.suit}` : undefined}
      data-selected={selected ? 'true' : undefined}
      aria-label={card.faceUp ? `${card.rank} of ${suitName(card.suit)}` : 'Face-down card'}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      style={style}
      className={cn(
        'card-face relative select-none',
        card.faceUp ? 'card-face-up' : 'card-face-down',
        selected && 'card-selected',
        onClick && 'cursor-pointer',
        className
      )}
    >
      {card.faceUp && (
        <>
          <span
            className={cn(
              'absolute left-[0.18em] top-[0.1em] flex flex-col items-center font-bold leading-none',
              red ? 'text-[#c62845]' : 'text-[#1b2430]'
            )}
            style={{ fontSize: 'calc(var(--card-width) * 0.30)' }}
          >
            <span>{card.rank}</span>
            <span style={{ fontSize: 'calc(var(--card-width) * 0.24)' }}>{card.suit}</span>
          </span>

          <span
            className={cn(
              'absolute bottom-[0.1em] right-[0.18em] flex rotate-180 flex-col items-center font-bold leading-none',
              red ? 'text-[#c62845]' : 'text-[#1b2430]'
            )}
            style={{ fontSize: 'calc(var(--card-width) * 0.30)' }}
            aria-hidden="true"
          >
            <span>{card.rank}</span>
            <span style={{ fontSize: 'calc(var(--card-width) * 0.24)' }}>{card.suit}</span>
          </span>

          <span
            className={cn(
              'font-semibold leading-none',
              red ? 'text-[#d3314f]/85' : 'text-[#20303f]/80'
            )}
            style={{
              fontSize: face
                ? 'calc(var(--card-width) * 0.52)'
                : 'calc(var(--card-width) * 0.46)',
            }}
            aria-hidden="true"
          >
            {face ? card.rank : card.suit}
          </span>
        </>
      )}
    </div>
  );
}

/** The suit's name, for a screen reader reading the card aloud. */
export function suitName(suit: string): string {
  switch (suit) {
    case '♠':
      return 'spades';
    case '♥':
      return 'hearts';
    case '♦':
      return 'diamonds';
    case '♣':
      return 'clubs';
    default:
      return suit;
  }
}
