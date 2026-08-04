# Manuelle Tests — Objekt-Editor (Drawer & Dialog)

Abnahmeliste für den Umbau des Objekt-Editors auf Branch `feat/object-drawer`. Deckt ab, was die Testsuite nicht erreicht: Layout, Fokus, Scrollverhalten und alles, was erst im Browser gegen eine echte ioBroker-Instanz sichtbar wird.

**Voraussetzungen:** `npm run dev` (Port 5173) gegen eine echte Instanz · Fenster breiter als 768 px · Einstellung „Objekt-Editor als Dialog" **aus** · zweiter Pane **zu** · Gruppierung **an**.

**Status:** ⬜ offen · ✅ ok · ❌ Fehler · ➖ entfällt

Bei ❌ bitte einen Eintrag in [bugs.md](bugs.md) anlegen und hier die ID vermerken.

Die Statusspalte trägt das Datum des Durchgangs. Ein weiterer Durchgang bekommt eine **neue** Spalte rechts daneben, die alte bleibt stehen — so ist ablesbar, was ein Fix repariert und was er nebenbei zerlegt hat. Dabei auch ein `<col>` in der `<colgroup>` ergänzen.

Die Tabellen sind HTML statt Markdown, weil Markdown keine Spaltenbreiten kennt: Spalte 1 und 2 fest, der Rest wächst mit. Die Breiten wirken in der VS-Code-Vorschau; GitHub entfernt `style`-Attribute beim Rendern und zeigt eine normale Tabelle.

---

## A · Drawer, Grundlagen

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>A1</td><td>Zeile anklicken</td><td>Editor öffnet als Spalte rechts, Tabelle bleibt sichtbar</td><td>⬜</td></tr>
<tr><td>A2</td><td>Divider ziehen</td><td>Breite ändert sich, Tabellenspalten passen sich danach an</td><td>⬜</td></tr>
<tr><td>A3</td><td>Doppelklick auf den Divider</td><td>Breite springt auf 40 %</td><td>⬜</td></tr>
<tr><td>A4</td><td>Neu laden, Zeile anklicken</td><td>Zuvor gezogene Breite ist erhalten</td><td>⬜</td></tr>
<tr><td>A5</td><td>X im Drawer</td><td>Schließt, Zeile bleibt markiert</td><td>⬜</td></tr>
</tbody>
</table>

## B · Blättern mit ↑/↓

Hier saßen B-14 und B-15.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>B1</td><td>Drawer offen, ↑/↓</td><td>Auswahl wandert, Editor zieht mit, Zeile ist sichtbar markiert</td><td>⬜</td></tr>
<tr><td>B2</td><td>Drawer schließen, <strong>erneut</strong> öffnen, ↑/↓</td><td>Zieht weiterhin mit. B-14 griff erst ab dem zweiten Öffnen</td><td>⬜</td></tr>
<tr><td>B3</td><td>↑/↓ bis an den Rand des sichtbaren Bereichs</td><td>Liste scrollt korrekt mit</td><td>⬜</td></tr>
<tr><td>B4</td><td>↑/↓ auf eine zugeklappte Gruppe zu</td><td>Gruppe klappt auf, Zeile wird markiert und angescrollt</td><td>⬜</td></tr>
<tr><td>B5</td><td>Drawer zu, ↑/↓</td><td>Nur Fokusrahmen wandert; Enter öffnet</td><td>⬜</td></tr>
</tbody>
</table>

## C · Ordner, Kanal, Gerät

Diese Typen rendern als Separator-Zeile, nicht als normale Tabellenzeile. Hier saßen B-16 und B-17.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>C1</td><td>Mit ↑/↓ auf eine Ordner-, Kanal- oder Gerätezeile</td><td>Flächig blau markiert, identisch zu einem Datenpunkt — nicht nur ein Rahmen</td><td>⬜</td></tr>
<tr><td>C2</td><td>Solche Zeile außerhalb des Sichtbereichs anfahren</td><td>Wird angescrollt</td><td>⬜</td></tr>
<tr><td>C3</td><td>Mit der Maus über die Zeile fahren</td><td>Stift erscheint, Klick öffnet den Editor</td><td>⬜</td></tr>
<tr><td>C4</td><td>Symbole prüfen</td><td>Geräte zeigen das Geräte-, Kanäle das Kanal-Symbol</td><td>⬜</td></tr>
<tr><td>C5</td><td>Echter Ordner</td><td>Nicht kursiv, nicht blass, kein Tooltip „Virtueller Ordner"</td><td>⬜</td></tr>
<tr><td>C6</td><td>Echter virtueller Ordner (Pfadsegment ohne Objekt)</td><td>Weiterhin kursiv, blass, mit Tooltip</td><td>⬜</td></tr>
</tbody>
</table>

