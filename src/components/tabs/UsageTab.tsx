import { RefreshCw, FileCode2, CircleCheck, CirclePause, Copy, ExternalLink, Link2, Settings2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { copyToClipboard } from '../../utils/clipboard';
import type { ScriptUsage, CustomUsage } from '../../api/iobroker';

interface UsageTabProps {
  language: 'en' | 'de';
  adminBaseUrl: string;
  scriptUsages: ScriptUsage[] | undefined;
  scriptsFetching: boolean;
  refetchScripts: () => void;
  aliasUsages: string[];
  customUsages: CustomUsage[];
  onNavigateToAlias: (aliasId: string) => void;
}

export default function UsageTab({
  language, adminBaseUrl, scriptUsages, scriptsFetching, refetchScripts, aliasUsages, customUsages, onNavigateToAlias,
}: UsageTabProps) {
  const isEn = language === 'en';
  const showToast = useToast();

  function copyIdSegment(fullId: string) {
    const name = fullId.split('.').pop() ?? fullId;
    copyToClipboard(name).then(() => showToast(name, 'success')).catch(() => {});
  }

  return (
    <div className="px-5 py-4 flex flex-col gap-5 overflow-y-auto flex-1">
      {/* Alias references */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <Link2 size={13} className="text-gray-400 dark:text-gray-500 shrink-0" />
          <h3 className="text-xs font-medium text-gray-600 dark:text-gray-300">
            {isEn ? 'Alias references' : 'Alias-Referenzen'}
          </h3>
        </div>
        {aliasUsages.length === 0 ? (
          <p className="text-xs text-gray-400 dark:text-gray-500 pl-[19px]">
            {isEn ? 'No alias points to this datapoint.' : 'Kein Alias zeigt auf diesen Datenpunkt.'}
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {aliasUsages.map((aliasId) => (
              <div key={aliasId} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                <button
                  onClick={() => onNavigateToAlias(aliasId)}
                  className="font-mono text-[11px] text-gray-600 dark:text-gray-300 truncate flex-1 text-left underline decoration-dotted hover:text-blue-500 dark:hover:text-blue-400 transition-colors"
                  title={isEn ? 'Open this alias in the editor' : 'Diesen Alias im Editor öffnen'}
                >
                  {aliasId}
                </button>
                <button
                  onClick={() => copyIdSegment(aliasId)}
                  className="shrink-0 p-1 rounded text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  title={isEn ? 'Copy ID' : 'ID kopieren'}
                >
                  <Copy size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Custom-field references */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <Settings2 size={13} className="text-gray-400 dark:text-gray-500 shrink-0" />
          <h3 className="text-xs font-medium text-gray-600 dark:text-gray-300">
            {isEn ? 'Custom-field references' : 'Custom-Feld-Referenzen'}
          </h3>
        </div>
        {customUsages.length === 0 ? (
          <p className="text-xs text-gray-400 dark:text-gray-500 pl-[19px]">
            {isEn ? 'No object references this ID in its custom settings.' : 'Kein Objekt referenziert diese ID in seinen Custom-Einstellungen.'}
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {customUsages.map((c) => (
              <div key={c.objectId} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-200 truncate">{c.name}</span>
                  <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500 truncate">{c.objectId}</span>
                  <span className="text-[10px] text-gray-400 dark:text-gray-600">{c.instances.join(', ')}</span>
                </div>
                <button
                  onClick={() => copyIdSegment(c.objectId)}
                  className="shrink-0 p-1.5 rounded text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  title={isEn ? 'Copy ID' : 'ID kopieren'}
                >
                  <Copy size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-gray-400 dark:text-gray-600">
          {isEn
            ? 'Results are text matches over custom settings — false positives possible.'
            : 'Ergebnisse sind Textsuchen über Custom-Einstellungen — falsch-positive möglich.'}
        </p>
      </div>

      {/* Scripts */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <FileCode2 size={13} className="text-gray-400 dark:text-gray-500 shrink-0" />
            <h3 className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {isEn ? 'Scripts' : 'Skripte'}
            </h3>
          </div>
          <button
            onClick={() => refetchScripts()}
            disabled={scriptsFetching}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-40"
            title={isEn ? 'Reload' : 'Neu laden'}
          >
            <RefreshCw size={11} className={scriptsFetching ? 'animate-spin' : ''} />
            {isEn ? 'Reload' : 'Neu laden'}
          </button>
        </div>
        {scriptsFetching && !scriptUsages && (
          <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500 pl-[19px]">
            <RefreshCw size={13} className="animate-spin" />
            {isEn ? 'Searching scripts…' : 'Skripte werden durchsucht…'}
          </div>
        )}
        {scriptUsages && scriptUsages.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-gray-400 dark:text-gray-500">
            <FileCode2 size={24} className="opacity-30" />
            <span className="text-xs">{isEn ? 'No scripts found that reference this ID.' : 'Keine Skripte gefunden, die diese ID referenzieren.'}</span>
          </div>
        )}
        {scriptUsages && scriptUsages.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {scriptUsages.map((s) => (
              <div key={s.scriptId} className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                {s.enabled
                  ? <CircleCheck size={14} className="text-green-500 shrink-0" />
                  : <CirclePause size={14} className="text-gray-400 dark:text-gray-500 shrink-0" />
                }
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-200 truncate">{s.scriptName}</span>
                  <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500 truncate">{s.scriptId}</span>
                  {s.engineType && (
                    <span className="text-[10px] text-gray-400 dark:text-gray-600">{s.engineType}</span>
                  )}
                </div>
                <button
                  onClick={() => copyIdSegment(s.scriptId)}
                  className="shrink-0 p-1.5 rounded text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  title={isEn ? 'Copy script ID' : 'Skript-ID kopieren'}
                >
                  <Copy size={13} />
                </button>
                <a
                  href={`${adminBaseUrl}/#tab-javascript`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 p-1.5 rounded text-gray-400 hover:text-blue-500 dark:text-gray-500 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                  title={isEn ? 'Open JavaScript tab in Admin' : 'JavaScript-Tab im Admin öffnen'}
                >
                  <ExternalLink size={13} />
                </a>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-gray-400 dark:text-gray-600">
          {isEn
            ? 'Results are text matches — false positives possible (comments, strings, dead code).'
            : 'Ergebnisse sind Textsuchen — falsch-positive möglich (Kommentare, Strings, toter Code).'}
        </p>
      </div>

      {/* Known limitation */}
      <p className="text-[11px] text-gray-400 dark:text-gray-600 pt-1 border-t border-gray-200 dark:border-gray-700">
        {isEn
          ? 'Not covered: VIS views, Node-RED flows, Blockly, and other adapter configuration stored outside the object tree — not reachable through the REST API.'
          : 'Nicht erfasst: VIS-Views, Node-RED-Flows, Blockly und andere Adapter-Konfiguration außerhalb des Objektbaums — über die REST-API nicht einsehbar.'}
      </p>
    </div>
  );
}
