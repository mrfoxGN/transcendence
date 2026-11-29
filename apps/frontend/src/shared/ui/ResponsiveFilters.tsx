import { useEffect, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useMediaQuery } from '../useMediaQuery';
import { i18nText } from '../i18n/ui';
import { Dialog } from './Dialog';
import { Button } from './Button';

/** Keep search in the page; secondary controls share one accessible mobile drawer. */
export function ResponsiveFilters({
  children,
  activeCount = 0,
}: {
  children: ReactNode;
  activeCount?: number;
}) {
  const compact = useMediaQuery('(max-width:680px)');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!compact) setOpen(false);
  }, [compact]);
  if (!compact) return <div className="wu-responsive-filter-content">{children}</div>;
  return (
    <div className="wu-responsive-filters">
      <Button
        type="button"
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        {i18nText('Filters and sorting')}
        {activeCount > 0 && <span className="wu-filter-count">{activeCount}</span>}
      </Button>
      {open && (
        <Dialog
          title={i18nText('Filters and sorting')}
          onClose={() => setOpen(false)}
          className="wu-filter-drawer"
        >
          <div className="wu-mobile-filter-fields">{children}</div>
          <Button type="button" variant="primary" onClick={() => setOpen(false)}>
            {i18nText('Done')}
          </Button>
        </Dialog>
      )}
    </div>
  );
}
