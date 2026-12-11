# Objekt-Editor als Drawer statt Modal

**Datum:** 2026-07-31
**Status:** Design abgenommen

## Ziel

Der Ablauf „Zeile ansehen, ändern, nächste Zeile" ist heute der zäheste in der App. Ein Klick öffnet `ObjectEditModal` als Overlay über der gesamten Oberfläche; die Tabelle ist weg, ein Blättern zum nächsten Datenpunkt gibt es nicht, und für jeden weiteren Datenpunkt muss man schließen, suchen, neu öffnen.

Der Editor zieht deshalb aus dem Overlay in eine eigene Spalte rechts neben der Tabelle. Die Liste bleibt sichtbar, ↑/↓ verschiebt die Auswahl und der Drawer zieht sofort mit. Das Modal entfällt ersatzlos.

Das ist Idee **E** aus [docs/ideas.md](../../ideas.md), die als einzige des dortigen Katalogs noch ohne Design dastand.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Fläche | Rechter Drawer als Layout-Spalte, per Divider breit ziehbar. Kein Portal, kein Backdrop |
| Verhältnis zum Modal | Drawer **ersetzt** `ObjectEditModal` vollständig. Kein Umschalten, kein zweiter Render-Pfad |
| Platz im Dual-Pane-Modus | Der Drawer belegt den Slot von Pane 2. Drawer und zweite Liste sind nie gleichzeitig sichtbar |
| Editieren aus Pane 2 heraus | Der Drawer sitzt **immer rechts**; die aktive Liste rutscht in den linken Slot, die andere blendet sich aus (Variante Z) |
| Platztausch technisch | Über CSS `order` + `display:none`, **kein** Verschieben im DOM — sonst gehen Spaltenbreiten, Scrollposition und `focusedId` beim Remount verloren |
| Verhalten bei ↑/↓ | Der Drawer folgt der Auswahl sofort, ohne zusätzlichen Tastendruck |
| Speichern | Gemischt, so wie heute schon: Details-Felder schreiben beim Verlassen des Feldes, JSON / Alias / Custom / SmartName behalten ihren Save-Button |
| Nach dem Speichern | Der Drawer bleibt offen, ein Toast bestätigt. Die vier Save-Handler rufen heute `onSuccess: onClose` — im Drawer würde Speichern den Editor zuklappen und damit genau das Ziel verfehlen |
| Umsetzungsweg | Inhalt aus `ObjectEditModal.tsx` in ein neues `ObjectEditor.tsx` herauslösen; nur die Hülle wird getauscht |
| Zustandsort | `SelectionContext` — eine einzige app-weite Drawer-Instanz statt der heutigen zwei Modal-Render-Stellen |
| Escape | Listener am Drawer-Container, nicht an `document` |
| Breite | `AppSettings.drawerWidth`, Prozent, Default 40, geklemmt 25–70 |

## Ausgangslage

