import { AlertTriangle, X } from 'lucide-react';
import { useAppSettingsContext } from '../../context/UIContext';

/**
 * Red "acts directly on the database" banner shown at the top of the DB modals.
 * Hidden entirely when `appSettings.showDbWarning` is off; the X turns that
 * setting off permanently (Settings → Display brings it back).
 */
export function DbWarningBanner({ isEn }: { isEn: boolean }) {
  const { appSettings, persistSettings } = useAppSettingsContext();
  if (!appSettings.showDbWarning) return null;

  return (
    <div className="shrink-0 flex items-center gap-2 px-5 py-2 bg-red-50 dark:bg-red-900/20 border-b border-red-200 dark:border-red-800">
      <AlertTriangle size={14} className="text-red-500 shrink-0" />
      <span className="text-xs font-semibold text-red-700 dark:text-red-300">
        {isEn
          ? 'Warning: changes and deletions made here act directly on the database and cannot be undone.'
          : 'Achtung: Änderungen und Löschungen hier wirken direkt auf die Datenbank und können nicht rückgängig gemacht werden.'}
      </span>
      <button
        onClick={() => persistSettings({ ...appSettings, showDbWarning: false })}
        title={isEn
          ? 'Hide this warning (re-enable in Settings → Display)'
          : 'Warnung ausblenden (in Einstellungen → Anzeige wieder aktivierbar)'}
        className="ml-auto shrink-0 p-1 rounded text-red-400 hover:text-red-700 dark:hover:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/40"
      >
        <X size={14} />
      </button>
    </div>
  );
}
