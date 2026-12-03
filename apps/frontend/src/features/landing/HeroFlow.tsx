import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { i18nLabel, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import './HeroFlow.css';

type FlowNode = {
  id: string;
  x: number;
  y: number;
  color: 'green' | 'purple' | 'blue' | 'orange' | 'pink';
  icon: ReactNode;
  title: string;
  subtitle: string;
  tile: string;
  image: string;
};

/* ---------- Icons ---------- */
const Icon = {
  github: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.7 5.4-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  ),
  pr: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="5" r="2.2" />
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="9" r="2.2" />
      <path d="M6 7.2v9.6M18 11.2c0 4-6 3-11 6" />
    </svg>
  ),
  taskCircle: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="m7.8 12.3 3 3 5.4-6" />
    </svg>
  ),
  taskSquare: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 12.5V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h7" />
      <path d="m8.5 11.5 3.5 3.5L21 6" />
    </svg>
  ),
  team: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="6.5" r="3" />
      <circle cx="5" cy="9" r="2.3" />
      <circle cx="19" cy="9" r="2.3" />
      <path d="M12 11.5c-3.3 0-6 2-6 4.5V19h12v-3c0-2.5-2.7-4.5-6-4.5Z" />
      <path
        d="M5 12.2c-2 .2-3.5 1.5-3.5 3.2V18H4.5v-2.2c0-1.4.5-2.6 1.5-3.5Zm14 0c2 .2 3.5 1.5 3.5 3.2V18h-3v-2.2c0-1.4-.5-2.6-1.5-3.5Z"
        opacity=".7"
      />
    </svg>
  ),
  insights: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="3" y="12" width="4.5" height="9" rx="1.2" />
      <rect x="9.75" y="6" width="4.5" height="15" rx="1.2" />
      <rect x="16.5" y="9" width="4.5" height="12" rx="1.2" />
    </svg>
  ),
  sprint: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="13" r="8" />
      <circle cx="11" cy="13" r="4.5" />
      <circle cx="11" cy="13" r="1" fill="currentColor" />
      <path d="m16 8 5-5m0 0v3.5M21 3h-3.5" />
    </svg>
  ),
  rocket: (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9A2.2 2.2 0 0 0 5 15Z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-4 12.9 12.9 0 0 1 11-6c0 2.7-.8 7.5-6 11a22 22 0 0 1-4 2Z" />
      <path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5" />
    </svg>
  ),
};

/* ---------- Default content (edit freely or pass your own via `nodes`) ----------
   x / y  = position of the portrait tile on a 1320 x 530 design grid
   image  = URL of a portrait (falls back to a placeholder silhouette)
   color  = green | purple | blue | orange | pink                                  */
export const defaultNodes: FlowNode[] = [
  {
    id: 'github',
    x: 120,
    y: 18,
    color: 'green',
    icon: Icon.github,
    title: 'GitHub',
    subtitle: 'Synced',
    tile: '#bff0a0',
    image: '/illustrations/hero-flow/github.webp',
  },
  {
    id: 'pr',
    x: 500,
    y: 72,
    color: 'purple',
    icon: Icon.pr,
    title: 'Pull Request',
    subtitle: 'Ready for review',
    tile: '#d4c4fb',
    image: '/illustrations/hero-flow/pr.webp',
  },
  {
    id: 'task',
    x: 870,
    y: 40,
    color: 'blue',
    icon: Icon.taskCircle,
    title: 'Task',
    subtitle: 'In progress',
    tile: '#b9d6fb',
    image: '/illustrations/hero-flow/task.webp',
  },
  {
    id: 'review',
    x: 24,
    y: 194,
    color: 'orange',
    icon: Icon.taskSquare,
    title: 'Task',
    subtitle: 'In review',
    tile: '#fdc99b',
    image: '/illustrations/hero-flow/review.webp',
  },
  {
    id: 'team',
    x: 250,
    y: 340,
    color: 'pink',
    icon: Icon.team,
    title: 'Team',
    subtitle: '5 members',
    tile: '#f9b8d4',
    image: '/illustrations/hero-flow/team.webp',
  },
  {
    id: 'insights',
    x: 580,
    y: 277,
    color: 'blue',
    icon: Icon.insights,
    title: 'Insights',
    subtitle: 'Cycle time ↓ 28%',
    tile: '#b9d6fb',
    image: '/illustrations/hero-flow/insights.webp',
  },
  {
    id: 'sprint',
    x: 980,
    y: 216,
    color: 'pink',
    icon: Icon.sprint,
    title: 'Sprint',
    subtitle: 'On track',
    tile: '#f9b8d4',
    image: '/illustrations/hero-flow/sprint.webp',
  },
  {
    id: 'deploy',
    x: 950,
    y: 394,
    color: 'green',
    icon: Icon.rocket,
    title: 'Deployment',
    subtitle: 'Shipped',
    tile: '#fde9a2',
    image: '/illustrations/hero-flow/deploy.webp',
  },
];

