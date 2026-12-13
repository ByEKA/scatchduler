import { brand } from '@/config/brand';
import { cn } from '@/lib/utils';

// The logo: a 32 px brand tile holding a tiny Gantt chart whose bars and links draw an S, then the
// product name. Three bars cascade like a schedule; a start-to-start link joins the first two on
// the left and a finish-to-finish link the last two on the right. The bars use
// --primary-foreground (white) and the links --logo-link (black), the same in both themes; the tile
// color is --brand-600. The links are drawn first, so they run out from under the bars' ends.
// public/favicon.svg draws the same mark.
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-600 text-primary-foreground">
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-7">
          <g
            className="text-logo-link"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5.5 3H3V8" />
            <path d="M13 8V13H10.5" />
          </g>
          <g fill="currentColor">
            <rect x="5" y="2" width="9" height="2" rx="1" />
            <rect x="2" y="7" width="12" height="2" rx="1" />
            <rect x="2" y="12" width="9" height="2" rx="1" />
          </g>
        </svg>
      </span>
      <span className="text-lg font-bold tracking-[-0.02em]">{brand.name}</span>
    </span>
  );
}
