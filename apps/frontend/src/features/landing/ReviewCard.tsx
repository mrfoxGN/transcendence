import { Quote } from 'lucide-react';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { i18nLabel, i18nText } from '../../shared/i18n/ui';

export function ReviewCard({ role, quote, tone }: { role: string; quote: string; tone?: number }) {
  useLanguage();

  return (
    <figure className="landing-review" data-tone={tone}>
      <Quote className="landing-review-quote" size={22} aria-hidden="true" />
      <blockquote>{i18nLabel(quote)}</blockquote>
      <figcaption>
        {i18nLabel(role)}
        <small>{i18nText('Sample review')}</small>
      </figcaption>
    </figure>
  );
}