`ObjectEditModal.tsx` (549 Zeilen) rendert durch die gemeinsame Modal-Shell mit `panelClassName="w-full max-w-4xl flex flex-col h-[90vh]"` und `closeOnEscape={false}`, weil es Escape wegen des Dirty-Prompts selbst behandelt ([ObjectEditModal.tsx:333](../../../src/components/modals/ObjectEditModal.tsx#L333), [:166](../../../src/components/modals/ObjectEditModal.tsx#L166)). Es hält den Draft-State für vier Tabs, die Enum-Zuordnung, den Expertenmodus und drei genestete Dialoge (Copy, Rename, Move).

Zwei Dinge sind beim Lesen aufgefallen und gehören zum Umbau:

**Die Komponente wird an zwei Stellen gerendert.** [App.tsx:826](../../../src/App.tsx#L826) speist sie aus `selectedId` (`SelectionContext`, gesetzt vom Zeilenklick), [StateListModals.tsx:322](../../../src/components/modals/StateListModals.tsx#L322) aus `editObjId` (lokal pro `StateList`, gesetzt von JSON-Stift, Separator-Stift und Kontextmenü). Zwei Quellen für dieselbe Ansicht — im Dual-Pane-Modus sogar drei Instanzen der Zustandsvariable.

**Der Details-Tab speichert bereits pro Feld.** `handleExtend` ruft `extend.mutate` direkt ([:179](../../../src/components/modals/ObjectEditModal.tsx#L179)), ohne Draft. `isDirty` ([:125](../../../src/components/modals/ObjectEditModal.tsx#L125)) wird ausschließlich auf `json`, `alias`, `custom` und `smartname` wahr. Das gewünschte gemischte Speichermodell existiert also schon und muss nur übernommen werden.

Für die Navigation: `handleContainerKeyDown` ([StateList.tsx:768](../../../src/components/statelist/StateList.tsx#L768)) bewegt mit ↑/↓ das **lokale** `focusedId` und scrollt es in den Blick; erst Enter ruft `onSelect` (= `setSelectedId`). Escape löscht `focusedId`.

Layout: `App.tsx` rendert zwei `StateList`-Container nebeneinander, getrennt durch einen Divider, Breitenverhältnis in `p1Width` (Prozent, geklemmt 20–80, persistiert in `LS_PANEL2_STATE`, [App.tsx:225](../../../src/App.tsx#L225)). Ein Effekt refittet nach jeder Breitenänderung beide Tabellen ([App.tsx:243](../../../src/App.tsx#L243)).

## Komponenten und Dateien

| Datei | Änderung |
|---|---|
| `src/components/editor/ObjectEditor.tsx` | **Neu**, Inhalt aus `ObjectEditModal.tsx` übernommen: Header, Tab-Leiste, die sieben Tab-Zweige, Save- und Dirty-Logik, die genesteten Copy-/Rename-/Move-Dialoge. Props unverändert (`id`, `obj`, `onClose`, `onOpenHistory`, `language`, `dateFormat`, `initialTab`). Rendert in einen `flex flex-col h-full`, kennt weder Portal noch Backdrop noch Breite |
| `src/components/editor/ObjectDrawer.tsx` | **Neu**. Rahmen um `ObjectEditor`: Divider, Breiten-Persistenz, Schließen-Button, `aria-label`, der Escape-Handler und die Dirty-Sperre beim ID-Wechsel |
| `src/components/modals/ObjectEditModal.tsx` | **Entfällt** |
| `src/App.tsx` | Rendert genau eine `ObjectDrawer`-Instanz im rechten Slot; der Modal-Block bei Zeile 826 verschwindet. Pane-Container bekommen `order`- und `hidden`-Klassen |
| `src/components/modals/StateListModals.tsx` | `editObjId`-Block entfällt samt der Props `editObjId`, `editObjInitialTab`, `onCloseEditObj`, `onOpenHistoryFromEdit` |
| `src/hooks/useStateListModals.ts` | `editObjId` und `editObjInitialTab` entfallen |
| `src/context/SelectionContext.tsx` | Neu: `drawerOpen: boolean` und `setDrawerOpen`. `selectedId` und `editInitialTab` existieren bereits |
| `src/context/UIContext.tsx` | Neu in `AppSettings`: `drawerWidth: number`. Speichert sofort und aktualisiert den `settingsDraft` mit — dasselbe Muster wie `expertMode`, `toolbarLabels`, `groupByPath`, weil der Wert per Ziehen entsteht und nicht über die SettingsModal |
| `src/utils/panelSlots.ts` | **Neu**, IO-frei: `panelSlotClasses({ drawerOpen, panel2Open, activePanelIdx })` liefert die `order`- und `hidden`-Klassen für beide Pane-Container. Hält die Tauschregel aus `App.tsx` heraus und macht sie einzeln testbar |

Die sieben Tab-Komponenten unter `src/components/tabs/` werden nicht angefasst.

## Datenfluss

Ein einziger Öffnungsweg. Alles, was heute `setEditObjId(id)` ruft, ruft künftig `setSelectedId(id)` + `setEditInitialTab(tab)` + `setDrawerOpen(true)`:

| Einstieg | Heute | Künftig |
|---|---|---|
| Zeilenklick | `onSelect(id)` → Modal in `App.tsx` (öffnet sich bei jedem Klick) | `onSelect(id)` + `setDrawerOpen(true)`. Kein Toggle: ein Klick bei offenem Drawer wechselt nur den Inhalt |
| Icon-Spalten (JSON, Custom, Alias, SmartName, Scripts) | `onSelect` + `setEditInitialTab` | zusätzlich `setDrawerOpen(true)` |
| JSON-Stift (`handleRowEditJsonClick`) | `setEditObjInitialTab('json')` + `setEditObjId(id)` | `setEditInitialTab('json')` + `setSelectedId(id)` + `setDrawerOpen(true)` |
| Separator-Stift ([StateList.tsx:1277](../../../src/components/statelist/StateList.tsx#L1277)) | `setEditObjId(item.prefix)` | derselbe Weg — der Drawer muss also auch Ordner- und Channel-Objekte zeigen, nicht nur States |
| Kontextmenü „Objekt bearbeiten" | `setEditObjId(id)` | derselbe Weg |
| `OptimizeModal` → „Vollständiger Editor" | `onSelect(id)` (öffnete nichts) | `onSelect(id)` + `setDrawerOpen(true)` |

**Folgen bei ↑/↓.** Ist der Drawer offen, ruft `handleContainerKeyDown` nach `setFocusedId(nextId)` zusätzlich `onSelect(nextId)`. Ist er zu, bleibt alles wie heute: ↑/↓ bewegt nur den Fokus, Enter selektiert.

## Layout

Einzel-Pane: `[Tree] [Liste flex-1] [Divider] [Drawer]`.
Dual-Pane mit offenem Drawer: `[Tree] [aktive Liste] [Divider] [Drawer]`, die inaktive Liste `display:none`.

- Bei `drawerOpen && activePanelIdx === 1` bekommt der Pane-2-Container `order-1` und der Pane-1-Container `hidden`. Beide bleiben gemountet. Die Klassen kommen aus `panelSlotClasses()`.
- Der bestehende Divider zwischen den Panes wird bei offenem Drawer nicht gerendert; stattdessen sitzt der Drawer-Divider an derselben Stelle und steuert `drawerWidth` statt `p1Width`.
- `drawerWidth` schreibt erst auf `mouseup` nach `AppSettings`, nicht bei jedem `mousemove`. Doppelklick auf den Divider setzt auf 40 zurück.
- Der Refit-Effekt ([App.tsx:243](../../../src/App.tsx#L243)) bekommt `drawerOpen` und `drawerWidth` in die Dependencies, sonst behält die Liste beim Öffnen ihre alten Spaltenbreiten.
- Unter 768 px Viewport-Breite — dieselbe Schwelle wie `isMobile` in [Layout.tsx:58](../../../src/components/Layout.tsx#L58) — belegt der Drawer die volle Inhaltsbreite und die Liste ist ausgeblendet. Nebeneinander ist auf dem Telefon beides unlesbar. Umgesetzt über Tailwinds `max-md:`-Variante in `panelSlotClasses()` und am Drawer selbst, ohne zweiten JS-Breakpoint-Listener.
- `HistoryModal` bleibt ein Vollbild-Modal; `onOpenHistory` aus dem Drawer öffnet es wie bisher.

## Escape, Dirty-Zustand, Randfälle

**Escape.** Der `document`-weite Keydown-Listener aus `ObjectEditModal` wandert an den Drawer-Container (`onKeyDown`). Bliebe er global, fräße der Drawer das Escape, mit dem die Tabelle heute `focusedId` löscht ([StateList.tsx:787](../../../src/components/statelist/StateList.tsx#L787)). Escape im Drawer schließt den Drawer (bei Dirty erst nach Bestätigung), Escape in der Tabelle bleibt unverändert. Der Drawer nimmt **nicht** am `useModalStack` teil — er ist kein Dialog.

**Dirty beim Durchblättern.** Ändert sich `selectedId`, während `isDirty` wahr ist, tauscht der Drawer den Inhalt nicht aus, sondern zeigt den bestehenden „Änderungen verwerfen?"-`ConfirmDialog`. Bestätigen wechselt den Inhalt. Abbrechen ruft `setSelectedId(vorigeId)` zurück, damit Tabellen-Markierung und Drawer wieder übereinstimmen; der Drawer hält dafür eine Ref auf die zuletzt gezeigte ID. Da `isDirty` nur auf vier Tabs überhaupt wahr werden kann, trifft die Sperre den Details-Tab nie — dort bleibt das Blättern flüssig.

**Objekt verschwindet.**

| Fall | Verhalten |
|---|---|
| Löschen aus dem Drawer heraus | Drawer schließt |
| Umbenennen, Verschieben | `selectedId` wird auf die neue ID gesetzt, der Drawer zieht mit (heute schließt das Modal) |
| `selectedId` fällt aus `allObjects` (Löschung von außen, Papierkorb-Aktion) | Drawer schließt |

**Erreichbarkeit.** Ein neues Palettenkommando „Editor öffnen / schließen" über `useRegisterCommands`. Kein neuer globaler Chord: Enter in der Tabelle öffnet, Escape im Drawer schließt.

## Tests

Vitest + `@testing-library/react`, Dateien neben dem Code:

- `ObjectEditor.test.tsx` — rendert ohne Portal und ohne Backdrop; die Tab-Leiste zeigt `alias` nur bei `alias.*`-IDs und `history` nur bei `hasHistory`
- `ObjectDrawer.test.tsx` — folgt einem Wechsel von `selectedId`; blockt den Wechsel bei Dirty und stellt nach Abbruch die vorige ID wieder her; Escape im Drawer schließt, Escape außerhalb nicht
- `StateListUtils.test.ts` — die Pfeiltasten-Regel als reine Funktion `nextArrowSelection()`: sie meldet `select: true` nur bei offenem Drawer. Ein Rendertest gegen `StateList` mit seinen rund dreißig Props wäre für eine einzeilige Bedingung unverhältnismäßig; das Zusammenspiel deckt die manuelle Checkliste ab
- `panelSlots.test.ts` — die Tauschregel als reine Funktion: bei offenem Drawer und `activePanelIdx === 1` bekommt Pane 2 `order-1` und Pane 1 `hidden`, bei `activePanelIdx === 0` umgekehrt, ohne Drawer keine der beiden Klassen. Damit braucht es keinen Rendertest gegen die 1151 Zeilen von `App.tsx`

## Nicht in diesem Umfang

- Die übrigen offenen Punkte aus [docs/ideas.md](../../ideas.md): Toast-Lücken in `RenameDatapointModal`, `MoveDatapointModal`, `CopyDatapointModal`, `CreateAliasModal`, `ImportDatapointsModal` (Idee F) sowie Leertaste zum Anhaken und `/` für die Suche (Idee D)
- Ein eigenes Schmal-Layout für den JSON- und den Custom-Tab. Beide werden im Drawer enger als bisher; ob das stört, zeigt sich erst im Gebrauch
- Aufteilen von `StateList.tsx` (1642 Zeilen) und `App.tsx` — Finding F-09, unabhängig von diesem Umbau
