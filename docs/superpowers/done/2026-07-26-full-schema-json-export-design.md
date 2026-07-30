# Vollständiges Feld-Schema im JSON-Export

**Datum:** 2026-07-26
**Status:** Design abgenommen

## Ziel

Der JSON-Export soll jedes Feld ausgeben, das ein ioBroker-Objekt in dieser App haben kann — auch die, die im konkreten Objekt fehlen. Wer eine Exportdatei öffnet, sieht die vollständige Struktur und kann fehlende Werte direkt eintragen, statt die Feldnamen erst nachschlagen zu müssen.

Fehlende Felder werden als `null` ausgegeben. Der Import entfernt `null` wieder, damit der Weg Export → Bearbeiten → Import keine Leerwerte in die ioBroker-Objekte schreibt.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Welche Feldmenge? | Fixes Schema aus `src/types/iobroker.ts` (`IoBrokerObject` + `IoBrokerObjectCommon`) |
| Platzhalter für fehlende Felder? | Durchgehend `null` |
| Geltungsbereich? | Immer, alle JSON-Pfade (ursprünglich vier geplant, ein fünfter kam durch Review dazu, siehe unten). Kein Setting. CSV unverändert |
| Import? | `importDatapoints()` entfernt `null` rekursiv vor dem PUT |
| Unbekannte Felder? | Bleiben erhalten, hinter den Schema-Feldern |
| `enums`? | Wird überall entfernt (abgeleitete Daten, kein Teil des Objekts) |

## Ausgangslage

Vier Stellen bauen heute jeweils eigenhändig `result[id] = obj`:

- `src/components/statelist/StateList.tsx:620` — `handleExport('json')`, Toolbar-Download
- `src/components/statelist/StateList.tsx:665` — `handleCopyJson`, Zwischenablage
- `src/components/statelist/StateList.tsx:676` — `exportDatapointsToJson`, Kontextmenü
- `src/components/StateTree.tsx:96` — `exportSubtree`, Teilbaum-Download

Die drei StateList-Pfade strippen `enums` per Destructuring, der Tree-Pfad nicht. Der Tree-Pfad überspringt außerdem IDs ohne Objekt.

**Nachtrag (Review nach Task 5):** Eine fünfte Stelle mit demselben Muster wurde übersehen — `src/components/modals/StateListModals.tsx`, Kontextmenü-Eintrag „Copy datapoint as JSON". Sie ist in der Tabelle unter „Änderungen an den Call-Sites" nachgetragen und wurde in Task 5b des Implementierungsplans auf `buildExportPayload` umgestellt.

Der Import PUTet in `src/api/iobroker.ts:1701` den geparsten JSON-Body unverändert an `/object/<id>`.

## Architektur

### Neues Modul: `src/utils/exportSchema.ts`

IO-frei, keine React-Imports, wie `utils/aliasFormula.ts` und `api/dbBackup.ts`.

```ts
// Reihenfolge = Deklarationsreihenfolge in types/iobroker.ts
export const COMMON_SCHEMA_KEYS = [
  'name','type','role','unit','read','write','min','max','step','states',
  'custom','desc','members','smartName','alias','enabled','supportCustoms',
  'source','engineType','icon',
] as const;

export const OBJECT_SCHEMA_KEYS = ['_id','type','common','native','from','user','ts'] as const;

/** Objekt auf volles Schema auffüllen. Fehlende Felder = null, unbekannte Felder bleiben erhalten. */
export function applyExportSchema(obj: IoBrokerObject | undefined, id: string): Record<string, unknown>;

/** Record<id, obj> → Record<id, volles Schema>. Einziger Einstiegspunkt der Call-Sites. */
export function buildExportPayload(ids: string[], objects: Record<string, IoBrokerObject>): Record<string, unknown>;

/** null-Werte rekursiv aus Objekten entfernen. Array-Elemente bleiben unangetastet. */
export function stripNulls<T>(value: T): T;
```

### Regeln von `applyExportSchema`

1. `_id` ist immer der Map-Key — auch wenn `obj._id` abweicht oder `obj` fehlt.
2. `enums` wird verworfen.
3. Schema-Keys kommen zuerst, in der Reihenfolge der Konstanten. Fehlt ein Key oder ist er `undefined`, steht `null` da.
4. Echte Werte bleiben unangetastet, auch die falsy: `false`, `0`, `''`, `[]`, `{}`.
5. Danach folgt jeder Key des Originalobjekts, der nicht im Schema steht (`acl`, `common.def`, `common.color`, …), mit unverändertem Wert. Diese Werte werden nicht in der Tiefe aufgefüllt.
6. `common.alias`, `common.states`, `common.custom` und `native` bekommen nur einen Platzhalter auf oberster Ebene (`null`), keine verschachtelte Auffüllung.
7. Fehlt `objects[id]` ganz, entsteht ein vollständiges Schema mit `null` in allen Feldern außer `_id`.

### `stripNulls`

Rekursiv über Objekte: Keys mit Wert `null` fallen weg. Arrays werden elementweise durchlaufen, aber `null`-Elemente bleiben — ein Index-Shift wäre schlimmer als ein `null`. Andere Werte bleiben unverändert.

## Änderungen an den Call-Sites

