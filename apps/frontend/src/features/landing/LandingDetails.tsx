import { i18nLabel, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { useInView, useReducedMotion } from 'framer-motion';
import { FileCode, GitBranch, GitCommitHorizontal, Github, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AnimatedHeading } from './AnimatedHeading';
import './github-showcase.css';
import { LandingReviews } from './LandingReviews';
import { sampleProject, sampleRepository } from './sampleData';

const questions = [
  {
    get question() {
      return i18nText('Can I connect a private repository?');
    },
    get answer() {
      return i18nText(
        'DevUP currently supports eligible public GitHub repositories. A workspace owner can connect one repository per workspace. The browser handoff for first-time setup is still in development.',
      );
    },
  },
  {
    get question() {
      return i18nText('How do commits refresh?');
    },
    get answer() {
      return i18nText(
        'Workspace members can refresh recent commits manually. DevUP stores those commits so members can browse them from the workspace.',
      );
    },
  },
  {
    get question() {
      return i18nText('Can I see file diffs in DevUP?');
    },
    get answer() {
      return i18nText(
        'DevUP shows commit details. Open the commit on GitHub to view its changed files and line-by-line diff.',
      );
    },
  },
  {
    get question() {
      return i18nText('How does the work-in-progress limit work?');
    },
    get answer() {
      return i18nText(
        'The board counts tasks in In Progress and Review. When the workspace reaches its limit, the team needs to finish active work before starting another ready task.',
      );
    },
  },
  {
    get question() {
      return i18nText('Are direct messages separate from team chat?');
    },
    get answer() {
      return i18nText(
        'Yes. Direct messages are separate from workspace chat, so you can continue a private conversation while switching between workspaces.',
      );
    },
  },
];

const steps = [
  {
    get label() {
      return i18nText('Repository');
    },
    title: 'Bring your code into DevUP.',
    get description() {
      return i18nText(
        'Connect a public GitHub repository to see its default branch and when it last synced.',
      );
    },
  },
  {
    get label() {
      return i18nText('Branches');
    },
    title: 'See where work is happening.',
    get description() {
      return i18nText('Browse branch names and head commits, with a badge for protected branches.');
    },
  },
  {
    get label() {
      return i18nText('Commits');
    },
    title: 'Follow the work into code.',
    get description() {
      return i18nText('Open a commit to see who authored it, who committed it, and when.');
    },
  },
  {
    get label() {
      return i18nText('Code changes');
    },
    title: 'See what changed in each file.',
    get description() {
      return i18nText(
        'This concept preview shows how a file diff could display added and removed lines.',
      );
    },
  },
];

export function LandingDetails() {
  useLanguage();

  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const [pageVisible, setPageVisible] = useState(!document.hidden);
  const controls = useRef<HTMLDivElement>(null);
  const inView = useInView(controls, { amount: 0.22 });
  const reduced = useReducedMotion();
  const playing = inView && pageVisible && !reduced;

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);

    document.addEventListener('visibilitychange', update);

    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  function goTo(next: number) {
    setStep(next);
    setRun((value) => value + 1);
  }

  const panels = [
    <div className="github-panel">
      <h4>
        <Github size={19} aria-hidden="true" /> {sampleRepository.name}
      </h4>
      <dl>
        <div data-demo-motion="repository">
          <dt>{i18nText('Visibility')}</dt>
          <dd>{i18nText('Public')}</dd>
        </div>
        <div data-demo-motion="repository">
          <dt>{i18nText('Default branch')}</dt>
          <dd>
            <code>{sampleRepository.branches[0]}</code>
          </dd>
        </div>
        <div data-demo-target>
          <dt>{i18nText('Last sync')}</dt>
          <dd>
            <small className="github-sync" data-demo-motion="sync">
              <span aria-hidden="true" /> {i18nText('Synced')}{' '}
            </small>{' '}
            {i18nText('2 minutes ago')}{' '}
          </dd>
        </div>
      </dl>
    </div>,
    <div className="github-panel">
      <h4>
        <GitBranch size={19} aria-hidden="true" /> {i18nText('Branches')}{' '}
        <small>
          {sampleRepository.branches.length} {i18nText('branches')}
        </small>
      </h4>
      <div className="github-panel-labels">
        <span>{i18nText('Branch')}</span>
        <span>{i18nText('Head commit')}</span>
      </div>
      <dl>
        {sampleRepository.branches.map((branch, index) => (
          <div
            key={branch}
            data-demo-motion="branch"
            data-demo-target={index === 0 ? true : undefined}
          >
            <dt>
              <code>{branch}</code>
              {index === 0 && <small data-demo-motion="protected">{i18nText('Protected')}</small>}
            </dt>
            <dd>
              <code>{sampleRepository.commits[index].sha}</code>
            </dd>
          </div>
        ))}
      </dl>
    </div>,
    <div className="github-panel">
      <h4>
        <GitCommitHorizontal size={19} aria-hidden="true" /> {sampleRepository.commits[2].title}{' '}
        <small>{sampleProject.taskId}</small>
      </h4>
      <div className="github-commit-layout">
        <ul className="github-commit-list" aria-label={i18nText('Sample recent commits')}>
          {[...sampleRepository.commits].reverse().map((commit, index) => (
            <li
              key={commit.sha}
              data-demo-motion="commit"
              data-demo-target={index === 0 ? true : undefined}
              className={index === 0 ? 'github-selected' : undefined}
            >
              <strong>{commit.title}</strong>
              <code>{commit.sha}</code>
            </li>
          ))}
        </ul>
        <dl className="github-demo-result">
          <div data-demo-motion="metadata">
            <dt>{i18nText('Author')}</dt>
            <dd>{i18nText('Alex Morgan')}</dd>
          </div>
          <div data-demo-motion="metadata">
            <dt>{i18nText('Committer')}</dt>
            <dd>{i18nText('Jamie Chen')}</dd>
          </div>
          <div data-demo-motion="metadata">
            <dt>{i18nText('Committed')}</dt>
            <dd>{i18nText('Apr 12, 10:24')}</dd>
          </div>
          <div data-demo-motion="metadata">
            <dt>{i18nText('SHA')}</dt>
            <dd>
              <code>{sampleRepository.commits[2].sha}</code>
            </dd>
          </div>
        </dl>
      </div>
    </div>,
    <div className="github-panel">
      <h4>
        <FileCode size={19} aria-hidden="true" /> {i18nText('Changed files')}{' '}
        <small>{i18nText('Concept preview')}</small>
      </h4>
      <div className="github-code-layout">
        <ul className="github-files">
          <li className="github-selected" data-demo-motion="file" data-demo-target>
            <code>{i18nText('src/pages/Login.tsx')}</code>
          </li>
          <li>
            <code>{i18nText('src/styles/auth.css')}</code>
          </li>
        </ul>
        <div className="github-code-preview github-demo-result">
          <div className="github-code-header">
            <code>{i18nText('Login.tsx')}</code>
            <span>
              <b>+2</b> <b>−1</b>
            </span>
          </div>
          <pre
            className="github-diff"
            tabIndex={0}
            aria-label={i18nText('Example diff for Login.tsx')}
          >
            <code>
              <span className="github-diff-removed" data-demo-motion="line">
                19 - {'<input type="email" />'}
              </span>
              <span className="github-diff-added" data-demo-motion="line">
                19 + {'<input type="email" aria-invalid={!!emailError} />'}
              </span>
              <span className="github-diff-added" data-demo-motion="line">
                20 + {'{emailError && <p role="alert">{emailError}</p>}'}
              </span>
            </code>
          </pre>
        </div>
      </div>
    </div>,
  ];

  return (
    <>
      <section className="github-showcase section-wrap" id="github" aria-labelledby="github-title">
        <header className="github-showcase-heading">
          <h2 id="github-title">{i18nText('Keep your code in view.')}</h2>
          <p>{i18nText('Browse branches and commits alongside the work that led to them.')}</p>
        </header>
        <div className="github-demo-controls">
          <div
            className="github-stepper"
            data-playing={playing}
            role="group"
            aria-label={i18nText('GitHub walkthrough steps')}
          >
            {steps.map(({ label }, index) => (
              <button
                key={label}
                type="button"
                data-step={index}
                data-complete={index < step}
                aria-current={index === step ? 'step' : undefined}
                aria-controls="github-feature-preview"
                onClick={() => goTo(index)}
              >
                <svg className="github-step-outline" aria-hidden="true" width="100%" height="100%">
                  <rect className="github-step-track" x="1" y="1" rx="9" pathLength="100" />
                  <rect
                    key={index === step ? run : label}
                    className="github-step-progress"
                    x="1"
                    y="1"
                    rx="9"
                    pathLength="100"
                    onAnimationEnd={
                      index === step && !reduced ? () => goTo((step + 1) % steps.length) : undefined
                    }
                  />
                </svg>
                {i18nLabel(label)}
              </button>
            ))}
          </div>
        </div>
        <div
          id="github-feature-preview"
          ref={controls}
          className="github-feature"
          data-step={step}
          data-playing={playing}
        >
          <div className="github-feature-copy-stack">
            {steps.map(({ label, title, description }, index) => (
              <div
                className="github-feature-copy"
                key={label}
                data-active={index === step}
                inert={index !== step}
              >
                <span className="github-feature-label">
                  <Github size={18} aria-hidden="true" /> {i18nLabel(label)}
                </span>
                <AnimatedHeading key={index === step ? run : label} as="h3" lines={[title]} />
                <p>{i18nLabel(description)}</p>
              </div>
            ))}
          </div>
          <div className="github-feature-demo-stack">
            {steps.map(({ label }, index) => {
              const active = index === step;

              return (
                <div
                  className="github-feature-demo"
                  key={active ? `${i18nLabel(label)}-${run}` : label}
                  data-active={active}
                  inert={!active}
                >
                  <div className="github-demo-bar">
                    <span className="window-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>{i18nText('DevUP / GitHub')}</span>
                    <small>{i18nText('Sample data')}</small>
                  </div>
                  {panels[index]}
                </div>
              );
            })}
          </div>
        </div>
      </section>
      <LandingReviews />
      <section className="faq section-wrap" aria-labelledby="faq-title">
        <div className="section-intro">
          <h2 id="faq-title">{i18nText('Questions about DevUP')}</h2>
          <p>{i18nText('A few details about your workspace and GitHub setup.')}</p>
        </div>
        <div className="faq-list">
          {questions.map(({ question, answer }, index) => (
            <details key={question} name="devup-faq" open={index === 0}>
              <summary>
                {i18nLabel(question)}
                <Plus className="faq-plus" size={20} aria-hidden="true" />
                <Minus className="faq-minus" size={20} aria-hidden="true" />
              </summary>
              <p>{i18nLabel(answer)}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