// Portraits, cards and connector paths share this 1320 × 530 coordinate system.
const connectors = [
  { color: 'green', d: 'M420 88 C450 90 470 115 500 127' },
  { color: 'purple', d: 'M840 142 C860 140 875 120 870 95' },
  { color: 'blue', d: 'M1170 110 C1270 130 1260 220 1035 216' },
  { color: 'orange', d: 'M234 235 C260 140 355 210 305 340' },
  { color: 'blue', d: 'M555 182 C600 205 635 230 635 277' },
  { color: 'pink', d: 'M560 410 C615 470 665 455 635 387' },
  { color: 'green', d: 'M910 347 C930 380 930 425 950 449' },
  { color: 'pink', d: 'M980 271 C905 310 935 365 1005 394' },
];

function Avatar({ node }: { node: FlowNode }) {
  return (
    <div className="hf-avatar" style={{ background: node.tile }}>
      {node.image ? (
        <img src={node.image} alt="" width="320" height="320" decoding="async" />
      ) : (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="38" r="17" fill="rgba(255,255,255,.75)" />
          <path d="M16 100c0-20 15-34 34-34s34 14 34 34Z" fill="rgba(255,255,255,.75)" />
        </svg>
      )}
    </div>
  );
}

export default function HeroFlow({
  nodes = defaultNodes,
  className = '',
}: {
  nodes?: FlowNode[];
  className?: string;
}) {
  const { language } = useLanguage();
  const canvas = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = canvas.current;

    if (!root) return;

    // Center the visible composition, including translated card widths, rather than its empty grid.
    const center = () => {
      if (!matchMedia('(max-width: 700px)').matches) {
        root.style.removeProperty('--hf-mobile-shift');

        return;
      }

      const visible = [...root.querySelectorAll<HTMLElement>('.hf-node')].filter(
        (node) => getComputedStyle(node).display !== 'none',
      );

      if (!visible.length) return;

      const left = Math.min(...visible.map((node) => node.offsetLeft));
      const right = Math.max(
        ...visible.map((node) => {
          const card = node.querySelector<HTMLElement>('.hf-card')!;

          return node.offsetLeft + Math.max(node.offsetWidth, card.offsetLeft + card.offsetWidth);
        }),
      );

      root.style.setProperty('--hf-mobile-shift', `${(root.clientWidth - left - right) / 2}px`);
    };

    const observer = new ResizeObserver(center);

    observer.observe(root);
    root.querySelectorAll('.hf-card').forEach((card) => observer.observe(card));
    window.addEventListener('resize', center);
    center();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', center);
    };
  }, [language, nodes]);

  return (
    <div
      ref={canvas}
      className={`hf ${className}`}
      role="img"
      aria-label={i18nText(
        'Team workflow: GitHub sync, pull requests, tasks, sprints and deployments connected',
      )}
    >
      <svg className="hf-lines" viewBox="0 0 1320 530" aria-hidden="true">
        {connectors.map((c, i) => (
          <g key={i} className={`hf-c hf-${c.color}`}>
            <path d={c.d} />
          </g>
        ))}
      </svg>

      <svg className="hf-mobile-lines" viewBox="0 0 440 308" aria-hidden="true">
        <g className="hf-c hf-green">
          <path d="M54 92 C54 124 110 146 140 146" />
        </g>
        <g className="hf-c hf-blue">
          <path d="M140 146 C94 146 72 176 84 200" />
        </g>
      </svg>

      {nodes.map((n, i) => (
        <div
          key={n.id}
          className={`hf-node hf-${n.color}`}
          data-node={n.id}
          style={{ '--x': n.x, '--y': n.y, '--i': i } as CSSProperties}
        >
          <Avatar node={n} />
          <div className="hf-card">
            <span className="hf-ico">{n.icon}</span>
            <span className="hf-text">
              <strong>{i18nLabel(n.title)}</strong>
              <small>{i18nLabel(n.subtitle)}</small>
            </span>
            <i className="hf-dot" />
          </div>
        </div>
      ))}
    </div>
  );
}