| Datei | Funktion | Änderung |
|---|---|---|
| `StateList.tsx:620` | `handleExport('json')` | JSON-Zweig nutzt `buildExportPayload(allIds, objects)`; Schleife und `enums`-Destructuring entfallen. CSV-Zweig unberührt |
| `StateList.tsx:665` | `handleCopyJson` | dito, Ergebnis geht an `copyText` |
| `StateList.tsx:676` | `exportDatapointsToJson` | dito, Dateiname unverändert |
| `StateTree.tsx:96` | `exportSubtree` | `out`-Schleife entfällt |
| `StateListModals.tsx` | Kontextmenü „Copy datapoint as JSON" | dito, Ergebnis geht an `copyText` (Nachtrag, Task 5b) |
| `api/iobroker.ts:1709` | `importDatapoints` | `body: JSON.stringify(stripNulls({ ...obj, _id: id }))` |

Die ID-Auswahl (`checkedIds.size > 0 ? [...checkedIds] : (exportIds ?? ids)`) bleibt an allen drei StateList-Stellen unverändert.

**Verhaltensänderung im Tree-Export:** Bisher wurden IDs ohne Objekt übersprungen und ein leeres Ergebnis brach den Export ab. Künftig bekommt jede ID einen Eintrag (Regel 7); der `Object.keys(out).length === 0`-Guard greift nur noch bei leerer ID-Liste.

Der `null`-Strip im Import gilt automatisch für alle Eingabewege (Datei, Paste, Drag & Drop), weil alle über `importDatapoints()` laufen.

## Beispiel

Objekt in ioBroker:

```json
{ "_id": "hm-rpc.0.ABC.1.STATE", "type": "state",
  "common": { "name": "Licht", "type": "boolean", "role": "switch", "read": true, "write": true },
  "native": {} }
```

Export:

```json
{
  "hm-rpc.0.ABC.1.STATE": {
    "_id": "hm-rpc.0.ABC.1.STATE",
    "type": "state",
    "common": {
      "name": "Licht", "type": "boolean", "role": "switch", "unit": null,
      "read": true, "write": true, "min": null, "max": null, "step": null,
      "states": null, "custom": null, "desc": null, "members": null,
      "smartName": null, "alias": null, "enabled": null, "supportCustoms": null,
      "source": null, "engineType": null, "icon": null
    },
    "native": {},
    "from": null, "user": null, "ts": null
  }
}
```

Re-Import PUTet wieder exakt das Ausgangsobjekt.

## Tests

Neu: `src/utils/exportSchema.test.ts` (Vitest, kein DOM).

**`applyExportSchema`**
- Vollständiges Objekt → alle 20 `common`-Keys und 7 Top-Level-Keys vorhanden, `Object.keys()` in Schema-Reihenfolge
- Minimalobjekt → fehlende Keys sind `null`, vorhandene unverändert
- Falsy-Erhalt: `read: false`, `min: 0`, `unit: ''` bleiben erhalten
- Unbekannte Felder (`acl`, `common.def`) überleben und stehen hinter den Schema-Keys
- `enums` wird entfernt
- Fehlendes Objekt → alles `null` außer `_id`
- `obj._id !== id` → der Map-Key gewinnt

**`stripNulls`**
- Verschachteltes `null` in `common` und `native` verschwindet
- `false`, `0`, `''`, `[]`, `{}` bleiben
- `[1, null, 2]` bleibt unverändert
- Round-trip: `stripNulls(applyExportSchema(obj, id))` ist deep-equal zum Original ohne `enums`

**`buildExportPayload`**
- ID-Reihenfolge der Eingabe bleibt erhalten
- Leere ID-Liste ergibt `{}`

Keine neuen Component-Tests für StateList und StateTree — die Logik liegt vollständig in der Util, die Call-Sites sind Einzeiler. `useObjectMutations.test.tsx` prüft den PUT-Body von `importDatapoints` derzeit nicht; falls beim Umsetzen doch eine Assertion auf den Body auftaucht, muss sie auf den gestrippten Body gezogen werden.

## Dokumentation

Über den `updating-user-docs`-Skill:

- `HelpModal.tsx:355` ff. (EN + DE): JSON-Export enthält alle Felder, leere als `null`; Import ignoriert `null`
- `docs/features.md` — Export/Import-Abschnitt
- README, sofern der Export dort beschrieben ist
- `CLAUDE.md`, Abschnitt „Key Patterns": ein Eintrag zu `utils/exportSchema.ts` und dem `null`-Strip im Import

## Risiken

- **Dateigröße:** rund 20 zusätzliche Keys pro Datenpunkt. Gemessen an 70 echten `0_userdata.0.*`-States: pretty-printed +341 B pro Datenpunkt, +60 % gegenüber dem alten Format (39,6 KB → 63,4 KB). Bei 10 000 Datenpunkten also grob +3,4 MB. Bewusst akzeptiert, Vollständigkeit ist das Ziel.
- **Zwischenablage:** Copy-JSON wächst genauso; bei großen Auswahlen spürbar. Keine Gegenmaßnahme.
- **Fremde Importziele:** Wer die Datei in ein anderes Werkzeug lädt (ioBroker-Admin, eigene Skripte), bekommt eventuell `null` in die Objekte. Wird in der Hilfe erwähnt, nicht technisch verhindert.
- **Schema-Drift:** Ein neues Feld in `IoBrokerObjectCommon` ohne Eintrag in `COMMON_SCHEMA_KEYS` landet im Zweig für unbekannte Felder — kein Fehler, aber ohne Platzhalter. TypeScript kann Interface-Keys zur Laufzeit nicht prüfen; der Test hält die Liste sichtbar.

## Nicht-Ziele

- CSV-Spalten erweitern
- Verschachtelte Platzhalter (`common.alias.id` und ähnliche)
- Ein Setting zum Abschalten
- Ein Schema für `native` (adapterspezifisch, nicht typisierbar)
- Änderungen an `api/dbBackup.ts` (rohe `ts_*`-Zeilen, anderes Format)
