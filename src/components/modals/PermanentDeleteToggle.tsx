import StyledCheckbox from '../ui/StyledCheckbox';
import { useAppSettingsContext } from '../../context/UIContext';

interface Props {
  checked: boolean;
  onChange: (next: boolean) => void;
  language: 'en' | 'de';
}

/**
 * Opt-out of the trash for one delete. Renders nothing while the trash is off —
 * there is nothing to bypass then, and a checkbox that changes no behaviour
 * reads as if it did.
 */
export default function PermanentDeleteToggle({ checked, onChange, language }: Props) {
  const isEn = language === 'en';
  const { appSettings } = useAppSettingsContext();
  if (!appSettings.trashEnabled) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
      <StyledCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="cursor-pointer select-none" onClick={() => onChange(!checked)}>
        {isEn ? 'Delete permanently (skip the trash)' : 'Unwiderruflich löschen (ohne Papierkorb)'}
      </span>
    </div>
  );
}
