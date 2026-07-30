# Papierkorb für gelöschte Objekte und History-Daten

**Datum:** 2026-07-29
**Status:** Design abgenommen

## Ziel

Gelöschte Daten sollen im Browser zwischengespeichert und per Klick wiederherstellbar sein. Zwei Arten von Einträgen:

1. **Objekte** aus dem StateTree — gelöscht über Kontextmenü, Multi-Delete, ObjectEditModal, Subtree-Delete oder Enum-Manager.
2. **History-Daten** aus der sql.0-Datenbank — gelöscht über Delete-all, 3-Monats-Purge, Dedupe oder Orphan-Delete.

Ein `TrashModal` listet beide Arten auf. Jede Zeile hat einen Restore-Button.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Speicherort | IndexedDB, eigene Datenbank `iobroker-explorer-trash`. Kein localStorage — ein Purge kann Millionen Rows umfassen und sprengt die ~5-MB-Quota |
| Abfangpunkt | React-Query-Mutation-Hooks (`useObjectMutations`, `useEnumMutations`, `useDbBackup`), nicht die API-Schicht und nicht die Call-Sites |
| History-Payload-Format | Unverändert das `Dump`-Format aus `src/api/dbBackup.ts` |
| Abgedeckte Löschpfade | Alle: alle Objekt-Löschpfade, Subtree-Delete, Enum-Löschen, alle vier History-DB-Aktionen |
| Aufbewahrung | Alter (`trashRetentionDays`, Default 30) **und** Größe (`trashMaxMB`, Default 200), beides konfigurierbar |
| Konflikt beim Restore | Vorab prüfen, bei belegter ID warnen und Überschreiben zur Wahl stellen |
| Verhältnis zum Datei-Download | Beide Senken unabhängig schaltbar; Rows werden einmal gelesen und in beide geschrieben |
| Fehlerregel | Jede *aktivierte* Senke muss erfolgreich sein, sonst bricht die Löschaktion ab |

## Ausgangslage

**Objekt-Löschen** läuft über zwei Mutationen in `src/hooks/useObjectMutations.ts` — `useDeleteObject` (Zeile 157) und `useDeleteSubtree` (Zeile 175) — plus `useDeleteEnum` in `src/hooks/useEnumMutations.ts` (Zeile 192). Sie rufen `deleteObject` / `deleteObjectsMany` aus `src/api/iobroker.ts` und räumen anschließend den `allObjects`-Query-Cache auf. Ein Restore ist heute nicht möglich; das Objekt ist weg.

Für Multi-Delete gibt es **keinen** eigenen Hook: `handleDeleteAll` in `src/components/statelist/StateList.tsx` (Zeile 558) ruft `deleteObject.mutateAsync` N-mal in einem `Promise.all`. Das ist für dieses Feature relevant, siehe unten.

**History-Löschen** ist bereits abgesichert: bei aktivem `dbBackupBeforeDelete` lädt die App vor jeder der vier destruktiven DB-Aktionen einen JSON-Dump der betroffenen Rows herunter. Schlägt der Export fehl, wird nichts gelöscht. Das Format liegt IO-frei in `src/api/dbBackup.ts`, der Ablauf in `src/hooks/useDbBackup.ts`, das Zurückschreiben in `DbBackupModal` per `INSERT IGNORE`. Die Lücke: der Dump landet als Datei auf der Platte, der Weg zurück verlangt einen Datei-Picker.

**Storage** in der App: localStorage für Settings und Filter, IndexedDB (`iobroker-explorer-cache`) für den Objekt-Cache.

## Architektur

Die Zweiteilung von `dbBackup.ts` / `useDbBackup.ts` wird gespiegelt:

- **`src/api/trash.ts`** — IO-frei. Typen, Entry-Bau, Größenschätzung, Verdrängungsplanung, Validierung. Hier sitzt die Logik, die falsch sein kann, und sie ist ohne Browser-Storage testbar.
- **`src/hooks/useTrash.ts`** — IndexedDB-IO, React-Query-Anbindung, Restore- und Löschoperationen.

### Warum die Mutation-Hooks als Abfangpunkt

Verworfen wurde das Abfangen in `src/api/iobroker.ts`: die API-Schicht ist bewusst IO-only ohne React-Kontext, hat den Objekt-Body nicht (bräuchte einen zusätzlichen GET, der bei bereits gelöschten Objekten scheitert) und müsste den Store über ein Modul-Singleton erreichen. Ebenfalls verworfen wurde das Abfangen pro Call-Site: über sechs Stellen, und die nächste hinzukommende Löschfunktion vergisst es.

Die Mutation-Hooks sind ein Choke-Point pro Domäne, haben den Objekt-Body über den Query-Cache und sind wie `useObjectMutations.test.tsx` testbar.

