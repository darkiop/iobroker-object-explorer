import ConfirmDialog from './ConfirmDialog';

interface Props {
  estimatedBytes: number;
  capMB: number;
  /** Deletes anyway, without writing a trash entry. */
  onProceed: () => void;
  onCancel: () => void;
  language: 'en' | 'de';
}

function mb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export default function TrashCapDialog({ estimatedBytes, capMB, onProceed, onCancel, language }: Props) {
  const isEn = language === 'en';
  return (
    <ConfirmDialog
      language={language}
      title={isEn ? 'Too large for the trash' : 'Zu groß für den Papierkorb'}
      message={isEn
        ? `This delete would store about ${mb(estimatedBytes)} in the trash, over the ${capMB} MB limit.`
        : `Diese Löschung würde etwa ${mb(estimatedBytes)} im Papierkorb ablegen — mehr als das Limit von ${capMB} MB.`}
      description={isEn
        ? 'You can delete anyway; no trash entry will be created and the data cannot be restored from the app.'
        : 'Du kannst trotzdem löschen; es wird kein Papierkorb-Eintrag angelegt und die Daten sind aus der App nicht wiederherstellbar.'}
      confirmLabel={isEn ? 'Delete without trash entry' : 'Ohne Papierkorb löschen'}
      onConfirm={onProceed}
      onCancel={onCancel}
    />
  );
}
