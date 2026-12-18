import { useRef, useState } from 'react';
import { Icon } from '../components/ui';
import { APP_VERSION } from '../config';
import { exportBackup, importBackup, parseBackup } from '../db/backup';
import { formatFullDate } from '../domain/date';
import { useApp } from '../state/AppContext';
import { promptInstall, usePwa } from '../state/pwa';

export function SettingsScreen() {
  const app = useApp();
  const pwa = usePwa();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const blocks = app.program.blocks.length;
  const exercises = app.program.blocks.reduce((n, b) => n + b.exercises.length, 0);
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  const onExport = async () => {
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `voice-backup-${app.today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage({ kind: 'ok', text: `Резервная копия сохранена: ${backup.dailyProgress.length} записей, ${backup.attempts.length} попыток.` });
    } catch (e) {
      setMessage({ kind: 'error', text: `Не удалось экспортировать: ${(e as Error).message}` });
    }
  };

  const onImport = async (file: File) => {
    try {
      const backup = parseBackup(JSON.parse(await file.text()));
      const ok = window.confirm(
        `Восстановить данные из копии от ${new Date(backup.exportedAt).toLocaleString('ru-RU')}?\n\nТекущая история на этом устройстве будет заменена.`,
      );
      if (!ok) return;
      await importBackup(backup);
      await app.reload();
      setMessage({ kind: 'ok', text: 'Данные восстановлены из резервной копии.' });
    } catch (e) {
      setMessage({ kind: 'error', text: `Не удалось импортировать: ${(e as Error).message}` });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="screen screen--narrow settings">
      <h1 className="screen__title">Настройки</h1>

      <section className="card settings__section">
        <h2>Программа</h2>
        <dl className="kv">
          <div><dt>Версия программы</dt><dd>{app.program.program_version}</dd></div>
          <div><dt>Версия схемы</dt><dd>{app.program.schema_version}</dd></div>
          <div><dt>Блоков / упражнений</dt><dd>{blocks} / {exercises}</dd></div>
          <div><dt>Начало программы</dt><dd>{formatFullDate(app.settings.programStartDate)}</dd></div>
          <div><dt>Ревизий программы</dt><dd>{app.revisions.length}</dd></div>
        </dl>
        {app.offlineProgram && <p className="note">Сейчас используется сохранённая копия программы (нет связи с сервером).</p>}
        {app.programChanged && <p className="note note--ok">Программа обновлена. История выполнения сохранена.</p>}
        {app.issues.length > 0 && (
          <details className="issues" open={app.issues.some((i) => i.level === 'error')}>
            <summary>Замечания к файлу программы ({app.issues.length})</summary>
            <ul>
              {app.issues.map((i, idx) => (
                <li key={idx} className={`issue issue--${i.level}`}>
                  <code>{i.path || 'program.json'}</code> {i.message}
                </li>
              ))}
            </ul>
          </details>
        )}
        <button type="button" className="btn btn--secondary" onClick={() => void app.reload()}>
          <Icon name="restart" size={18} /> Проверить обновление программы
        </button>
      </section>

      <section className="card settings__section">
        <h2>Данные</h2>
        <p className="muted">Вся история хранится только на этом устройстве. Сохраняйте резервную копию, чтобы не потерять прогресс.</p>
        <div className="settings__actions">
          <button type="button" className="btn btn--primary" onClick={() => void onExport()}>
            <Icon name="download" size={18} /> Экспорт в JSON
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={18} /> Импорт копии
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImport(f);
            }}
          />
        </div>
        {message && <p className={`note ${message.kind === 'ok' ? 'note--ok' : 'note--error'}`}>{message.text}</p>}
      </section>

      <section className="card settings__section">
        <h2>Приложение</h2>
        <dl className="kv">
          <div><dt>Версия приложения</dt><dd>{APP_VERSION}</dd></div>
          <div><dt>Офлайн-режим</dt><dd>{'serviceWorker' in navigator && navigator.serviceWorker.controller ? 'готов' : 'после перезагрузки'}</dd></div>
        </dl>
        {pwa.installed ? (
          <p className="muted">Приложение установлено.</p>
        ) : pwa.installEvent ? (
          <button type="button" className="btn btn--primary" onClick={() => void promptInstall()}>
            Установить на устройство
          </button>
        ) : (
          <p className="muted">
            {isIos
              ? 'Чтобы установить: откройте меню «Поделиться» в Safari и выберите «На экран “Домой”».'
              : 'Чтобы установить, выберите «Установить приложение» или «Добавить на главный экран» в меню браузера.'}
          </p>
        )}
      </section>
    </div>
  );
}
