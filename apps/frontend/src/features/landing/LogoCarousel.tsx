import { i18nLabel, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import './logo-carousel.css';

const logos = [
  ['github', 'GitHub'],
  ['gitlab', 'GitLab'],
  ['vercel', 'Vercel'],
  ['amazon', 'Amazon'],
  ['mongodb', 'MongoDB'],
  ['docker', 'Docker'],
  ['figma', 'Figma'],
  ['postgresql', 'PostgreSQL'],
  ['redis', 'Redis'],
  ['kubernetes', 'Kubernetes'],
];

export function LogoCarousel() {
  useLanguage();

  return (
    <section className="logo-carousel section-wrap" aria-label={i18nText('Tools developers use')}>
      <p className="logo-carousel-caption">{i18nText('Tools developers use')}</p>
      <div className="logo-carousel-window">
        <div className="logo-carousel-track">
          {[false, true].map((duplicate) => (
            <ul
              className="logo-carousel-group"
              key={String(duplicate)}
              aria-hidden={duplicate || undefined}
            >
              {logos.map(([slug, label]) => (
                <li key={slug}>
                  <img src={`/integration-logos/${slug}.svg`} width="22" height="22" alt="" />
                  <span>{i18nLabel(label)}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
