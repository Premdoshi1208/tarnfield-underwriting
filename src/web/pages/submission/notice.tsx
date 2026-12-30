import type { ComponentProps } from 'react';
import { Callout } from '../../ui/feedback';

/** A callout that offers something to do. The buttons stand beside the text, or below it where the pane is narrow. */
export function Notice({ title, children, actions, ...callout }: Pick<ComponentProps<typeof Callout>, 'tone' | 'role' | 'title' | 'children' | 'actions'>) {
  return (
    <Callout {...callout}>
      <div className="@container">
        <div className="items-center justify-between gap-4 @md:flex">
          <div className="min-w-0">
            {title ? <p className="font-medium text-ink">{title}</p> : null}
            <div className={title ? 'mt-0.5' : undefined}>{children}</div>
          </div>
          {actions ? <div className="mt-2 flex shrink-0 flex-wrap gap-1.5 @md:mt-0">{actions}</div> : null}
        </div>
      </div>
    </Callout>
  );
}
