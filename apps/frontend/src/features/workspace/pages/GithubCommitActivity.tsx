import { i18nError, i18nText } from '../../../shared/i18n/ui';
import { getLocale } from '../../../shared/i18n/locale';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { useId } from 'react';
import { ChartTooltipSurface } from '../../../shared/charts/ChartTooltipSurface';
import './github-activity.css';

export interface GithubCommitStats {
  days: number;
  timezone: string;
  total: number;
  items: {
    date: string;
    commits: number;
  }[];
}

interface GithubCommitActivityProps {
  stats?: GithubCommitStats;
  error?: string;
  onRetry: () => void;
}

const CHART_TOP = 18;
const CHART_BOTTOM = 78;
const CHART_START = 34;
const CHART_END = 666;

export function GithubCommitActivity({ stats, error, onRetry }: GithubCommitActivityProps) {
  useLanguage();

  const gradientId = useId();
  const items = stats?.items ?? [];

  const maximum = Math.max(1, ...items.map((item) => item.commits));

  const points = items.map((item, index) => {
    const x = CHART_START + (index * (CHART_END - CHART_START)) / Math.max(1, items.length - 1);

    const y = CHART_BOTTOM - (item.commits / maximum) * (CHART_BOTTOM - CHART_TOP);

    return {
      ...item,
      x,
      y,
      day: new Date(`${item.date}T00:00:00Z`).toLocaleDateString(getLocale(), {
        weekday: 'short',
        timeZone: 'UTC',
      }),
    };
  });

  const linePath = points.reduce((path, point, index) => {
    if (index === 0) {
      return `M ${point.x} ${point.y}`;
    }

    const previous = points[index - 1];
    const middle = (previous.x + point.x) / 2;

    return `${path} C ${middle} ${previous.y}, ` + `${middle} ${point.y}, ${point.x} ${point.y}`;
  }, '');

  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1].x} ${CHART_BOTTOM} ` +
      `L ${points[0].x} ${CHART_BOTTOM} Z`
    : '';

  return (
    <section className="wu-github-activity" aria-label={i18nText('GitHub commit activity')}>
      <div className="wu-github-activity__heading">
        <div>
          <h3>{i18nText('Commit activity')}</h3>
          <p>
            {i18nText('Commits over the last')} {stats?.days ?? 7} {i18nText('days')}
          </p>
        </div>

        {stats && (
          <div className="wu-github-activity__total">
            <strong>{stats.total}</strong>
            <span>{i18nText('commits')}</span>
          </div>
        )}
      </div>

      {error ? (
        <div role="alert" className="wu-github-activity__state">
          <p>
            {i18nText('Could not load commit activity:')} {i18nError(error)}
          </p>
          <button type="button" onClick={onRetry}>
            {i18nText('Try again')}{' '}
          </button>
        </div>
      ) : !stats ? (
        <p role="status" className="wu-github-activity__state">
          {i18nText('Loading activity…')}{' '}
        </p>
      ) : !points.length ? (
        <p className="wu-github-activity__state">{i18nText('No activity data available.')}</p>
      ) : (
        <>
          <ChartTooltipSurface>
            <svg
              className="wu-github-activity__chart"
              viewBox="0 0 700 118"
              role="img"
              aria-label={
                i18nText('Daily commits over the last ') + (stats?.days ?? 7) + i18nText(' days')
              }
            >
              <desc>{items.map((item) => `${item.date}: ${item.commits} commits`).join(', ')}</desc>

              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--wu-blue)"
                    className="wu-github-activity__area-stop"
                    stopOpacity="0.25"
                  />
                  <stop offset="100%" stopColor="var(--wu-blue)" stopOpacity="0" />
                </linearGradient>
              </defs>

              <path d={areaPath} fill={`url(#${gradientId})`} />

              <path d={linePath} className="wu-github-activity__line" />

              {points.map((point, index) => (
                <g key={point.date}>
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r="2.5"
                    tabIndex={0}
                    role="img"
                    aria-label={i18nText('{v0}: {v1} commits', {
                      v0: point.date,
                      v1: point.commits,
                    })}
                    data-chart-label={point.date}
                    data-chart-detail={`${point.commits} ${point.commits === 1 ? 'commit' : 'commits'}`}
                    className="wu-github-activity__point"
                  ></circle>

                  {(index === 0 ||
                    index === points.length - 1 ||
                    (index % Math.ceil(points.length / 5) === 0 && index < points.length - 2)) && (
                    <text
                      x={point.x}
                      y="106"
                      textAnchor="middle"
                      className="wu-github-activity__label"
                    >
                      {points.length > 7
                        ? new Date(point.date + 'T00:00:00Z').toLocaleDateString(getLocale(), {
                            month: 'short',
                            day: 'numeric',
                            timeZone: 'UTC',
                          })
                        : point.day}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </ChartTooltipSurface>

          <p className="wu-github-activity__footnote">
            {i18nText('Based on synchronized default-branch commits · UTC')}{' '}
          </p>
        </>
      )}
    </section>
  );
}
