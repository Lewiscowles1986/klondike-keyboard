import { cn } from '@/lib/utils';

/**
 * A panel on a menu screen.
 *
 * The screens share one visual language: a dark card outlined in dim cyan,
 * lifted off the felt, with a gold heading. Keeping that in one component means
 * a new section cannot arrive with its own idea of what a section looks like.
 */
export function Panel({
  title,
  description,
  children,
  className,
  actions,
  id,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
  /** Buttons that belong in the heading row, e.g. "Clear all". */
  actions?: React.ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        'rounded-xl border border-neon-cyan/20 bg-[hsl(var(--popover))]/85 p-3 shadow-lg backdrop-blur sm:p-4',
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-gold text-sm font-black tracking-widest uppercase">{title}</h2>
          {description && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-1">{actions}</div>}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}
