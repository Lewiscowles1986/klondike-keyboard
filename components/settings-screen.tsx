'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/panel';
import { KEY_REFERENCE, POINTER_REFERENCE } from '@/lib/input/key-reference';
import type { SolitaireGame } from '@/lib/game/use-solitaire-game';

/**
 * Settings, and the reference that used to live under the board.
 *
 * Keeping the key list off the play screen is what gives a phone a full-height
 * table. It is not lost: the same list is here, with room to explain the rules
 * rather than just naming the keys.
 */
export function SettingsScreen({ game }: { game: SolitaireGame }) {
  const [copied, setCopied] = useState(false);

  const shareUrl = (() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.search = `?resumeSeed=${game.seed}`;
    url.hash = '#/';
    return url.toString();
  })();

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be denied; the link is shown as text either way.
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3 px-2 pb-4 sm:px-4">
      <header className="pt-2 sm:pt-0">
        <h1
          className="text-gold text-xl font-black tracking-widest uppercase"
          style={{ textShadow: '0 0 18px hsl(var(--neon-gold) / 0.45)' }}
        >
          Settings
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Controls, the deal you are on, and how the app behaves offline.
        </p>
      </header>

      <Panel title="Keyboard" description="Every action is a single key press. Holding a key does not repeat it.">
        <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
          {KEY_REFERENCE.map((row) => (
            <div key={row.keys} className="contents">
              <dt className="font-mono font-bold whitespace-nowrap text-neon-cyan">{row.keys}</dt>
              <dd className="text-muted-foreground">{row.description}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[0.68rem] leading-relaxed text-muted-foreground">
          Keys the game acts on have their browser default suppressed, so Space and the arrow
          keys cannot scroll the page out from under the table, and a future binding cannot be
          swallowed by the operating system. Shortcuts with Ctrl, ⌘ or Alt are left alone, as
          is anything typed into a field.
        </p>
      </Panel>

      <Panel title="Touch" description="The same rules, driven by taps.">
        <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
          {POINTER_REFERENCE.map((row) => (
            <div key={row.keys} className="contents">
              <dt className="font-bold whitespace-nowrap text-neon-cyan">{row.keys}</dt>
              <dd className="text-muted-foreground">{row.description}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel
        title="This deal"
        description="Every deal comes from a seed, so a link is enough to share a game or come back to it."
      >
        <p className="font-mono text-xs break-all text-muted-foreground" data-testid="deal-seed">
          {shareUrl}
        </p>
        <div className="mt-2 flex flex-wrap gap-1">
          <Button
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={copyShareUrl}
            data-testid="copy-deal"
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => game.newGame('1-card')}
          >
            New 1-card deal
          </Button>
          <Button
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => game.newGame('3-card')}
          >
            New 3-card deal
          </Button>
        </div>
      </Panel>

      <Panel
        title="Offline and your data"
        description="Everything is kept in this browser. There is no account and no server."
      >
        <ul className="space-y-1 text-xs text-muted-foreground">
          <li>
            The game installs to a home screen and plays with no network once it has loaded
            once.
          </li>
          <li>Controller mappings are saved per pad, in this browser only.</li>
          <li>Nothing is sent anywhere; the seed in a shared link is the only way a deal travels.</li>
        </ul>
      </Panel>
    </div>
  );
}