## D · Dirty-Gate

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>D1</td><td>JSON ändern, dann ↓</td><td>„Änderungen verwerfen?" erscheint, Editor wechselt nicht</td><td>⬜</td></tr>
<tr><td>D2</td><td>Im Dialog abbrechen</td><td>Markierung springt auf die ursprüngliche Zeile zurück, Entwurf steht noch</td><td>⬜</td></tr>
<tr><td>D3</td><td>Nochmal ↓, bestätigen</td><td>Wechselt, Entwurf verworfen</td><td>⬜</td></tr>
<tr><td>D4</td><td>Details-Tab, Rolle ändern, dann ↓</td><td>Keine Rückfrage — speichert pro Feld</td><td>⬜</td></tr>
<tr><td>D5</td><td>JSON-Tab speichern</td><td>Toast, Drawer bleibt offen</td><td>⬜</td></tr>
<tr><td>D6</td><td>Details-, History- oder Skripte-Tab</td><td>Speichern-Knopf ausgegraut</td><td>⬜</td></tr>
</tbody>
</table>

## E · Escape

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>E1</td><td>Zeile anklicken, ohne in den Drawer zu klicken Escape</td><td>Drawer schließt, Auswahl bleibt erhalten</td><td>⬜</td></tr>
<tr><td>E2</td><td>JSON geändert, dann Escape</td><td>Rückfrage statt kommentarlos verwerfen</td><td>⬜</td></tr>
<tr><td>E3</td><td>Escape bei geschlossenem Drawer</td><td>Nur der Fokusrahmen verschwindet</td><td>⬜</td></tr>
<tr><td>E4</td><td>History-Modal aus dem Editor öffnen, Escape</td><td>Schließt nur das Modal, Drawer bleibt</td><td>⬜</td></tr>
</tbody>
</table>

## F · Umbenennen, Verschieben, Löschen

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>F1</td><td>Aus dem Editor umbenennen</td><td>Drawer folgt der neuen ID, schließt nicht</td><td>⬜</td></tr>
<tr><td>F2</td><td>Aus dem Editor verschieben</td><td>Drawer folgt der neuen ID</td><td>⬜</td></tr>
<tr><td>F3</td><td>Aus dem Editor löschen</td><td>Drawer schließt</td><td>⬜</td></tr>
<tr><td>F4</td><td>Datenpunkt öffnen, JSON ändern, denselben über das <strong>Tabellen-Kontextmenü</strong> löschen, dann andere Zeile anklicken</td><td>Editor öffnet normal. Vorher hing er bis zum Reload</td><td>⬜</td></tr>
</tbody>
</table>

## G · Baum

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>G1</td><td>Ordner-Stift im Baum</td><td>Drawer zeigt das Ordner-Objekt</td><td>⬜</td></tr>
<tr><td>G2</td><td>Stift an einem Ordner ohne eigenes Objekt</td><td>Gerüst wird gezeigt, Speichern legt das Objekt an</td><td>⬜</td></tr>
<tr><td>G3</td><td>Baum-Kontextmenü „Objekt bearbeiten"</td><td>Öffnet den Drawer</td><td>⬜</td></tr>
</tbody>
</table>

## H · Dual-Pane

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>H1</td><td>Zweiten Pane öffnen, Zeile anklicken</td><td>Dialog, kein Drawer</td><td>⬜</td></tr>
<tr><td>H2</td><td>Einzel-Pane, Drawer öffnen, <strong>dann</strong> zweiten Pane dazuschalten</td><td>Bleibt Drawer bis zum Schließen, Entwurf überlebt</td><td>⬜</td></tr>
<tr><td>H3</td><td>Danach schließen und neu öffnen</td><td>Jetzt Dialog</td><td>⬜</td></tr>
</tbody>
</table>

## I · Umschalter und Freeze

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>I1</td><td>„Objekt-Editor als Dialog" ein, Zeile anklicken</td><td>Vollbild-Dialog</td><td>⬜</td></tr>
<tr><td>I2</td><td>Escape und Klick auf den Hintergrund</td><td>Schließen; mit ungespeichertem Entwurf erst nach Rückfrage</td><td>⬜</td></tr>
<tr><td>I3</td><td>Dialog offen, <code>Ctrl+.</code>, Umschalter kippen, speichern</td><td>Editor bleibt unverändert, Entwurf überlebt. Erst Schließen und Neuöffnen wechselt die Oberfläche — Absicht, kein Defekt</td><td>⬜</td></tr>
</tbody>
</table>

