import { Button } from '../../shared/ui';
import { i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { documentPageSize } from './workspace-api';
import './workspace-controls.css';
import './workspace-list.css';

// These names are retained for existing pages; new code imports shared/ui directly.
export { ActionMenu, AvatarGroup, Dialog as Drawer, LoadingPanel } from '../../shared/ui';

export function DocumentPagination({
  page,
  count,
  onPage,
  disabled = false,
}: {
  page: number;
  count?: number;
  onPage: (page: number) => void;
  disabled?: boolean;
}) {
  useLanguage();

  const hasNext = (count ?? 0) > documentPageSize;

  if (page === 1 && !hasNext) return null;

  return (
    <nav className="wu-document-pagination" aria-label={i18nText('Document pages')}>
      <Button
        variant="secondary"
        type="button"
        disabled={disabled || page === 1}
        onClick={() => onPage(page - 1)}
      >
        {i18nText('Previous')}{' '}
      </Button>
      <span aria-live="polite">
        {i18nText('Page')} {page}
      </span>
      <Button
        variant="secondary"
        type="button"
        disabled={disabled || !hasNext}
        onClick={() => onPage(page + 1)}
      >
        {i18nText('Next')}{' '}
      </Button>
    </nav>
  );
}
