import { SCREEN_LABELS, SCREENS, type Screen } from '@/src/use-screen';
import { cn } from '@/lib/utils';

/**
 * Where you are and how to leave.
 *
 * Two layouts, one component. On a phone the bar sits at the bottom, inside
 * the thumb's reach, and only shows an icon and a label; on a wider screen it
 * is a row of tabs at the top. Neither is a replacement for the other: the
 * bottom placement is what makes the menu usable one-handed, and the top row
 * is what makes a desktop layout look like an application rather than a
 * phone app in a letterbox.
 */

const ICONS: Record<Screen, string> = {
  play: '♠',
  controllers: '🎮',
  settings: '⚙',
};

export type ScreenNavProps = {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  /**
   * The pad's cursor is on a screen-changing action, so the bar can say so.
   * A controller cannot press a tab, so this is how it navigates.
   */
  padHint?: 'menu' | 'controllers' | null;
};

export function ScreenNav({ screen, onNavigate, padHint }: ScreenNavProps) {
  return (
    <>
      {/* Desktop: a slim top bar with the wordmark and tabs. */}
      <nav
        className="landscape-tight hidden w-full items-center justify-between gap-4 px-4 pt-3 pb-2 sm:flex"
        aria-label="Screens"
        data-testid="nav-desktop"
      >
        <div className="landscape-compact">
          <Wordmark />
        </div>
        <div className="flex items-center gap-1 rounded-full border border-neon-cyan/25 bg-felt-dark/60 p-1 backdrop-blur">
          {SCREENS.map((candidate) => {
            const active = candidate === screen;
            return (
              <button
                key={candidate}
                type="button"
                onClick={() => onNavigate(candidate)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-full px-4 py-1.5 text-sm font-semibold transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan',
                  active
                    ? 'bg-primary/15 text-neon-cyan shadow-[0_0_18px_-4px_hsl(var(--neon-cyan)/0.7)]'
                    : 'text-muted-foreground hover:text-foreground',
                  padHint === 'controllers' && candidate === 'controllers' && 'pile-focused'
                )}
                data-testid={`nav-desktop-${candidate}`}
              >
                {SCREEN_LABELS[candidate]}
              </button>
            );
          })}
        </div>
      </nav>

      {/*
        Mobile: a bottom bar, so the menu is reachable with a thumb and clears
        the home indicator. It is fixed rather than in flow so the board can use
        the whole viewport height.
      */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-neon-cyan/20 bg-felt-dark/95 backdrop-blur sm:hidden"
        aria-label="Screens"
        data-testid="nav-mobile"
      >
        <div className="pb-safe mx-auto flex max-w-md items-stretch justify-around">
          {SCREENS.map((candidate) => {
            const active = candidate === screen;
            return (
              <button
                key={candidate}
                type="button"
                onClick={() => onNavigate(candidate)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-1 flex-col items-center gap-0.5 px-2 pt-2 pb-1 text-[0.7rem] font-semibold uppercase tracking-wide transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan',
                  active ? 'text-neon-cyan' : 'text-muted-foreground',
                  padHint === 'menu' && 'text-neon-gold'
                )}
                data-testid={`nav-mobile-${candidate}`}
              >
                <span aria-hidden="true" className="text-base leading-none">
                  {ICONS[candidate]}
                </span>
                {SCREEN_LABELS[candidate]}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

/**
 * The wordmark from the artwork: two stacked words, cyan over gold, with a
 * suit in place of each `O`.
 *
 * Drawn with text and a glyph rather than the PNG so it stays sharp at every
 * size and costs nothing to download.
 */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn('select-none leading-none', compact ? 'text-lg' : 'text-xl')}>
      <p
        className="font-black tracking-[0.18em] text-neon-cyan uppercase"
        style={{ textShadow: '0 0 16px hsl(var(--neon-cyan) / 0.55)' }}
      >
        Klond<span aria-hidden="true">♠</span>nlike
      </p>
      <p
        className="text-gold font-black tracking-[0.22em] uppercase"
        style={{ textShadow: '0 0 16px hsl(var(--neon-gold) / 0.45)' }}
      >
        Keyb<span aria-hidden="true">♣</span>ard
      </p>
    </div>
  );
}