## Datenmodell

Eigene IndexedDB `iobroker-explorer-trash`, **zwei** Object Stores:

- `entries` — nur Metadaten, keyPath `id`, Index auf `deletedAt`
- `payloads` — die eigentlichen Daten, keyPath = Entry-Id

Grund für die Trennung: das Modal soll die Liste anzeigen können, ohne womöglich hunderte MB Payload zu laden. localStorage bleibt komplett außen vor — auch für den Index, sonst driften Index und Payload auseinander, wenn ein IDB-Schreibvorgang scheitert.

Ein Eintrag entspricht **einer Löschaktion**, nicht einem Objekt:

```ts
type TrashKind = 'objects' | 'history';

type TrashSource =
  | 'row' | 'multi' | 'edit-modal' | 'subtree' | 'enum'   // Objekte
  | 'delete-all' | 'purge' | 'dedupe' | 'orphan-delete';  // History

interface TrashEntryMeta {
  id: string;              // uuid
  kind: TrashKind;
  deletedAt: number;
  label: string;           // "hm-rpc.0.ABC123.1.STATE" | "javascript.0.test (47 Objekte)"
  source: TrashSource;
  itemCount: number;       // Objekte bzw. ts_*-Rows
  bytes: number;           // geschätzte Payload-Größe, Basis für den MB-Cap
  restoredAt?: number;     // gesetzt nach erfolgreichem Restore
}

interface TrashObjectsPayload { kind: 'objects'; objects: Record<string, IoBrokerObject>; }
interface TrashHistoryPayload { kind: 'history'; dump: Dump; }  // Dump aus api/dbBackup.ts

type TrashPayload = TrashObjectsPayload | TrashHistoryPayload;
```

Die History-Payload ist exakt das bestehende `Dump`-Format. `buildDump()` erzeugt es ohnehin, `prepareRestore`/`runRestore` schreiben es zurück, beides ist getestet. Damit wird der Papierkorb zur zweiten Senke neben dem Datei-Download, und „aus einer Zeile als Datei exportieren" ist `serializeDump()` plus Download.

## Schreibpfad

### Objekte

Snapshot in `onMutate` aus dem `allObjects`-Query-Cache — der Body liegt dort, kein zusätzlicher GET nötig. Geschrieben wird nach IndexedDB erst in `onSuccess`; bei fehlgeschlagenem DELETE entstünde sonst ein Papierkorb-Eintrag für ein Objekt, das noch lebt.

`useDeleteSubtree` kennt seine ID-Liste bereits selbst und erzeugt **einen** Eintrag mit N Objekten, `label` = `"javascript.0.test (47 Objekte)"`.

### Multi-Delete braucht einen neuen Hook

Würde `handleDeleteAll` unverändert bleiben, entstünden beim Löschen von 40 markierten Zeilen 40 einzelne Papierkorb-Einträge mit `source: 'row'` — die Liste wäre unbrauchbar und der Nutzer müsste 40-mal auf Wiederherstellen klicken.

Deshalb kommt ein `useDeleteObjectsMany({ ids })` in `useObjectMutations.ts` dazu, das `deleteObjectsMany(ids)` ruft, den Query-Cache in einem Durchgang aufräumt und **einen** Eintrag mit `source: 'multi'` schreibt. `handleDeleteAll` wird darauf umgestellt und verliert sein `Promise.all` über Mutationen. Das ist eine gezielte Verbesserung an genau dem Code, der hier ohnehin angefasst wird — kein darüber hinausgehendes Refactoring.

Bekannte Einschränkung, die dabei erhalten bleibt: `deleteObjectsMany` in der API-Schicht ist selbst ein `Promise.all` ohne Teilfehler-Behandlung. Bei Teilerfolg landet der ganze Batch im Papierkorb, auch die nicht gelöschten IDs. Der Restore ist idempotent (PUT desselben Bodys), die Kosten sind also null — der Eintrag zeigt aber mehr an, als tatsächlich fehlt. Das wird akzeptiert und nicht repariert; es gehört zu `deleteObjectsMany`, nicht zu diesem Feature.

### History

Choke-Point ist `emit()` in `src/hooks/useDbBackup.ts` (Zeile 124), das heute `download(dumpFilename(...), serializeDump(dump))` ruft. Neu baut `emit()` den `Dump` wie gehabt und schiebt ihn durch die aktivierten Senken. Die Rows werden weiterhin genau einmal aus der Datenbank gelesen. Alle vier Aufrufer — `exportNamed`, `exportAllTables`, `exportOrphan`, `exportRows` — profitieren ohne Änderung an ihren Call-Sites in `DbOverviewModal`, `DpValuesModal` und `OrphanValuesModal`.