## J · Inline-Sperre

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>J1</td><td>Drawer offen, Klick auf Rolle, Unit, Typ, Raum, Funktion, Name</td><td>Kein Dropdown, keine Stift-Symbole</td><td>⬜</td></tr>
<tr><td>J2</td><td>Drawer zu, dieselben Zellen</td><td>Öffnen wieder normal</td><td>⬜</td></tr>
<tr><td>J3</td><td>Drawer offen, Kontextmenü „Raum bearbeiten", danach Drawer schließen</td><td>Passiert nichts; Zelle klappt danach <strong>nicht</strong> von selbst auf</td><td>⬜</td></tr>
<tr><td>J4</td><td>Drawer offen, Boolean-Schalter und Blitz-Knopf in der Wert-Spalte</td><td>Funktionieren weiter (Absicht)</td><td>⬜</td></tr>
<tr><td>J5</td><td>Drawer offen, Zeilen anhaken</td><td>Batch-Leiste arbeitet normal (Absicht)</td><td>⬜</td></tr>
</tbody>
</table>

## K · Sidebar

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>K1</td><td>Sidebar offen, Drawer öffnen</td><td>Sidebar klappt ein</td><td>⬜</td></tr>
<tr><td>K2</td><td>Drawer schließen</td><td>Sidebar kommt zurück</td><td>⬜</td></tr>
<tr><td>K3</td><td>Sidebar war schon eingeklappt, Drawer öffnen und schließen</td><td>Bleibt eingeklappt</td><td>⬜</td></tr>
<tr><td>K4</td><td>Drawer offen, Sidebar per <code>Ctrl+B</code> selbst aufklappen, Drawer schließen</td><td>Bleibt offen — manuelle Entscheidung gewinnt</td><td>⬜</td></tr>
<tr><td>K5</td><td>App neu laden</td><td>Sidebar startet nach der zuletzt <strong>manuell</strong> gesetzten Vorliebe, nicht nach dem Auto-Einklappen</td><td>⬜</td></tr>
</tbody>
</table>

## L · Schmales Fenster

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>L1</td><td>Fenster unter 768 px, Drawer öffnen</td><td>Drawer nimmt die volle Breite, Tabelle ausgeblendet</td><td>⬜</td></tr>
</tbody>
</table>

## M · Kommandopalette

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>M1</td><td><code>Ctrl+K</code>, „Objekt-Editor ein/aus"</td><td>Schaltet um</td><td>⬜</td></tr>
<tr><td>M2</td><td>Ohne Markierung, aber mit Fokusrahmen auf einer Zeile</td><td>Öffnet diese Zeile. Ohne beides passiert nichts</td><td>⬜</td></tr>
</tbody>
</table>

## N · Drag & Drop

Nur relevant, wenn `dragDropEnabled` genutzt wird.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 26rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>N1</td><td>Dual-Pane, Zeile auf ein <code>alias.0.*</code>-Ziel ziehen</td><td>Grüner Rahmen am Ziel, Alias-Dialog vorbefüllt</td><td>⬜</td></tr>
<tr><td>N2</td><td>Dasselbe Ziel gleichzeitig ausgewählt</td><td>Blaue Fläche <strong>und</strong> grüner Rahmen. Seit <code>ee0b022</code> sind das zwei getrennte CSS-Kanäle; falls zu unruhig, umgestalten</td><td>⬜</td></tr>
</tbody>
</table>

---

## Ohne automatische Abdeckung

Diese beiden haben keinen Test hinter sich und verdienen besondere Aufmerksamkeit:

- **M2** — für die Kommandoregistry von `StateList` existiert kein Test-Harness
- **E1**, Teil „Auswahl bleibt erhalten" — der Guard sitzt in `App.tsx`, wofür es keine Testdatei gibt

## Bekannte Absichten, die wie Defekte aussehen

- **I3** — die Oberfläche friert für die Dauer einer Editor-Sitzung ein, damit ein Umschalten keinen laufenden Entwurf aushängt
- **J4**, **J5** — Schalter, Trigger und Batch-Leiste sind bewusst nicht gesperrt: sie schalten den Datenpunkt bzw. arbeiten auf angehakten Zeilen, statt einen Editor zu öffnen
- **H2** — der eingefrorene Drawer ist der einzige Fall, in dem Drawer und zwei Panes gleichzeitig zu sehen sind
