import { useEffect, useMemo, useState } from 'react';
import { Icon, ProgressBar, StatusBadge } from '../components/ui';
import * as repo from '../db/repo';
import { daysInMonth, formatFullDate, isDateKey, makeKey, monthName, parseKey, weekdayMondayFirst } from '../domain/date';
import { buildDayHistory, type DayHistory, type HistoryContext } from '../domain/history';
import { exercisePreview } from '../domain/program';
import type { DailyExerciseProgress, DateKey } from '../domain/types';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const KIND_LABEL: Record<DayHistory['kind'], string> = {
  'all-done': 'Все упражнения выполнены',
  partial: 'Выполнена часть упражнений',
  'none-done': 'Ни одного упражнения не выполнено',
  'no-plan': 'Нет запланированных упражнений',
  'before-start': 'До начала программы',
  future: 'Этот день ещё не наступил',
};

export function StatsScreen({ date }: { date?: string }) {
  const app = useApp();
  const selected: DateKey = date && isDateKey(date) ? date : app.today;
  const sel = parseKey(selected);
  const [view, setView] = useState({ y: sel.y, m: sel.m });
  const [monthProgress, setMonthProgress] = useState<Map<DateKey, Map<string, DailyExerciseProgress>> | null>(null);

  useEffect(() => {
    setView({ y: sel.y, m: sel.m });
  }, [sel.y, sel.m]);

  const ctx: HistoryContext = useMemo(
    () => ({ programStart: app.settings.programStartDate, today: app.today, currentProgram: app.program, revisions: app.revisions }),
    [app.settings.programStartDate, app.today, app.program, app.revisions],
  );

  useEffect(() => {
    let alive = true;
    const from = makeKey(view.y, view.m, 1);
    const to = makeKey(view.y, view.m, daysInMonth(view.y, view.m));
    void repo.getProgressRange(from, to).then((records) => {
      if (!alive) return;
      const byDate = new Map<DateKey, Map<string, DailyExerciseProgress>>();
      for (const r of records) {
        if (!byDate.has(r.date)) byDate.set(r.date, new Map());
        byDate.get(r.date)!.set(r.exerciseId, r);
      }
      setMonthProgress(byDate);
    });
    return () => {
      alive = false;
    };
  }, [view.y, view.m, app.todayProgress]);

  const days = useMemo(() => {
    if (!monthProgress) return [];
    const n = daysInMonth(view.y, view.m);
    return Array.from({ length: n }, (_, i) => {
      const key = makeKey(view.y, view.m, i + 1);
      return buildDayHistory(ctx, key, monthProgress.get(key) ?? new Map());
    });
  }, [monthProgress, ctx, view.y, view.m]);

  const [selectedHistory, setSelectedHistory] = useState<DayHistory | null>(null);
  useEffect(() => {
    let alive = true;
    void repo.getProgressForDate(selected).then((p) => alive && setSelectedHistory(buildDayHistory(ctx, selected, p)));
    return () => {
      alive = false;
    };
  }, [selected, ctx, app.todayProgress]);

  const shift = (months: number) => {
    const total = view.y * 12 + (view.m - 1) + months;
    setView({ y: Math.floor(total / 12), m: (total % 12) + 1 });
  };
  const select = (key: DateKey) => navigate({ name: 'stats', date: key }, true);
  const lead = makeKey(view.y, view.m, 1);
  const offset = weekdayMondayFirst(lead);

  return (
    <div className="screen stats">
      <h1 className="screen__title">Статистика</h1>
      <div className="stats__layout">
        <section className="calendar card" aria-label="Календарь">
          <header className="calendar__nav">
            <button type="button" className="icon-btn" onClick={() => shift(-12)} aria-label="Предыдущий год">
              <Icon name="chevrons-left" size={18} />
            </button>
            <button type="button" className="icon-btn" onClick={() => shift(-1)} aria-label="Предыдущий месяц">
              <Icon name="chevron-left" size={18} />
            </button>
            <div className="calendar__title">
              {monthName(view.m)} <span>{view.y}</span>
            </div>
            <button type="button" className="icon-btn" onClick={() => shift(1)} aria-label="Следующий месяц">
              <Icon name="chevron-right" size={18} />
            </button>
            <button type="button" className="icon-btn" onClick={() => shift(12)} aria-label="Следующий год">
              <Icon name="chevrons-right" size={18} />
            </button>
          </header>
          <div className="calendar__grid" role="grid">
            {WEEKDAYS.map((w) => (
              <div key={w} className="calendar__weekday" role="columnheader">
                {w}
              </div>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <div key={`pad-${i}`} />
            ))}
            {days.map((d) => {
              const { d: dayNum } = parseKey(d.date);
              const cls = ['day', `day--${d.kind}`, d.date === selected ? 'is-selected' : '', d.date === app.today ? 'is-today' : ''].join(' ');
              return (
                <button
                  key={d.date}
                  type="button"
                  role="gridcell"
                  className={cls}
                  onClick={() => select(d.date)}
                  aria-label={`${formatFullDate(d.date)}: ${KIND_LABEL[d.kind]}`}
                  aria-selected={d.date === selected}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>
          <div className="calendar__footer">
            <ul className="legend">
              <li><span className="swatch day--all-done" />Всё</li>
              <li><span className="swatch day--partial" />Часть</li>
              <li><span className="swatch day--none-done" />Ничего</li>
              <li><span className="swatch day--no-plan" />Нет плана</li>
            </ul>
            {(view.y !== parseKey(app.today).y || view.m !== parseKey(app.today).m || selected !== app.today) && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => select(app.today)}>
                Сегодня
              </button>
            )}
          </div>
        </section>

        {selectedHistory && selectedHistory.date === selected && <DayDetails history={selectedHistory} today={app.today} />}
      </div>
    </div>
  );
}

function DayDetails({ history, today }: { history: DayHistory; today: DateKey }) {
  const { summary } = history;
  const isPast = history.date < today;
  return (
    <section className="day-details card" aria-live="polite">
      <header className="day-details__header">
        <div>
          <h2>{formatFullDate(history.date)}</h2>
          <p className={`day-details__kind kind--${history.kind}`}>{KIND_LABEL[history.kind]}</p>
        </div>
        {summary.planned > 0 && <div className="day-details__percent">{summary.percent}%</div>}
      </header>

      {summary.planned > 0 && (
        <>
          <dl className="day-details__stats">
            <div><dt>Запланировано</dt><dd>{summary.planned}</dd></div>
            <div><dt>Выполнено</dt><dd className="tone-completed">{summary.completed}</dd></div>
            <div><dt>Пропущено</dt><dd className="tone-skipped">{summary.skipped}</dd></div>
          </dl>

          <div className="day-details__blocks">
            {history.blocks.map((b) => {
              const bs = summary.blocks.find((x) => x.blockId === b.blockId)!;
              return (
                <div key={b.blockId} className="history-block">
                  <div className="history-block__head">
                    <h3>{b.name}</h3>
                    <span className="muted small">
                      {bs.completed}/{bs.planned} · {bs.percent}%
                    </span>
                  </div>
                  <ProgressBar value={bs.percent} label={`Прогресс блока ${b.name}`} tone={bs.percent === 100 ? 'accent' : 'partial'} />
                  <ul className="history-list">
                    {b.items.map((it) => (
                      <li key={it.exerciseId}>
                        <span className="history-list__label">
                          <strong>{it.title ? `${it.number}. ${it.title}` : `Упражнение ${it.number}`}</strong>
                          <span className="muted">{exercisePreview(it.text, 48)}</span>
                        </span>
                        <StatusBadge status={it.status} past={isPast} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      )}

      {history.unplanned.length > 0 && (
        <div className="history-block">
          <div className="history-block__head">
            <h3>Вне расписания</h3>
          </div>
          <ul className="history-list">
            {history.unplanned.map((it) => (
              <li key={it.exerciseId}>
                <span className="history-list__label">
                  <strong>{it.title ? `${it.number}. ${it.title}` : `Упражнение ${it.number}`}</strong>
                  <span className="muted">{exercisePreview(it.text, 48)}</span>
                </span>
                <StatusBadge status={it.status} past={isPast} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
