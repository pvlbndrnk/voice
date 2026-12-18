import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AUDIO_CACHE, PROGRAM_URL } from '../config';
import * as repo from '../db/repo';
import { todayKey } from '../domain/date';
import { resolveAssetUrl, validateProgram, type ProgramIssue } from '../domain/program';
import { planForDate } from '../domain/schedule';
import type { AppSettings, DailyExerciseProgress, DateKey, PlannedBlock, Program, ProgramRevision } from '../domain/types';

interface Ready {
  status: 'ready';
  program: Program;
  settings: AppSettings;
  revisions: ProgramRevision[];
  issues: ProgramIssue[];
  programChanged: boolean;
  offlineProgram: boolean;
  today: DateKey;
  todayPlan: PlannedBlock[];
  todayProgress: Map<string, DailyExerciseProgress>;
  refreshToday: () => Promise<void>;
  reload: () => Promise<void>;
}

type AppState = { status: 'loading' } | { status: 'error'; message: string; issues: ProgramIssue[] } | Ready;

const AppContext = createContext<AppState>({ status: 'loading' });

async function fetchProgram(): Promise<{ program: Program | null; issues: ProgramIssue[]; offline: boolean }> {
  let raw: unknown;
  try {
    const res = await fetch(resolveAssetUrl(PROGRAM_URL), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    raw = await res.json();
  } catch (e) {
    return {
      program: null,
      offline: true,
      issues: [{ level: 'warning', path: PROGRAM_URL, message: `Не удалось загрузить программу (${(e as Error).message}) — используется сохранённая копия` }],
    };
  }
  const { program, issues } = validateProgram(raw);
  return { program, issues, offline: false };
}

/** Puts every audio file of the program into the cache so it plays offline. */
async function warmAudioCache(program: Program) {
  if (!('caches' in window)) return;
  const urls = program.blocks.flatMap((b) => b.exercises.flatMap((e) => (e.audio ? [resolveAssetUrl(e.audio.src)] : [])));
  if (urls.length === 0) return;
  try {
    const cache = await caches.open(AUDIO_CACHE);
    for (const url of urls) {
      if (!(await cache.match(url))) {
        const res = await fetch(url);
        if (res.ok && res.status === 200) await cache.put(url, res);
      }
    }
  } catch {
    // Offline or quota exceeded: the service worker will cache on first play.
  }
}

function useToday(): DateKey {
  const [today, setToday] = useState(todayKey);
  useEffect(() => {
    const check = () => setToday((prev) => {
      const now = todayKey();
      return now === prev ? prev : now;
    });
    const id = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}

interface Loaded {
  program: Program;
  settings: AppSettings;
  revisions: ProgramRevision[];
  issues: ProgramIssue[];
  programChanged: boolean;
  offlineProgram: boolean;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const today = useToday();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ message: string; issues: ProgramIssue[] } | null>(null);
  const [todayProgress, setTodayProgress] = useState<Map<string, DailyExerciseProgress> | null>(null);
  const todayRef = useRef(today);
  todayRef.current = today;

  const inFlight = useRef<Promise<void> | null>(null);

  const load = useCallback(() => {
    // Concurrent loads (e.g. StrictMode double effects) would race on creating the first revision.
    inFlight.current ??= doLoad().finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, []);

  const doLoad = async () => {
    const fetched = await fetchProgram();
    try {
      const res = await repo.initialize(fetched.program, todayKey());
      setLoaded({
        program: res.program,
        settings: res.settings,
        revisions: res.revisions,
        issues: fetched.issues,
        programChanged: res.programChanged,
        offlineProgram: fetched.offline || !fetched.program,
      });
      setError(null);
      void warmAudioCache(res.program);
    } catch (e) {
      setError({ message: e instanceof repo.NoProgramError ? 'Не удалось загрузить программу упражнений. Проверьте подключение к интернету и файл program.json.' : String(e), issues: fetched.issues });
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const refreshToday = useCallback(async () => {
    setTodayProgress(await repo.getProgressForDate(todayRef.current));
  }, []);

  useEffect(() => {
    if (loaded) void refreshToday();
  }, [loaded, today, refreshToday]);

  const todayPlan = useMemo(
    () => (loaded ? planForDate(loaded.program, loaded.settings.programStartDate, today) : []),
    [loaded, today],
  );

  const value: AppState = useMemo(() => {
    if (error) return { status: 'error', ...error };
    if (!loaded || !todayProgress) return { status: 'loading' };
    return { status: 'ready', ...loaded, today, todayPlan, todayProgress, refreshToday, reload: load };
  }, [error, loaded, todayProgress, today, todayPlan, refreshToday, load]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppState(): AppState {
  return useContext(AppContext);
}

export function useApp(): Ready {
  const state = useContext(AppContext);
  if (state.status !== 'ready') throw new Error('App is not ready');
  return state;
}
