import { useEffect } from 'react';
import { Icon, ProgressBar } from '../components/ui';
import * as repo from '../db/repo';
import { firstPending, summarizeDay } from '../domain/progress';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';

export function FinishScreen() {
  const { today, todayPlan, todayProgress } = useApp();
  const s = summarizeDay(todayPlan, todayProgress);
  const next = firstPending(todayPlan, todayProgress);
  const finished = s.planned > 0 && s.pending === 0;

  useEffect(() => {
    if (finished) void repo.setSession(today, { state: 'finished', currentExerciseId: null });
  }, [finished, today]);

  return (
    <div className="screen screen--narrow finish">
      <div className="finish__card card">
        <div className={`finish__badge${s.percent === 100 ? ' is-perfect' : ''}`}>
          <Icon name="check" size={40} />
        </div>
        <h1>{finished ? 'Тренировка завершена!' : 'Итоги дня'}</h1>
        <dl className="finish__stats">
          <div>
            <dt>Выполнено</dt>
            <dd className="tone-completed">{s.completed}</dd>
          </div>
          <div>
            <dt>Пропущено</dt>
            <dd className="tone-skipped">{s.skipped}</dd>
          </div>
          <div>
            <dt>Всего</dt>
            <dd>{s.planned}</dd>
          </div>
        </dl>
        <div className="finish__progress">
          <div className="finish__progress-label">
            <span>Прогресс</span>
            <strong>{s.percent}%</strong>
          </div>
          <ProgressBar value={s.percent} label="Прогресс дня" />
        </div>
        {!finished && next && (
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={() => navigate({ name: 'exercise', id: next.exercise.id })}>
            <Icon name="play" /> Продолжить ({s.pending})
          </button>
        )}
        <button type="button" className="btn btn--secondary btn--lg btn--block" onClick={() => navigate({ name: 'today' })}>
          Вернуться к списку
        </button>
      </div>
    </div>
  );
}
