import { i18nLabel } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { Fragment, type CSSProperties } from 'react';

// GodUI Text Animate's staggered word entrance on a native heading element.
export function AnimatedHeading({
  as: Heading,
  id,
  lines,
}: {
  as: 'h1' | 'h3';
  id?: string;
  lines: string[];
}) {
  useLanguage();

  const translatedLines = lines.map((line) => i18nLabel(line));
  let index = 0;

  return (
    <Heading id={id} className="animated-heading">
      <span className="sr-only">{translatedLines.join(' ')}</span>
      <span aria-hidden="true">
        {translatedLines.map((line, lineIndex) => (
          <span key={line} className="animated-heading-line">
            {line.split(' ').map((word, wordIndex) => (
              <Fragment key={wordIndex}>
                {wordIndex > 0 && ' '}
                <span
                  className="animated-heading-word"
                  style={{ '--word-index': index++ } as CSSProperties}
                >
                  {word}
                </span>
              </Fragment>
            ))}
            {lineIndex < translatedLines.length - 1 && <br />}
          </span>
        ))}
      </span>
    </Heading>
  );
}
