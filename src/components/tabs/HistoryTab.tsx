import { Maximize2 } from 'lucide-react';
import HistoryChart from '../history/HistoryChart';
import type { IoBrokerObject } from '../../types/iobroker';

interface HistoryTabProps {
  id: string;
  obj: IoBrokerObject;
  language: 'en' | 'de';
  dateFormat: 'de' | 'us' | 'iso';
  onOpenHistory?: () => void;
}

export default function HistoryTab({ id, obj, language, dateFormat, onOpenHistory }: HistoryTabProps) {
  const isEn = language === 'en';
  return (
    <div className="px-4 py-3 overflow-y-auto flex-1 flex flex-col gap-1">
      <HistoryChart
        stateId={id}
        unit={obj.common?.unit}
        fillHeight
        language={language}
        dateFormat={dateFormat}
        statsAction={onOpenHistory ? (
          <button
            // Opens the modal on top of the editor and leaves it standing
            // (B-27). Closing first is a leftover from the days when the editor
            // was itself a full-screen dialog; the drawer is a layout column,
            // and its Escape handler already stands down for stacked dialogs
            // via `hasOpenModal()`. On the dialog surface both run through the
            // `ui/Modal` shell, where mount order puts the later HistoryModal
            // on top and `useModalStack` gives it Escape.
            onClick={onOpenHistory}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-sm"
            title={isEn ? 'Open in history modal' : 'Im History-Modal öffnen'}
          >
            <Maximize2 size={13} />
            {isEn ? 'Fullscreen' : 'Vollbild'}
          </button>
        ) : undefined}
      />
    </div>
  );
}
