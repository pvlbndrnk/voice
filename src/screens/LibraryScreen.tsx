import { AudioPlayer } from '../components/AudioPlayer';
import { ExerciseText, Icon } from '../components/ui';
import { exerciseGoal, exerciseLabel, exercisePreview } from '../domain/program';
import { flattenPlan, fullPlan } from '../domain/schedule';
import type { FrequencyType, PlannedExercise } from '../domain/types';
import { useApp } from '../state/AppContext';
import { navigate, routeHref } from '../state/router';

const FREQUENCY_LABEL: Record<FrequencyType, string> = {
  daily: 'Каждый день',
  every_other_day: 'Через день',
  every_five_days: 'Раз в 5 дней',
};

export const libraryRowId = (exerciseId: string) => `library-${exerciseId}`;

/** Read-only view of the whole program: opening an exercise here never touches the day's progress. */
export function LibraryScreen({ id }: { id?: string }) {
  const { program } = useApp();
  const plan = fullPlan(program);

  if (id !== undefined) {
    const item = flattenPlan(plan).find((p) => p.exercise.id === id);
    return item ? <LibraryExercise key={id} item={item} /> : <NotFound />;
  }

  return (
    <div className="screen">
      <h1 className="screen__title">Все упражнения</h1>
      <div className="blocks">
        {plan.map(({ block, items }) => (
          <section key={block.id} className="block">
            <header className="block__header">
              <h2>{block.name}</h2>
              <span className="block__count">{items.length}</span>
            </header>
            <ul className="exercise-list">
              {items.map(({ exercise, position }) => (
                <li key={exercise.id} id={libraryRowId(exercise.id)}>
                  <a className="exercise-row" href={routeHref({ name: 'library', id: exercise.id })}>
                    <span className="exercise-row__num">{position}</span>
                    <span className="exercise-row__body">
                      <span className="exercise-row__title">{exerciseLabel(exercise, position)}</span>
                      <span className="exercise-row__preview">{exercisePreview(exercise.text)}</span>
                    </span>
                    <span className="exercise-row__side">
                      <span className="exercise-row__goal">{exerciseGoal(exercise)}</span>
                      <span className="muted small">{FREQUENCY_LABEL[exercise.frequency.type]}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function LibraryExercise({ item }: { item: PlannedExercise }) {
  const { todayPlan } = useApp();
  const { exercise, block, position } = item;
  const scheduledToday = flattenPlan(todayPlan).some((p) => p.exercise.id === exercise.id);

  return (
    <div className="screen exercise">
      <header className="exercise__top">
        <BackLink />
      </header>
      <div className="exercise__layout">
        <article className="exercise__content">
          <p className="eyebrow">{block.name}</p>
          <h1 className="exercise__title">{exerciseLabel(exercise, position)}</h1>
          <div className="exercise__meta muted small">
            <span>{exerciseGoal(exercise)}</span>
            <span>{FREQUENCY_LABEL[exercise.frequency.type]}</span>
            {!scheduledToday && <span>Сегодня не запланировано</span>}
          </div>
          <ExerciseText text={exercise.text} />
        </article>
        {(exercise.audio || scheduledToday) && (
          <aside className="exercise__panel">
            {exercise.audio && <AudioPlayer audio={exercise.audio} />}
            {scheduledToday && (
              <a className="btn btn--primary btn--lg btn--block" href={routeHref({ name: 'exercise', id: exercise.id })}>
                <Icon name="play" /> Перейти к выполнению
              </a>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="screen screen--narrow">
      <BackLink />
      <div className="empty">
        <h2>Упражнение не найдено</h2>
        <p>Возможно, его больше нет в программе.</p>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <button type="button" className="back-link" onClick={() => navigate({ name: 'library' })}>
      <Icon name="back" size={20} /> Ко всем упражнениям
    </button>
  );
}