### Fehlerregel

Jede *aktivierte* Senke muss erfolgreich sein, sonst bricht die Löschaktion ab. Das ist der heutige Vertrag („ein fehlgeschlagener Export bricht das Löschen ab"), erweitert auf zwei Senken. Kein Best-Effort-Papierkorb: wer den Datei-Download abschaltet und sich auf den Papierkorb verlässt, darf nicht still Daten verlieren.

## Verdrängung

Drei neue Felder in `AppSettings` (`src/context/UIContext.tsx`):

| Setting | Default | Wirkung |
|---|---|---|
| `trashEnabled` | `true` | Schaltet die Papierkorb-Senke ab |
| `trashRetentionDays` | `30` | Einträge älter als N Tage werden verworfen |
| `trashMaxMB` | `200` | Obergrenze für `Σ bytes` über alle Einträge |

Aufgeräumt wird beim App-Start und nach jedem Schreibvorgang: zuerst alles über der Altersgrenze entfernen, dann die ältesten Einträge verdrängen, bis `Σ bytes ≤ trashMaxMB`. Ein `QuotaExceededError` von IndexedDB löst einmal eine aggressive Verdrängung und einen erneuten Versuch aus; scheitert der auch, gilt es als Senken-Fehler nach obiger Regel.

**Zu großer Einzeleintrag:** ein Purge über Millionen Rows kann `trashMaxMB` allein überschreiten. Dafür existiert das Muster bereits — `DB_DUMP_MAX_ROWS` (5 Mio.) fragt heute vor dem Export explizit nach. Dieselbe Vorabprüfung wird gegen `trashMaxMB` geführt, mit derselben Dialog-Mechanik:

> Diese Löschung passt nicht in den Papierkorb (≈340 MB, Limit 200 MB).
> [Trotzdem löschen (ohne Papierkorb-Eintrag)] [Abbrechen]

Der Nutzer entscheidet, nicht die Heuristik.

## Restore

### History

`prepareRestore` / `runRestore` in `useDbBackup.ts` nehmen einen `Dump` und liefern pro Serie `ok`, `missing` oder `blocked`. Der `Dump` kommt jetzt aus dem Payload-Store statt aus einer geparsten Datei. Die beiden Nicht-ok-Fälle bleiben bestehen und sind fachlich richtig:

- **`missing`** — der Datenpunkt existiert nicht mehr in `datapoints`. Der Restore legt keine Datenpunkte an, das ist Sache des Adapters.
- **`blocked`** — bei Orphan-Serien: die numerische `dbId` gehört inzwischen einem anderen Datenpunkt, weil MariaDB AUTO_INCREMENT-Lücken wiederverwendet. Zurückschreiben würde fremde Werte in eine lebende Serie schreiben.

Daraus folgt eine Reihenfolge-Regel, die im Modal sichtbar sein muss: **wer Objekt und History gelöscht hat, muss das Objekt zuerst wiederherstellen** — sonst ist die History-Zeile `missing`. Zeigt eine History-Zeile `missing` und existiert ein Papierkorb-Eintrag mit derselben ID, blendet das Modal einen entsprechenden Hinweis ein.

### Objekte

`putFullObject(id, obj)` pro ID aus dem gespeicherten Body. Eine Vorabprüfung gegen den `allObjects`-Cache liefert den Status-Badge je Zeile — *frei* oder *belegt*. Bei *belegt* erscheint der Warndialog mit der Wahl Überschreiben oder Abbrechen. Bei Sammel-Einträgen wird pro ID geprüft und der Dialog nennt die Zahl:

> 3 von 47 IDs existieren bereits. Überschreiben?

Alles-oder-nichts pro Eintrag; innerhalb eines Eintrags gibt es keine Zeilenauswahl.

Nach erfolgreichem Restore wird `queryKeys.objects.root` invalidiert und ein Toast gezeigt. **Der Eintrag bleibt im Papierkorb** und wird als *wiederhergestellt* markiert; er verschwindet erst durch Verdrängung oder manuelles Löschen. Ein nur teilweise durchgelaufener Restore hätte sonst nichts mehr, worauf ein zweiter Versuch klicken könnte.

## UI

`src/components/modals/TrashModal.tsx` über die `ui/Modal`-Shell, `layer="base"`, `closeOnEscape={!restoring}` und `closeOnBackdrop={!restoring}` — ein laufender Restore darf nicht weggeklickt werden, dieselbe Regel wie bei den Purge-Dialogen in `DpValuesModal`.

Tabelle, neueste Einträge zuerst:

| Zeitpunkt | Typ | Bezeichnung | Quelle | Anzahl | Größe | Status | Aktionen |
|---|---|---|---|---|---|---|---|

- Typ als Icon (Objekt / History), Filter-Chips *Alle · Objekte · History*
- Status-Badge: *frei*, *belegt*, *wiederhergestellt*; bei History zusätzlich *missing*, *blocked*
- Aktionen je Zeile: **Wiederherstellen**, **Als JSON exportieren**, **Eintrag löschen**
- Der Export nutzt `serializeDump()` für History und `buildExportPayload()` aus `src/utils/exportSchema.ts` für Objekte — kein drittes Exportformat
- Fußzeile: Gesamtgröße gegen `trashMaxMB` als Balken, dazu **Papierkorb leeren** mit `ConfirmDialog`

**Einstiege:** Overflow-Menü „Weitere Werkzeuge" neben *Datenbank-Übersicht* (`StateListToolbar.tsx`, Zeile 237), Icon `ArchiveRestore` — nicht `Trash2`, das ist im Toolbar bereits „Ausgewählte löschen". Dazu ein Palette-Command *Papierkorb öffnen*.

**Nicht in der Palette:** *Papierkorb leeren* und die Zeilen-Löschung. Beides ist destruktiv, und nach Projekt-Konvention ist Fuzzy-Match plus Enter ein zu kurzer Weg zum Datenverlust.

**Einstellungen** direkt unter „DB-Werte vor dem Löschen sichern" (`SettingsModal.tsx`, Zeile 450): `trashEnabled`, `trashRetentionDays`, `trashMaxMB`. Der dortige Beschreibungstext muss angepasst werden — er beschreibt den Datei-Download heute als einzigen Guard.

Texte durchgehend EN/DE nach dem bestehenden `isEn ? … : …`-Muster.

## Dateien

**Neu**

| Datei | Zweck |
|---|---|
| `src/api/trash.ts` | IO-frei: Typen, `buildObjectsEntry`, `buildHistoryEntry`, `estimateBytes`, `planEviction`, Validierung |
| `src/hooks/useTrash.ts` | IndexedDB-IO, React-Query-Anbindung, `restoreEntry`, `deleteEntry`, `emptyTrash` |
| `src/components/modals/TrashModal.tsx` | Modal |
| `src/api/trash.test.ts` | Unit-Tests der IO-freien Logik |
| `src/hooks/useTrash.test.ts` | Storage- und Restore-Pfade mit `fake-indexeddb` |

**Geändert**

| Datei | Änderung |
|---|---|
| `src/hooks/useObjectMutations.ts` | Snapshot und Schreiben in `useDeleteObject` und `useDeleteSubtree`; neuer Hook `useDeleteObjectsMany` |
| `src/hooks/useEnumMutations.ts` | dito in `useDeleteEnum` |
| `src/hooks/useDbBackup.ts` | `emit()` schreibt in beide Senken; Senken-Fehlerregel; Vorabprüfung gegen `trashMaxMB` |
| `src/context/UIContext.tsx` | drei Settings plus Parse-Defaults |
| `src/components/modals/SettingsModal.tsx` | Toggles und angepasster Beschreibungstext |
| `src/components/statelist/StateListToolbar.tsx` | Menüpunkt im Overflow-Menü |
| `src/components/statelist/StateList.tsx` | `handleDeleteAll` auf `useDeleteObjectsMany` umstellen; Modal-Verdrahtung und Palette-Command |
| `src/hooks/useStates.ts` | `useDeleteObjectsMany` re-exportieren |
| `src/components/modals/HelpModal.tsx`, `docs/features.md` | Feature dokumentieren |

## Tests

Schwerpunkt auf `src/api/trash.ts`, weil dort die Logik sitzt, die falsch sein kann:

- `planEviction` — nur Alter, nur Größe, beides zusammen, leerer Store, ein einzelner Eintrag über dem Cap
- `estimateBytes` — Objekte und History
- Round-Trip Entry → Payload → Entry

In `src/hooks/useTrash.test.ts` mit `fake-indexeddb`: Schreiben, Lesen, Restore, `QuotaExceededError` mit Retry.

In `src/hooks/useObjectMutations.test.tsx` zwei Tests: **fehlgeschlagenes DELETE erzeugt keinen Papierkorb-Eintrag**, und **`useDeleteObjectsMany` über N IDs erzeugt genau einen Eintrag**.

## Nicht Teil dieses Designs

- Kein Sync über Geräte hinweg — der Papierkorb ist an den Browser gebunden
- Kein Auto-Restore
- Keine Payload-Vorschau im Modal
- Kein Papierkorb für Wertänderungen; nur Löschungen
- Kein Undo-Toast direkt nach dem Löschen
