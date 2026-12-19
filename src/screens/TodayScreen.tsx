import { Icon, ProgressRing, StatusBadge } from '../components/ui';
import { daysBetween, formatLongDate } from '../domain/date';
import { exerciseGoal, exerciseLabel, exercisePreview } from '../domain/program';
import { firstPending, statusOf, summarizeDay } from '../domain/progress';
import { useApp } from '../state/AppContext';
import { navigate, routeHref } from '../state/router';

export function TodayScreen() {
  const { today, todayPlan, todayProgress, settings } = useApp();
  const summary = summarizeDay(todayPlan, todayProgress);
  const next = firstPending(todayPlan, todayProgress);
  const dayNumber = daysBetween(settings.programStartDate, today) + 1;
  const started = summary.completed + summary.skipped > 0;

  const onStart = () => {
    if (next) navigate({ name: 'exercise', id: next.exercise.id });
    else navigate({ name: 'done' });
  };

  return (
    <div className="screen today">
      <header className="today__header">
        <div>
          <p className="eyebrow">День {dayNumber} программы</p>
          <h1 className="today__date">{capitalize(formatLongDate(today))}</h1>
        </div>
        <ProgressRing value={summary.percent} size={72}>
          <strong>{summary.percent}%</strong>
        </ProgressRing>
      </header>

      <section className="today__summary card">
        <div className="today__stats">
          <Stat value={summary.completed} label="выполнено" tone="completed" />
          <Stat value={summary.skipped} label="пропущено" tone="skipped" />
          <Stat value={summary.pending} label="осталось" tone="pending" />
        </div>
        {summary.planned === 0 ? (
          <p className="muted">На сегодня упражнений нет.</p>
        ) : next ? (
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={onStart}>
            <Icon name="play" /> {started ? 'Продолжить' : 'Начать'}
          </button>
        ) : (
          <button type="button" className="btn btn--done btn--lg btn--block" onClick={onStart}>
            <Icon name="check" /> Тренировка завершена — итоги
          </button>
        )}
      </section>

      <div className="blocks">
        {todayPlan.map(({ block, items }) => {
          const bs = summary.blocks.find((b) => b.blockId === block.id)!;
          return (
            <section key={block.id} className="block">
              <header className="block__header">
                <h2>{block.name}</h2>
                <span className="block__count">
                  {bs.completed}/{bs.planned}
                </span>
              </header>
              <ul className="exercise-list">
                {items.map(({ exercise, position }) => {
                  const status = statusOf(todayProgress, exercise.id);
                  return (
                    <li key={exercise.id}>
                      <a className={`exercise-row exercise-row--${status}`} href={routeHref({ name: 'exercise', id: exercise.id })}>
                        <span className="exercise-row__num">{position}</span>
                        <span className="exercise-row__body">
                          <span className="exercise-row__title">{exerciseLabel(exercise, position)}</span>
                          <span className="exercise-row__preview">{exercisePreview(exercise.text)}</span>
                        </span>
                        <span className="exercise-row__side">
                          <span className="exercise-row__goal">{exerciseGoal(exercise)}</span>
                          <StatusBadge status={status} />
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div className={`stat stat--${tone}`}>
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
