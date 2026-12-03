import { i18nText, i18nLabel } from '../i18n/ui';
import { useLanguage } from '../i18n/LanguageProvider';
import { useId } from 'react';
import type { Task } from '../../features/workspace/types';
import { IllustratedEmptyState } from '../illustrations/EmptyIllustration';
import { ChartTooltipSurface } from './ChartTooltipSurface';

export function TaskDistribution({
  tasks,
  onOpenBoard,
}: {
  tasks: Task[];
  onOpenBoard: () => void;
}) {
  useLanguage();

  const id = useId();
  const labels = ['To do', 'Ready', 'In progress', 'Review', 'Done'];
  const counts = labels.map((s) => tasks.filter((t) => t.status === s).length);
  const max = Math.max(1, ...counts);

  return (
    <section className="wu-panel devup-distribution">
      <div className="wu-panel-heading">
        <div>
          <h2>{i18nText('Work by stage')}</h2>
          <p>{i18nText('Where your team’s tasks stand today')}</p>
        </div>
        <button className="wu-text-button" onClick={onOpenBoard}>
          {i18nText('View board')}{' '}
        </button>
      </div>
      {!tasks.length ? (
        <IllustratedEmptyState
          compact
          kind="analytics"
          title={i18nText('Your progress will appear here')}
          detail={i18nText('Create a task to start seeing the shape of your work.')}
        />
      ) : (
        <ChartTooltipSurface>
          <svg viewBox="0 0 620 230" role="img" aria-labelledby={id}>
            <desc id={id}>{labels.map((s, i) => i18nLabel(s) + ': ' + counts[i]).join(', ')}</desc>
            {[0, 1, 2].map((n) => (
              <line
                key={n}
                x1="25"
                x2="600"
                y1={45 + n * 65}
                y2={45 + n * 65}
                stroke="var(--chart-grid)"
                strokeDasharray="3 5"
              />
            ))}
            {labels.map((name, i) => (
              <g
                key={name}
                tabIndex={0}
                role="img"
                aria-label={i18nLabel(name) + ': ' + counts[i] + ' ' + i18nText('tasks')}
                data-chart-label={i18nLabel(name)}
                data-chart-detail={counts[i] + ' ' + (counts[i] === 1 ? 'task' : 'tasks')}
              >
                <rect
                  x={45 + i * 114}
                  y={175 - (counts[i] / max) * 125}
                  width="54"
                  height={(counts[i] / max) * 125}
                  rx="7"
                  fill={'var(--chart-' + ['todo', 'ready', 'progress', 'review', 'done'][i] + ')'}
                />
                <text
                  x={72 + i * 114}
                  y={163 - (counts[i] / max) * 125}
                  textAnchor="middle"
                  className="devup-chart-value"
                >
                  {counts[i]}
                </text>
                <text x={72 + i * 114} y="207" textAnchor="middle">
                  {i18nLabel(name)}
                </text>
              </g>
            ))}
          </svg>
        </ChartTooltipSurface>
      )}
    </section>
  );
}
