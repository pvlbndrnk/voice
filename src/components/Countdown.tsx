import { useCallback, useEffect, useRef, useState } from 'react';
import { checkpointTimer, freshTimer, pauseTimer, startTimer, timerRemaining } from '../domain/progress';
import type { TimerState } from '../domain/types';
import { Icon } from './ui';

const CHECKPOINT_MS = 500;

interface Props {
  durationSeconds: number;
  initial: TimerState | null;
  disabled?: boolean;
  onPersist: (timer: TimerState) => void;
  onFirstStart: () => void;
  onFinish: () => void;
}

function initialTimer(durationSeconds: number, saved: TimerState | null): TimerState {
  if (saved && saved.durationMs === durationSeconds * 1000 && saved.remainingMs > 0) {
    return { ...saved, runningSince: null };
  }
  return freshTimer(durationSeconds);
}

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (cancelled) void l.release();
          else lock = l;
        })
        .catch(() => undefined);
    void acquire();
    const onVisible = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

/**
 * Countdown driven by timestamps: the interval only re-renders, the remaining
 * time is always derived from `runningSince`, so throttled or suspended tabs
 * still show the right value. Progress is checkpointed to storage every second.
 */
export function Countdown({ durationSeconds, initial, disabled, onPersist, onFirstStart, onFinish }: Props) {
  const [timer, setTimer] = useState(() => initialTimer(durationSeconds, initial));
  const [now, setNow] = useState(() => Date.now());
  const timerRef = useRef(timer);
  const finishedRef = useRef(false);
  const startedRef = useRef(initial !== null && initial.remainingMs < initial.durationMs);
  const callbacks = useRef({ onPersist, onFinish, onFirstStart });
  callbacks.current = { onPersist, onFinish, onFirstStart };

  const update = useCallback((next: TimerState, persist = true) => {
    timerRef.current = next;
    setTimer(next);
    setNow(Date.now());
    if (persist) callbacks.current.onPersist(next);
  }, []);

  const running = timer.runningSince !== null;
  const remaining = timerRemaining(timer, now);

  useEffect(() => {
    if (!running) return;
    let lastCheckpoint = Date.now();
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t - lastCheckpoint >= CHECKPOINT_MS && timerRef.current.runningSince !== null) {
        lastCheckpoint = t;
        const cp = checkpointTimer(timerRef.current, t);
        if (cp.remainingMs > 0) {
          timerRef.current = cp;
          callbacks.current.onPersist(cp);
        }
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (running && remaining <= 0 && !finishedRef.current) {
      finishedRef.current = true;
      const done = { ...timerRef.current, remainingMs: 0, runningSince: null };
      timerRef.current = done;
      setTimer(done);
      callbacks.current.onFinish();
    }
  }, [running, remaining]);

  // Save the exact remainder when the page is hidden or closed, and pause when leaving the screen.
  useEffect(() => {
    const save = () => {
      const t = timerRef.current;
      if (t.runningSince !== null && !finishedRef.current) callbacks.current.onPersist(checkpointTimer(t, Date.now()));
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save();
      else setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', save);
      const t = timerRef.current;
      if (t.runningSince !== null && !finishedRef.current) callbacks.current.onPersist(pauseTimer(t, Date.now()));
    };
  }, []);

  useWakeLock(running);

  const start = () => {
    if (disabled) return;
    finishedRef.current = false;
    const base = timerRef.current.remainingMs <= 0 ? freshTimer(durationSeconds) : timerRef.current;
    if (!startedRef.current) {
      startedRef.current = true;
      callbacks.current.onFirstStart();
    }
    update(startTimer(base, Date.now()));
  };
  const pause = () => update(pauseTimer(timerRef.current, Date.now()));
  const reset = () => {
    finishedRef.current = false;
    update(freshTimer(durationSeconds));
  };

  const totalMs = timer.durationMs;
  const seconds = Math.ceil(remaining / 1000);
  const mm = Math.floor(seconds / 60);
  const ss = seconds % 60;
  const progress = totalMs > 0 ? 1 - remaining / totalMs : 0;
  const touched = remaining < totalMs;

  return (
    <section className="countdown" aria-label="Таймер">
      <div className={`countdown__display${running ? ' is-running' : ''}`}>
        <svg className="countdown__ring" viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="54" className="countdown__track" />
          <circle
            cx="60"
            cy="60"
            r="54"
            className="countdown__fill"
            strokeDasharray={2 * Math.PI * 54}
            strokeDashoffset={2 * Math.PI * 54 * (1 - progress)}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div className="countdown__time" role="timer" aria-live="off">
          {mm}:{String(ss).padStart(2, '0')}
        </div>
        <div className="countdown__hint">{running ? 'идёт отсчёт' : touched && remaining > 0 ? 'пауза' : 'осталось'}</div>
      </div>
      <div className="countdown__buttons">
        {running ? (
          <button type="button" className="btn btn--secondary btn--lg" onClick={pause}>
            <Icon name="pause" /> Пауза
          </button>
        ) : (
          <button type="button" className="btn btn--primary btn--lg" onClick={start} disabled={disabled}>
            <Icon name="play" /> Старт
          </button>
        )}
        {!running && touched && remaining > 0 && (
          <button type="button" className="btn btn--ghost" onClick={reset}>
            <Icon name="restart" size={18} /> Сначала
          </button>
        )}
      </div>
    </section>
  );
}
