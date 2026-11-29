import { sampleProject } from './sampleData';
import { Check, GitCommitHorizontal, MessageSquare, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';

/** Real text stays responsive and translated instead of being baked into a large image. */
export function HeroWorkflow() {
  useLanguage();
  return (
    <section className="hero-workflow-cards" aria-label={i18nText('Workspace preview')}>
      <article>
        <span className="hero-preview-icon">
          <Check size={20} aria-hidden="true" />
        </span>
        <small>{i18nText('Task detail')}</small>
        <strong>{i18nText('Build login page')}</strong>
        <span>{i18nText('Ready for review')}</span>
      </article>
      <article>
        <span className="hero-preview-icon">
          <MessageSquare size={20} aria-hidden="true" />
        </span>
        <small>{i18nText('Team chat')}</small>
        <strong>{i18nText('Mobile review done.')}</strong>
        <span>{i18nText('Keep the team in the loop.')}</span>
      </article>
      <article>
        <span className="hero-preview-icon">
          <GitCommitHorizontal size={20} aria-hidden="true" />
        </span>
        <small>{i18nText('Recent commits')}</small>
        <strong>{i18nText('Review the latest changes.')}</strong>
        <span>{i18nText('Code and context, together.')}</span>
      </article>
    </section>
  );
}

/** A visitor controls this short example; no autoplay, synthetic cursor, or fixed empty board. */
export function CompactBoardDemo() {
  useLanguage();
  const [stage, setStage] = useState(0);
  const labels = [i18nText('Ready'), i18nText('In progress'), i18nText('Done')];
  return (
    <div className="landing-board-demo">
      <div className="landing-demo-header">
        <strong>{i18nText('Board')}</strong>
        <small>{i18nText('Sample data')}</small>
      </div>
      <div className="landing-demo-columns">
        {labels.map((label, index) => (
          <section key={index} data-active={stage === index}>
            <h3>
              {label}
              <span>{stage === index ? 1 : 0}</span>
            </h3>
            {stage === index && (
              <article className="landing-demo-task">
                <small>{sampleProject.taskId}</small>
                <strong>{i18nText('Build login page')}</strong>
                <span>{i18nText('Review at mobile widths')}</span>
                <span className="landing-demo-owner">
                  <i aria-hidden="true">AM</i>
                  {i18nText('Alex Morgan')}
                </span>
              </article>
            )}
          </section>
        ))}
      </div>
      <div className="landing-demo-action">
        <p role="status" aria-live="polite" aria-atomic="true">
          {i18nText('Task stage: {stage}', { stage: labels[stage] })}
        </p>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setStage((stage + 1) % labels.length)}
        >
          {stage === 2
            ? i18nText('Restart example')
            : i18nText('Move to {stage}', { stage: labels[stage + 1] })}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
