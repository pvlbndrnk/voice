import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/ui';
import * as repo from '../db/repo';
import { daysInMonth, formatFullDate, isDateKey, makeKey, monthName, parseKey, weekdayMondayFirst } from '../domain/date';
import { statsDayKind } from '../domain/history';
import { dayKind, type DayKind } from '../domain/progress';
import type { CompletionKind, DateKey } from '../domain/types';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const KIND_LABEL: Record<DayKind, string> = {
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
  const [savedStats, setSavedStats] = useState<Map<DateKey, CompletionKind> | null>(null);
  useEffect(() => {
    setView({ y: sel.y, m: sel.m });
  }, [sel.y, sel.m]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      // The app may have stayed open past midnight.
      await repo.finalizePastDays(app.today);
      const stats = await repo.getDayStats(app.settings.programStartDate, app.today);
      if (alive) setSavedStats(new Map(stats.map((s) => [s.date, s.kind])));
    };
    void load();
    return () => {
      alive = false;
    };
  }, [app.settings.programStartDate, app.today]);

  const todayKind = useMemo(() => statsDayKind(app.todayPlan, app.todayProgress), [app.todayPlan, app.todayProgress]);
  const kindOf = (date: DateKey): DayKind =>
    dayKind(date, app.settings.programStartDate, app.today, date === app.today ? todayKind : savedStats?.get(date));

  const days = savedStats
    ? Array.from({ length: daysInMonth(view.y, view.m) }, (_, i) => {
        const date = makeKey(view.y, view.m, i + 1);
        return { date, kind: kindOf(date) };
      })
    : [];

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

        {savedStats && (
          <section className="day-details card" aria-live="polite">
            <h2>{formatFullDate(selected)}</h2>
            <p className={`day-details__kind kind--${kindOf(selected)}`}>{KIND_LABEL[kindOf(selected)]}</p>
          </section>
        )}
      </div>
    </div>
  );
}
