import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioPlayer } from '../components/AudioPlayer';
import { Countdown } from '../components/Countdown';
import { ExerciseText, Icon, StatusBadge } from '../components/ui';
import * as repo from '../db/repo';
import { exerciseLabel } from '../domain/program';
import { nextPending } from '../domain/progress';
import { flattenPlan, planForDate } from '../domain/schedule';
import type { DailyExerciseProgress, DateKey, PlannedBlock, PlannedExercise, TimerState } from '../domain/types';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';

type Phase = { kind: 'active' } | { kind: 'success'; repeat: boolean } | { kind: 'skipped' };

const SUCCESS_DELAY_MS = 1600;
const SKIP_DELAY_MS = 700;

export function ExerciseScreen({ id }: { id: string }) {
  const app = useApp();
  // The date is fixed when the screen opens so an exercise started before midnight is saved to that day.
  const [date] = useState(app.today);
  const plan = useMemo(
    () => (date === app.today ? app.todayPlan : planForDate(app.program, app.settings.programStartDate, date)),
    [date, app.today, app.todayPlan, app.program, app.settings.programStartDate],
  );
  const item = flattenPlan(plan).find((p) => p.exercise.id === id);

  if (!item) {
    return (
      <div className="screen screen--narrow">
        <BackLink />
        <div className="empty">
          <h2>Упражнение не запланировано на сегодня</h2>
          <p>Вернитесь к списку, чтобы выбрать упражнение из сегодняшнего плана.</p>
          <button type="button" className="btn btn--primary" onClick={() => navigate({ name: 'today' })}>
            К списку упражнений
          </button>
        </div>
      </div>
    );
  }

  return <ExerciseRunner key={id} date={date} item={item} plan={plan} />;
}

function BackLink() {
  return (
    <button type="button" className="back-link" onClick={() => navigate({ name: 'today' })}>
      <Icon name="back" size={20} /> К списку
    </button>
  );
}

interface RunnerProps {
  date: DateKey;
  item: PlannedExercise;
  plan: PlannedBlock[];
}

function ExerciseRunner({ date, item, plan }: RunnerProps) {
  const app = useApp();
  const { exercise, block } = item;
  const version = app.program.program_version;
  const [record, setRecord] = useState<DailyExerciseProgress | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'active' });
  const attemptStartedAt = useRef<number | null>(exercise.repetitions !== null ? Date.now() : null);
  const leaveTimer = useRef<number | undefined>(undefined);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    void repo.openExercise(date, item, version).then((rec) => {
      if (alive) setRecord(rec);
      void app.refreshToday();
    });
    return () => {
      alive = false;
      window.clearTimeout(leaveTimer.current);
    };
  }, [date, exercise.id]);

  const status = (date === app.today ? app.todayProgress.get(exercise.id)?.status : undefined) ?? record?.status ?? 'pending';

  const goNext = useCallback(
    async (delay: number) => {
      const progress = await repo.getProgressForDate(date);
      await app.refreshToday();
      const next = nextPending(plan, progress, exercise.id);
      leaveTimer.current = window.setTimeout(() => {
        if (next) navigate({ name: 'exercise', id: next.exercise.id }, true);
        else navigate({ name: 'done' }, true);
      }, delay);
    },
    [app, date, exercise.id, plan],
  );

  const complete = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const { isRepeat } = await repo.completeExercise(date, item, version, attemptStartedAt.current);
    navigator.vibrate?.(120);
    setPhase({ kind: 'success', repeat: isRepeat });
    await goNext(SUCCESS_DELAY_MS);
  }, [date, item, version, goNext]);

  const skip = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    await repo.skipExercise(date, item, version, attemptStartedAt.current);
    setPhase({ kind: 'skipped' });
    await goNext(SKIP_DELAY_MS);
  }, [date, item, version, goNext]);

  const persistTimer = useCallback(
    (timer: TimerState) => {
      void repo.saveTimer(date, item, version, timer);
    },
    [date, item, version],
  );

  const flat = flattenPlan(plan);
  const position = flat.findIndex((p) => p.exercise.id === exercise.id) + 1;

  return (
    <div className="screen exercise">
      <header className="exercise__top">
        <BackLink />
        <span className="exercise__counter">
          {position} / {flat.length}
        </span>
      </header>

      <div className="exercise__layout">
        <article className="exercise__content">
          <p className="eyebrow">{block.name}</p>
          <h1 className="exercise__title">{exerciseLabel(exercise, item.position)}</h1>
          <div className="exercise__meta">
            <StatusBadge status={status} />
            {status === 'completed' && phase.kind === 'active' && <span className="muted small">Повторное выполнение не меняет итог дня</span>}
          </div>
          <ExerciseText text={exercise.text} />
        </article>

        <aside className="exercise__panel">
          {exercise.audio && <AudioPlayer audio={exercise.audio} />}

          {exercise.duration_seconds !== null && record && (
            <Countdown
              durationSeconds={exercise.duration_seconds}
              initial={record.timer}
              disabled={phase.kind !== 'active'}
              onPersist={persistTimer}
              onFirstStart={() => {
                attemptStartedAt.current = Date.now();
              }}
              onFinish={complete}
            />
          )}

          {exercise.repetitions !== null && (
            <section className="reps" aria-label="Повторения">
              <div className="reps__count">
                <span className="reps__number">{exercise.repetitions}</span>
                <span className="reps__label">{pluralizeTimes(exercise.repetitions)}</span>
              </div>
              <button type="button" className="btn btn--primary btn--lg btn--block" onClick={complete} disabled={phase.kind !== 'active'}>
                <Icon name="check" /> Сделано
              </button>
            </section>
          )}

          <button type="button" className="btn btn--ghost btn--block skip-btn" onClick={skip} disabled={phase.kind !== 'active'}>
            <Icon name="skip" size={18} /> Пропустить
          </button>
        </aside>
      </div>

      {phase.kind === 'success' && (
        <div className="toast toast--success" role="status">
          <Icon name="check" size={28} />
          <div>
            <strong>Отлично, упражнение выполнено!</strong>
            {phase.repeat && <span>Повтор не меняет результат дня.</span>}
          </div>
        </div>
      )}
      {phase.kind === 'skipped' && (
        <div className="toast" role="status">
          <Icon name="skip" size={22} />
          <strong>Упражнение пропущено</strong>
        </div>
      )}
    </div>
  );
}

export function pluralizeTimes(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'раз';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'раза';
  return 'раз';
}
