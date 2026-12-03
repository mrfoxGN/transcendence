import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '../../shared/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { i18nText } from '../../shared/i18n/ui';
import { useMotionPaused } from './motion-preference';
import { ReviewCard } from './ReviewCard';

type Review = { role: string; quote: string; tone: number };

/** Native horizontal scrolling: no autoplay, duplicate cards, or fixed content height. */
export function ReviewCarousel({ reviews }: { reviews: Review[] }) {
  const { language } = useLanguage();
  const paused = useMotionPaused();
  const rail = useRef<HTMLDivElement>(null);
  const railId = 'review-carousel-' + useId();
  const [position, setPosition] = useState({ index: 0, visible: 1, atStart: true, atEnd: false });

  useLayoutEffect(() => {
    const element = rail.current;

    if (!element) return;

    let timer: number | undefined;

    const measure = () => {
      if (!element.clientWidth) return;

      const cards = [...element.querySelectorAll<HTMLElement>('.landing-review')];

      if (!cards.length) return;

      const style = getComputedStyle(element);
      const gap = parseFloat(style.columnGap) || 0;
      const step = cards[0].offsetWidth + gap;
      const contentWidth =
        element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const visible = Math.max(1, Math.round((contentWidth + gap) / step));
      const atEnd = element.scrollWidth - element.clientWidth - element.scrollLeft < 2;
      const maxStart = Math.max(0, reviews.length - visible);
      const index = atEnd
        ? maxStart
        : Math.max(0, Math.min(maxStart, Math.round(element.scrollLeft / step)));
      const next = { index, visible, atStart: element.scrollLeft < 2, atEnd };

      setPosition((previous) =>
        previous.index === next.index &&
        previous.visible === next.visible &&
        previous.atStart === next.atStart &&
        previous.atEnd === next.atEnd
          ? previous
          : next,
      );
    };

    // Announce the settled position rather than every intermediate smooth-scroll frame.
    const onScroll = () => {
      clearTimeout(timer);
      timer = window.setTimeout(measure, 140);
    };

    const observer = new ResizeObserver(measure);

    observer.observe(element);

    if (element.firstElementChild) observer.observe(element.firstElementChild);

    element.addEventListener('scroll', onScroll, { passive: true });
    measure();

    return () => {
      clearTimeout(timer);
      observer.disconnect();
      element.removeEventListener('scroll', onScroll);
    };
  }, [reviews.length, language]);

  function goTo(index: number) {
    const element = rail.current;

    if (!element) return;

    const cards = [...element.querySelectorAll<HTMLElement>('.landing-review')];
    const target = Math.max(0, Math.min(reviews.length - position.visible, index));

    element.scrollTo({
      left: cards[target].offsetLeft - cards[0].offsetLeft,
      behavior: paused ? 'auto' : 'smooth',
    });
  }

  return (
    <div className="landing-review-carousel">
      <div className="landing-review-carousel-edges">
        <div
          ref={rail}
          id={railId}
          className="landing-review-carousel-rail"
          role="region"
          aria-label={i18nText('Sample testimonials')}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;

            const target =
              event.key === 'ArrowRight'
                ? position.index + position.visible
                : event.key === 'ArrowLeft'
                  ? position.index - position.visible
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? reviews.length - position.visible
                      : undefined;

            if (target !== undefined) {
              event.preventDefault();
              goTo(target);
            }
          }}
        >
          {reviews.map((review) => (
            <ReviewCard key={review.role} {...review} />
          ))}
        </div>
      </div>
      <div className="landing-review-carousel-controls">
        <IconButton
          aria-label={i18nText('Previous review')}
          aria-controls={railId}
          disabled={position.atStart}
          onClick={() => goTo(position.index - position.visible)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </IconButton>
        <span aria-live="polite" aria-atomic="true">
          {position.visible === 1
            ? i18nText('Review {current} of {total}', {
                current: position.index + 1,
                total: reviews.length,
              })
            : i18nText('Reviews {first}–{last} of {total}', {
                first: position.index + 1,
                last: Math.min(reviews.length, position.index + position.visible),
                total: reviews.length,
              })}
        </span>
        <IconButton
          aria-label={i18nText('Next review')}
          aria-controls={railId}
          disabled={position.atEnd}
          onClick={() => goTo(position.index + position.visible)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </IconButton>
      </div>
      <div className="landing-review-carousel-dots" aria-hidden="true">
        {reviews.map((review, index) => (
          <span
            key={review.role}
            data-active={index >= position.index && index < position.index + position.visible}
          />
        ))}
      </div>
    </div>
  );
}
