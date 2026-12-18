import { useEffect, useRef, useState } from 'react';
import { formatDuration, resolveAssetUrl } from '../domain/program';
import type { AudioRef } from '../domain/types';
import { Icon } from './ui';

export function AudioPlayer({ audio }: { audio: AudioRef }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const src = resolveAssetUrl(audio.src);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onTime = () => setCurrent(el.currentTime);
    const onMeta = () => setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onError = () => {
      setError(true);
      setPlaying(false);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('durationchange', onMeta);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onPause);
    el.addEventListener('error', onError);
    return () => {
      el.pause();
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('durationchange', onMeta);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onPause);
      el.removeEventListener('error', onError);
    };
  }, [src]);

  const play = () => {
    setError(false);
    void ref.current?.play().catch(() => setError(true));
  };
  const pause = () => ref.current?.pause();
  const restart = () => {
    const el = ref.current;
    if (!el) return;
    el.currentTime = 0;
    play();
  };
  const seek = (value: number) => {
    if (ref.current && duration > 0) ref.current.currentTime = value;
  };

  return (
    <section className="audio" aria-label="Аудиопример">
      <audio ref={ref} preload="metadata">
        <source src={src} type={audio.mime_type ?? undefined} />
      </audio>
      <div className="audio__controls">
        {playing ? (
          <button type="button" className="icon-btn icon-btn--solid" onClick={pause} aria-label="Пауза">
            <Icon name="pause" />
          </button>
        ) : (
          <button type="button" className="icon-btn icon-btn--solid" onClick={play} aria-label="Воспроизвести">
            <Icon name="play" />
          </button>
        )}
        <button type="button" className="icon-btn" onClick={restart} aria-label="Прослушать сначала">
          <Icon name="restart" />
        </button>
        <input
          className="audio__seek"
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(current, duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Позиция воспроизведения"
          disabled={!duration}
        />
        <span className="audio__time">
          {formatDuration(Math.floor(current))}
          {duration ? ` / ${formatDuration(Math.round(duration))}` : ''}
        </span>
      </div>
      {error && <p className="audio__error">Не удалось воспроизвести аудио.</p>}
    </section>
  );
}
