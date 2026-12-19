import type { ReactNode } from 'react';
import type { ExerciseStatus } from '../domain/types';

const STATUS_LABEL: Record<ExerciseStatus, string> = {
  pending: 'Ожидает выполнения',
  completed: 'Выполнено',
  skipped: 'Пропущено',
};

export function StatusBadge({ status, past = false }: { status: ExerciseStatus; past?: boolean }) {
  const label = status === 'pending' && past ? 'Не выполнено' : STATUS_LABEL[status];
  return (
    <span className={`badge badge--${status}${past && status === 'pending' ? ' badge--missed' : ''}`}>
      <StatusIcon status={status} />
      {label}
    </span>
  );
}

export function StatusIcon({ status }: { status: ExerciseStatus }) {
  if (status === 'completed') {
    return (
      <svg className="status-icon" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === 'skipped') {
    return (
      <svg className="status-icon" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4 8h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="status-icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function ProgressBar({ value, label, tone = 'accent' }: { value: number; label?: string; tone?: 'accent' | 'partial' }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`progress progress--${tone}`} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="progress__fill" style={{ width: `${v}%` }} />
    </div>
  );
}

export function ProgressRing({ value, size = 64, children }: { value: number; size?: number; children?: ReactNode }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="ring__track" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="ring__fill"
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring__label">{children}</div>
    </div>
  );
}

type IconName = 'today' | 'library' | 'stats' | 'settings' | 'back' | 'play' | 'pause' | 'restart' | 'skip' | 'check' | 'chevron-left' | 'chevron-right' | 'chevrons-left' | 'chevrons-right' | 'download' | 'upload';

const PATHS: Record<IconName, ReactNode> = {
  today: <path d="M5 6h14M5 12h14M5 18h9" />,
  library: <path d="M12 7v13M12 7c-1.8-1.6-4.3-2.2-8-2v13c3.7-.2 6.2.4 8 2 1.8-1.6 4.3-2.2 8-2V5c-3.7-.2-6.2.4-8 2z" />,
  stats: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="7" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.5" y="5.5" width="3.5" height="13" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  restart: <path d="M5 12a7 7 0 1 0 2.1-5M5 4v4h4" />,
  skip: <path d="M6 6l7 6-7 6M17 6v12" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  'chevron-left': <path d="M14.5 6l-6 6 6 6" />,
  'chevron-right': <path d="M9.5 6l6 6-6 6" />,
  'chevrons-left': <path d="M12 6l-6 6 6 6M18 6l-6 6 6 6" />,
  'chevrons-right': <path d="M6 6l6 6-6 6M12 6l6 6-6 6" />,
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  upload: <path d="M12 16V5M7 10l5-5 5 5M5 20h14" />,
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export function ExerciseText({ text }: { text: string }) {
  return <div className="exercise-text">{text}</div>;
}
