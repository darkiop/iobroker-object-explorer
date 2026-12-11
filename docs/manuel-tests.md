# Manuelle Tests — Objekt-Editor (Drawer & Dialog)

Abnahmeliste für den Umbau des Objekt-Editors auf Branch `feat/object-drawer`. Deckt ab, was die Testsuite nicht erreicht: Layout, Fokus, Scrollverhalten und alles, was erst im Browser gegen eine echte ioBroker-Instanz sichtbar wird.

**Voraussetzungen:** `npm run dev` (Port 5173) gegen eine echte Instanz · Fenster breiter als 768 px · Einstellung „Objekt-Editor als Dialog" **aus** · zweiter Pane **zu** · Gruppierung **an**.

**Status:** ⬜ offen · ✅ ok · ❌ Fehler · ⛔ blockiert (ein anderer Bug verhindert den Durchlauf) · ➖ entfällt

Bei ❌ bitte einen Eintrag in [bugs.md](bugs.md) anlegen und hier die ID vermerken.

Die Statusspalte trägt das Datum des Durchgangs. Ein weiterer Durchgang bekommt eine **neue** Spalte rechts daneben, die alte bleibt stehen — so ist ablesbar, was ein Fix repariert und was er nebenbei zerlegt hat. Dabei auch ein `<col>` in der `<colgroup>` ergänzen.

Die Spalte **Schritte** beschreibt grob den Weg dorthin: nur so genau, dass jemand ohne Kenntnis des Branches den Test nachstellen kann. Sie ersetzt keine Klick-für-Klick-Anleitung.

Die Tabellen sind HTML statt Markdown, weil Markdown keine Spaltenbreiten kennt: Spalte 1 und 2 fest, der Rest wächst mit. Die Breiten wirken in der VS-Code-Vorschau; GitHub entfernt `style`-Attribute beim Rendern und zeigt eine normale Tabelle.

---

## A · Drawer, Grundlagen

Der Drawer als Layout-Spalte: öffnen, schließen, Breite ziehen. Prüft, dass er eine Spalte neben der Tabelle ist und nicht ein Overlay darüber, und dass `drawerWidth` einen Reload übersteht.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>A1</td><td>Zeile anklicken</td><td>Tabelle mit Treffern laden, eine beliebige Datenpunktzeile anklicken</td><td>Editor öffnet als Spalte rechts, Tabelle bleibt sichtbar</td><td>✅</td></tr>
<tr><td>A2</td><td>Divider ziehen</td><td>Drawer öffnen, Trennlinie zwischen Tabelle und Drawer mit gedrückter Maustaste nach links und rechts ziehen, loslassen</td><td>Breite ändert sich, Tabellenspalten passen sich danach an — auch beim Loslassen mitten im Zug (seit B-21 hängt der Refit an der Containerbreite, nicht an einem Umschaltsignal)</td><td>✅ (mit der geschärften Erwartung nachgeprüft nach dem Fix von B-21; die Spalten sitzen rund 0,1 s nach dem Loslassen neu — das ist die Entprellung, kein Hänger)</td></tr>
<tr><td>A3</td><td>Doppelklick auf den Divider</td><td>Bei offenem Drawer auf die Trennlinie doppelklicken</td><td>Breite springt auf 40 %</td><td>✅</td></tr>
<tr><td>A4</td><td>Neu laden, Zeile anklicken</td><td>Breite ziehen, Drawer schließen, Seite mit F5 neu laden, wieder eine Zeile anklicken</td><td>Zuvor gezogene Breite ist erhalten</td><td>✅</td></tr>
<tr><td>A5</td><td>X im Drawer</td><td>Bei offenem Drawer auf das X oben rechts im Drawer klicken</td><td>Schließt, Zeile bleibt markiert</td><td>✅</td></tr>
</tbody>
</table>

## B · Blättern mit ↑/↓

Das Kernfeature des Umbaus: bei offenem Drawer wandert die Auswahl per Pfeiltaste durch die Liste und der Editor zieht mit. Deckt Markierung, Scrollen und das Aufklappen zugeklappter Gruppen ab — hier saßen B-14, B-15, B-19 und B-20.

B3 und B3b prüfen zusammen das Höhenmodell des Virtualizers. Seit dem Fix von B-19 misst er jede gezeichnete Zeile statt mit einer festen Schätzung zu rechnen; B3b hängt daran, weil derselbe Fix nebenbei dafür sorgt, dass eine geänderte Zeilenhöhe bereits gezeichnete Zeilen überhaupt erreicht.

Bei gruppierter Ansicht ist die **gezeichnete** Reihenfolge nicht die Sortierreihenfolge: jede Untergruppe eines Präfixes wird vor dessen eigenen Blättern gezeichnet. ↑/↓ müssen der gezeichneten folgen — das war B-20, und B1b prüft genau diese Stelle.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>B1</td><td>Drawer offen, ↑/↓</td><td>Zeile in der Mitte der Liste anklicken, dann ohne weiteren Klick ↓ und ↑ drücken</td><td>Auswahl wandert <strong>ab der angeklickten Zeile</strong>, Editor zieht mit, Zeile ist sichtbar markiert</td><td>✅ (nachgeprüft nach dem Fix von B-20)</td></tr>
<tr><td>B1b</td><td>↑/↓ über eine Ordnergrenze hinweg</td><td>Gruppe wählen, die sowohl Untergruppen als auch eigene Datenpunkte hat, und alles aufklappen — z. B. <code>proxmox.0.node_pve01.*</code> (Untergruppen <code>loadavg</code>, <code>memory</code>, <code>swap</code>, dazu sieben eigene Blätter). Erste eigene Zeile unterhalb der Untergruppen anklicken (<code>cpu</code>), dann ↓ halten</td><td>Läuft die Zeilen in der <strong>gezeichneten</strong> Reihenfolge ab (<code>cpu → cpu_max → iowait → reboot → shutdown → status → uptime</code>) und endet unten. Kein Sprung nach oben in <code>loadavg</code>/<code>memory</code>. ↑ von <code>cpu</code> geht auf <code>swap.used_lev</code>, die Zeile direkt darüber</td><td>✅</td></tr>
<tr><td>B2</td><td>Drawer schließen, <strong>erneut</strong> öffnen, ↑/↓</td><td>Drawer per X schließen, andere Zeile anklicken, ↑/↓ drücken</td><td>Zieht weiterhin mit. B-14 griff erst ab dem zweiten Öffnen</td><td>✅</td></tr>
<tr><td>B3</td><td>↑/↓ bis an den Rand des sichtbaren Bereichs</td><td>↑ bzw. ↓ so lange drücken, bis die Auswahl den oberen bzw. unteren Rand der Liste erreicht und darüber hinaus läuft. Danach dasselbe mit einer anderen Zeilenhöhe aus den Einstellungen, ohne Reload</td><td>Liste scrollt korrekt mit, die markierte Zeile bleibt im Sichtfeld — auch über mehrere Gruppen hinweg</td><td>✅ (nachgeprüft nach dem Fix von B-19; erster Fixversuch war noch ❌, siehe dort)</td></tr>
<tr><td>B3b</td><td>Zeilenhöhe umstellen, ohne neu zu laden</td><td>Liste mit sichtbaren Zeilen laden, <code>Ctrl+.</code> → Anzeige → Zeilenhöhe auf einen anderen Wert stellen, speichern</td><td>Die bereits sichtbaren Zeilen ändern ihre Höhe sofort, nicht erst nach Scrollen oder Reload. Danach trifft ↑/↓ über den Sichtbereich hinaus weiterhin (B3) — die alten Messwerte dürfen nicht kleben bleiben</td><td>✅ (neu mit dem Fix von B-19)</td></tr>
<tr><td>B4</td><td>↑/↓ auf eine zugeklappte Gruppe zu</td><td>Gruppe per Klick auf ihre Separator-Zeile zuklappen, von außerhalb mit ↑/↓ darauf zusteuern</td><td>Gruppe klappt auf, Zeile wird markiert und angescrollt</td><td>✅</td></tr>
<tr><td>B5</td><td>Drawer zu, ↑/↓</td><td>Ohne offenen Drawer in die Tabelle klicken, ↑/↓ drücken, dann Enter</td><td>Nur Fokusrahmen wandert; Enter öffnet</td><td>✅ (nachgeprüft nach dem Fix von B-18)</td></tr>
</tbody>
</table>

## C · Ordner, Kanal, Gerät

Diese Typen rendern bei gruppierter Ansicht als Separator-Zeile, nicht als normale Tabellenzeile — Markierung, Scroll-Ziel und Stift laufen dort über eigenen Code. Hier saßen B-16, B-17 und B-29, und über C2 auch B-19.

C5–C7 unterscheiden echten Ordner (eigenes Objekt) von virtuellem (reines Pfadsegment). Die Darstellung darf beide auseinanderhalten, der **Stift** dagegen erscheint an beiden: der Editor baut für ein Segment ohne Objekt ein Ordner-Gerüst, Speichern legt es an. Beide Kandidaten liefert der Dialog „Virtuelle Ordner".

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>C1</td><td>Mit ↑/↓ auf eine Ordner-, Kanal- oder Gerätezeile</td><td>Gruppierung an, mit ↑/↓ auf eine Separator-Zeile fahren</td><td>Flächig blau markiert, identisch zu einem Datenpunkt — nicht nur ein Rahmen</td><td>✅</td></tr>
<tr><td>C2</td><td>Solche Zeile außerhalb des Sichtbereichs anfahren</td><td>Separator-Zeile weit unterhalb des Sichtfelds wählen und mit gehaltener ↓ dorthin blättern</td><td>Wird angescrollt und ist danach vollständig sichtbar. Sep-Zeilen weichen am weitesten von der geschätzten Zeilenhöhe ab, sind für B-19 also der härteste Fall</td><td>✅ (nachgeprüft nach dem Fix von B-19)</td></tr>
<tr><td>C3</td><td>Mit der Maus über die Zeile fahren</td><td>Mauszeiger über eine Separator-Zeile halten, auf den erscheinenden Stift klicken</td><td>Stift erscheint, Klick öffnet den Editor</td><td>✅</td></tr>
<tr><td>C4</td><td>Symbole prüfen</td><td>Auf einen Namensraum mit Geräten und Kanälen filtern, die Symbole links in den Separator-Zeilen vergleichen</td><td>Geräte zeigen das Geräte-, Kanäle das Kanal-Symbol</td><td>✅</td></tr>
<tr><td>C5</td><td>Echter Ordner</td><td>Separator-Zeile eines Pfads wählen, zu dem ein echtes <code>folder</code>-Objekt existiert</td><td>Nicht kursiv, nicht blass, kein Tooltip „Virtueller Ordner"</td><td>✅</td></tr>
<tr><td>C6</td><td>Echter virtueller Ordner (Pfadsegment ohne Objekt)</td><td>Kandidat über den Dialog „Virtuelle Ordner" suchen, dann dessen Separator-Zeile in der Tabelle ansehen</td><td>Weiterhin kursiv, blass, mit Tooltip</td><td>✅</td></tr>
<tr><td>C7</td><td>Stift am virtuellen Ordner <strong>in der Tabelle</strong></td><td>Über die Separator-Zeile aus C6 fahren, auf den Stift klicken, im Editor speichern. Danach die Zeile erneut ansehen</td><td>Stift erscheint wie an einem echten Ordner (nicht nur das „+"), Klick öffnet den Editor mit dem Ordner-Gerüst, Speichern legt das Objekt an — derselbe Ablauf wie G2, nur über die Tabelle. Nach dem Speichern ist die Zeile nicht mehr kursiv/blass, der Ordner ist jetzt echt</td><td>✅ (nachgeprüft nach dem Fix von B-29)</td></tr>
</tbody>
</table>

## D · Dirty-Gate

Ein ungespeicherter JSON-Entwurf darf nicht still verlorengehen, wenn die Auswahl wechselt. Prüft die Rückfrage samt Abbrechen-Zweig und die Abgrenzung zu den Tabs, die pro Feld speichern und deshalb nie fragen.

D5 und D5b prüfen die Rückmeldung nach dem Speichern. Seit dem Vollfix von B-26 hat `showToast` keinen Vorgabewert mehr — jeder Aufruf muss seinen Typ nennen, der Compiler erzwingt das. D5b geht deshalb bewusst über den Editor hinaus und probt die Fehlerpfade in Tabelle, Zwischenablage und Batch-Leiste.

Vor jedem ↓ den Fokus aus dem JSON-Feld holen — seit dem Fix von B-25 reicht dafür **einmal Escape**: steht der Cursor in einem Textfeld des Drawers, gibt Escape nur den Fokus an die Tabelle ab und lässt den Drawer offen (erst das zweite Escape schließt ihn, siehe E5). Steht der Cursor noch im Textfeld, bewegt ↓ ihn dort — der Tastatur-Handler der Tabelle steigt bei `INPUT`/`TEXTAREA` aus und sieht Ereignisse aus dem Drawer als Geschwisterknoten ohnehin nicht. Absicht, kein Defekt. Ein Klick in die leere Fläche **unter** den Tabellenzeilen tut es weiterhin auch (der Container hat `tabIndex={0}` und wählt dabei keine Zeile aus). Ein Klick auf eine andere Zeile löst dieselbe Rückfrage aus, prüft dann aber den Klick- statt den Pfeiltasten-Pfad.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>D1</td><td>JSON ändern, dann ↓</td><td>Zeile öffnen, JSON-Tab, Text ändern ohne zu speichern, ↓ drücken</td><td>„Änderungen verwerfen?" erscheint, Editor wechselt nicht</td><td>✅</td></tr>
<tr><td>D2</td><td>Im Dialog abbrechen</td><td>In der Rückfrage aus D1 auf Abbrechen klicken</td><td>Markierung springt auf die ursprüngliche Zeile zurück, Entwurf steht noch</td><td>✅</td></tr>
<tr><td>D3</td><td>Nochmal ↓, bestätigen</td><td>Fokus per Escape aus dem JSON-Feld holen, erneut ↓ drücken, in der Rückfrage bestätigen</td><td>Wechselt, Entwurf verworfen</td><td>✅ (seit dem Fix von B-25; der Teil nach dem Tastendruck hängt seither auch an einem Test: <code>confirming a switch prompt moves to the new id and drops the draft</code> in <code>useEditorSelection.test.tsx</code>)</td></tr>
<tr><td>D4</td><td>Details-Tab, Rolle ändern, dann ↓</td><td>Details-Tab öffnen, Rolle über das Dropdown ändern, ↓ drücken</td><td>Keine Rückfrage — speichert pro Feld</td><td>✅</td></tr>
<tr><td>D5</td><td>JSON-Tab speichern</td><td>JSON ändern, Speichern klicken; dasselbe auf dem Alias-, Custom- und SmartName-Tab (vier getrennte Speicherpfade)</td><td><strong>Grüner</strong> Erfolgs-Toast, Drawer bleibt offen. Gegenprobe mit ungültigem JSON: weiterhin roter Fehler-Toast</td><td>✅ (nachgeprüft nach dem Fix von B-26)</td></tr>
<tr><td>D5b</td><td>Fehler-Toasts außerhalb des Editors</td><td>DevTools → Netzwerk auf „Offline" stellen, dann nacheinander: in der Tabelle eine Rolle oder Einheit inline ändern · eine ID über das Kontextmenü kopieren (Zwischenablage blockieren, falls der Browser sie erlaubt) · mehrere Zeilen anhaken und über die Batch-Leiste eine Rolle setzen. Danach wieder online</td><td>Jeweils <strong>roter</strong> Fehler-Toast mit AlertCircle. Prüft die 14 Aufrufstellen, die der Vollfix von B-26 angefasst hat — sie lagen vorher nur zufällig richtig, weil der Vorgabewert <code>'error'</code> war</td><td>✅ (Fehler erzwungen über <code>window.fetch</code>-Override statt DevTools-Offline — trifft nur die REST-Aufrufe, lässt Socket und Polling in Ruhe; Zwischenablage getrennt über <code>navigator.clipboard.writeText</code>. Gegenprobe im Normalzustand: grün)</td></tr>
<tr><td>D6</td><td>Details-, History- oder Skripte-Tab</td><td>Die drei Tabs nacheinander öffnen, Zustand des Speichern-Knopfs prüfen</td><td>Speichern-Knopf ausgegraut, <strong>und</strong> er reagiert nicht mehr auf den Mauszeiger: keine Farbänderung beim Überfahren, Zeiger wird zum Verbotszeichen</td><td>✅ (Hover-Effekt trotz gesperrt war B-24, seit dem Fix zentral über die <code>hover</code>-Variante erledigt — beim Durchgang ruhig auch andere gesperrte Knöpfe überfahren, etwa den Pause-Knopf im Header)</td></tr>
<tr><td>D7</td><td>Details-Änderung erscheint im JSON-Tab</td><td>Datenpunkt öffnen, im Details-Tab ein Feld ändern (z. B. Name), auf den JSON-Tab wechseln. Danach dort etwas ändern und speichern. Zum Schluss: im JSON-Tab etwas tippen, <strong>ohne</strong> zu speichern, und in einem zweiten Browserfenster denselben Datenpunkt bearbeiten</td><td>Der neue Wert steht im JSON, der Speichern-Knopf gilt nicht als „ungespeichert" (kein Verwerfen-Dialog beim Weiterblättern). Nach dem Speichern aus dem JSON-Tab erscheint <strong>kein</strong> Warnband — die eigene Änderung ist keine fremde. Erst die Änderung aus dem zweiten Fenster bringt das Band „Das Objekt hat sich während der Bearbeitung geändert" samt „Verwerfen und neu laden"; der getippte Text bleibt bis dahin stehen (B-23). Dasselbe je einmal auf dem <strong>Alias-</strong>, <strong>SmartName-</strong> und <strong>Custom-Tab</strong> durchspielen: seit B-40 hängen alle vier am selben Draft-Hook, das Warnband gehört dem Editor und nicht mehr dem JSON-Tab</td><td>✅</td></tr>
</tbody>
</table>

## E · Escape

Escape schließt den Drawer, auch wenn der Fokus noch in der Tabelle steht. Prüft zugleich, dass gestapelte Dialoge Vorrang haben und ein ungespeicherter Entwurf nicht kommentarlos verfällt.

Seit dem Fix von B-25 ist Escape zweistufig, aber nur aus einem Textfeld des Drawers heraus: dort gibt es zuerst den Fokus an die Tabelle ab (E5), von überall sonst schließt es weiterhin beim ersten Druck (E1). E6 prüft die Kehrseite — wohin der Fokus nach dem Schließen geht. E7 hält fest, dass es nur noch **ein** X gibt: bis B-35 stapelte der Drawer einen eigenen Schließen-Knopf über den der Kopfzeile, beide mit derselben Wirkung.

E4 scheiterte nicht am Escape, sondern schon am Öffnen: der „Vollbild"-Knopf im History-Tab rief erst `onClose()` und dann `onOpenHistory()`, riss den Drawer also weg, während das Modal ihn verdeckte — das war B-27. Seit dem Fix ruft er nur noch `onOpenHistory`. Zwei Regressionstests in `ObjectDrawer.test.tsx` decken das inzwischen ab: der Öffnen-Teil (Drawer steht nach dem Klick noch) und der Escape-Teil (liegt ein Modal auf dem Stapel, hält der Drawer still). Außerhalb bleibt die Dialog-Oberfläche, wo die Stapelreihenfolge über die Montagereihenfolge der beiden `ui/Modal`-Portale entsteht — beim Durchgang deshalb weiterhin Escape **und** X abgehen, einmal mit Drawer und einmal mit „Editor als Dialog".

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>E1</td><td>Zeile anklicken, ohne in den Drawer zu klicken Escape</td><td>Zeile anklicken, Fokus in der Tabelle lassen, Escape drücken</td><td>Drawer schließt, Auswahl bleibt erhalten</td><td>✅</td></tr>
<tr><td>E2</td><td>JSON geändert, dann Escape</td><td>JSON-Tab ändern ohne zu speichern, Fokus aus dem Textfeld nehmen (Escape oder Klick in die Tabelle), Escape drücken</td><td>Rückfrage statt kommentarlos verwerfen</td><td>✅ (seit B-25 zweistufig: aus dem Textfeld heraus kostet dieselbe Prüfung zwei Escapes)</td></tr>
<tr><td>E3</td><td>Escape bei geschlossenem Drawer</td><td>Ohne offenen Drawer per ↑/↓ einen Fokusrahmen setzen, Escape drücken</td><td>Nur der Fokusrahmen verschwindet</td><td>✅</td></tr>
<tr><td>E4</td><td>History-Modal aus dem Editor öffnen, Escape</td><td>Datenpunkt mit History öffnen, im Editor das History-Symbol klicken, im Modal Escape drücken</td><td>Schließt nur das Modal, Drawer bleibt</td><td>✅ (seit dem Fix von B-27, beide Oberflächen durchgegangen; das Standhalten gegen Escape hält jetzt auch ein Test fest: <code>stands down from Escape while a modal is on the stack</code>)</td></tr>
<tr><td>E5</td><td>Escape aus einem Textfeld des Drawers</td><td>Zeile öffnen, in ein Textfeld klicken (JSON-, Custom- oder Alias-Tab), Escape drücken. Danach ohne Mausklick ↑/↓ drücken, dann ein zweites Mal Escape</td><td>Erstes Escape lässt den Drawer offen und gibt den Fokus an die Tabelle: ↑/↓ blättert sofort wieder. Zweites Escape schließt den Drawer wie E1 — mit ungespeichertem Entwurf mit Rückfrage. Prüft den Fix von B-25 (unbedingt auch mit unverändertem Entwurf, damit keine Rückfrage dazwischenkommt)</td><td>✅</td></tr>
<tr><td>E6</td><td>Fokus nach dem Schließen</td><td>Zeile öffnen, den Drawer über das X in der Kopfzeile schließen, dann ohne Mausklick ↑/↓ drücken</td><td>↑/↓ blättert weiter — der Fokus landet auf der Tabelle statt auf <code>&lt;body&gt;</code>. Gegenprobe mit Zweifenster-Modus (Drawer bleibt bei laufendem Editor stehen): der Fokus geht an die zuletzt bediente Liste</td><td>✅ (was wandert, ist der Fokusrahmen, nicht die Auswahl — so gebaut, siehe B5; dass beide Marker gleichzeitig sichtbar sind und auseinanderlaufen, ist als Idee <a href="ideas.md#r--one-cursor-instead-of-selection-plus-focus-ring">R</a> notiert)</td></tr>
<tr><td>E7</td><td>Nur ein X in der Kopfzeile</td><td>Zeile öffnen und die Kopfzeile ansehen, einmal als Drawer und einmal mit „Editor als Dialog". Den Mauszeiger auf dem X stehen lassen</td><td>Genau ein Schließen-Knopf, direkt neben dem Schraubenschlüssel — der Drawer setzt keinen zweiten darüber (B-35). Tooltip „Editor schließen" auf beiden Oberflächen; Klick schließt wie E6</td><td>✅ (nachgeprüft nach dem Fix von B-35)</td></tr>
</tbody>
</table>

## F · Umbenennen, Verschieben, Löschen

Operationen, die die ID unter dem offenen Editor wegziehen. Der Drawer muss der neuen ID folgen bzw. sauber schließen, statt auf einer verschwundenen ID hängen zu bleiben. **Nur mit Testdatenpunkten fahren** — F1–F3 verändern die Instanz.

F1 und F2 sind derselbe Fehler (B-28), nicht zwei: Umbenennen ist PUT-neu + DELETE-alt, und wenn die Löschung der alten ID die Objekt-Map erreicht, bevor die Mutation auflöst und der Editor auf die neue ID umgezogen ist, hält der Verschwunden-Effekt das für ein Löschen von außen und schließt. Ob es Umbenennen oder Verschieben trifft, ist Zeitfrage — deshalb stand F1 lange auf ✅, während F2 rot war. Beide fielen mit demselben Fix (Relocate-Guard am offenen Dialog). Weil es ein Wettlauf ist, taugt ein einzelner Durchlauf nicht als Beweis: künftige Durchgänge F1 und F2 **mehrfach** fahren, statt einmal je Zeile.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>F1</td><td>Aus dem Editor umbenennen</td><td>Testdatenpunkt öffnen, im Editor Umbenennen aufrufen, neue ID bestätigen</td><td>Drawer folgt der neuen ID, schließt nicht</td><td>✅ (nachgeprüft nach dem zweiten Fix zu B-28; der erste, über <code>useIsMutating</code>, fiel hier noch durch)</td></tr>
<tr><td>F2</td><td>Aus dem Editor verschieben</td><td>Denselben Datenpunkt öffnen, im Editor Verschieben aufrufen, neuen Pfad bestätigen</td><td>Drawer folgt der neuen ID</td><td>✅ (nachgeprüft nach dem zweiten Fix zu B-28, zusammen mit F1 — beide hingen am selben Wettlauf)</td></tr>
<tr><td>F3</td><td>Aus dem Editor löschen</td><td>Testdatenpunkt öffnen, im Editor Löschen aufrufen, Rückfrage bestätigen</td><td>Drawer schließt <strong>und</strong> die Spalten holen sich den frei gewordenen Platz</td><td>✅ (Spaltenbreite nachgeprüft nach dem Fix von B-21)</td></tr>
<tr><td>F4</td><td>Datenpunkt öffnen, JSON ändern, denselben über das <strong>Tabellen-Kontextmenü</strong> löschen, dann andere Zeile anklicken</td><td>Datenpunkt öffnen, JSON ändern; in der Tabelle Rechtsklick auf dieselbe Zeile → Löschen; danach eine andere Zeile anklicken</td><td>Editor öffnet normal. Vorher hing er bis zum Reload</td><td>✅ (Spaltenbreite: B-21; die dort beobachtete fehlende Sidebar-Rückkehr war K3-Verhalten, kein Defekt — K2 grün)</td></tr>
</tbody>
</table>

## G · Baum

Der zweite Einstieg in den Editor neben der Tabelle. Prüft besonders Ordnerknoten ohne eigenes Objekt, für die der Editor ein Gerüst erzeugt, das erst beim Speichern real wird.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>G1</td><td>Ordner-Stift im Baum</td><td>In der Sidebar über einen Ordnerknoten fahren, auf den Stift klicken</td><td>Drawer zeigt das Ordner-Objekt</td><td>✅</td></tr>
<tr><td>G2</td><td>Stift an einem Ordner ohne eigenes Objekt</td><td>Knoten ohne eigenes Objekt suchen, Stift klicken, im Editor speichern</td><td>Gerüst wird gezeigt, Speichern legt das Objekt an</td><td>✅ (derselbe Weg über die Tabelle: C7, seit dem Fix von B-29)</td></tr>
<tr><td>G3</td><td>Baum-Kontextmenü „Objekt bearbeiten"</td><td>Rechtsklick auf einen Baumknoten, Eintrag „Objekt bearbeiten" wählen</td><td>Öffnet den Drawer</td><td>✅</td></tr>
</tbody>
</table>

## H · Dual-Pane

Zwei Listen plus Drawer passen nicht nebeneinander, deshalb erzwingt der zweite Pane den Dialog. Prüft, dass die Oberfläche für die Dauer einer offenen Editor-Sitzung eingefroren bleibt und erst beim Neuöffnen umschaltet.

`editorSurface` löst sich aus `panel2Open || editorAsModal` auf, aber nur solange `editorOpen` false ist (`SelectionContext.tsx`, `if (editorOpen) return;`). Ein Wechsel des Rahmens bei offenem Editor würde `useEditorSelection` samt Dirty-Gate und Entwurf aushängen — ein ungespeicherter JSON-Text wäre kommentarlos weg. Deshalb friert die Oberfläche ein, statt live umzuschalten. H2 ist damit der einzige Zustand, in dem Drawer und zwei Panes gleichzeitig auf dem Schirm sind.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>H1</td><td>Zweiten Pane öffnen, Zeile anklicken</td><td>Zweiten Pane einschalten, danach eine Zeile anklicken</td><td>Dialog, kein Drawer</td><td>✅</td></tr>
<tr><td>H2</td><td>Einzel-Pane, Drawer öffnen, <strong>dann</strong> zweiten Pane dazuschalten</td><td>(1) Zweiten Pane ausschalten, „Editor als Dialog" aus. (2) Zeile anklicken → Drawer. (3) JSON-Tab, Text ändern, <strong>nicht</strong> speichern. (4) Jetzt den zweiten Pane über das Split-Symbol im Header einschalten</td><td>Kein Dialog springt auf, der Drawer bleibt stehen, der geänderte JSON-Text ist unverändert da. Auf dem Schirm: aktive Liste plus Drawer — der inaktive Pane ist per <code>hidden</code> ausgeblendet und belegt keinen Platz, bleibt aber montiert, sodass Spaltenbreiten und Scrollposition überleben. Dass die Liste dabei sichtbar umspringt, ist Absicht: Pane 1 wechselt im Dual-Modus auf einen eigenen, reduzierten Spaltensatz (<code>visibleColsOverride</code>), der Tabellenkopf ändert sich also mit jedem Umschalten</td><td>✅</td></tr>
<tr><td>H3</td><td>Danach schließen und neu öffnen</td><td>Drawer schließen, erneut eine Zeile anklicken</td><td>Jetzt Dialog</td><td>✅</td></tr>
</tbody>
</table>

## I · Umschalter und Freeze

Dasselbe Einfrieren wie in H, hier über die Einstellung „Objekt-Editor als Dialog" statt über den zweiten Pane. Prüft nebenbei die Dialog-Oberfläche selbst (Escape, Hintergrundklick).

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>I1</td><td>„Objekt-Editor als Dialog" ein, Zeile anklicken</td><td>Einstellungen öffnen, Umschalter „Objekt-Editor als Dialog" einschalten, speichern, Zeile anklicken</td><td>Vollbild-Dialog</td><td>✅</td></tr>
<tr><td>I2</td><td>Escape und Klick auf den Hintergrund</td><td>Dialog öffnen, Escape drücken; erneut öffnen, auf den abgedunkelten Hintergrund klicken; beides mit ungespeichertem JSON wiederholen</td><td>Schließen; mit ungespeichertem Entwurf erst nach Rückfrage</td><td>✅</td></tr>
<tr><td>I3</td><td>Dialog offen, <code>Ctrl+.</code>, Umschalter kippen, speichern</td><td>Dialog offen lassen, <code>Ctrl+.</code> drücken, Umschalter kippen, Speichern klicken</td><td>Editor bleibt unverändert, Entwurf überlebt. Erst Schließen und Neuöffnen wechselt die Oberfläche — Absicht, kein Defekt</td><td>✅</td></tr>
</tbody>
</table>

## J · Inline-Sperre

Bei offenem Drawer ist er die Editieroberfläche, also sperren die sieben Inline-Zellen der Tabelle. Prüft Sperre, Wiederfreigabe und die zwei bewussten Ausnahmen (Wert-Aktoren, Batch-Leiste).

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>J1</td><td>Drawer offen, Klick auf Rolle, Unit, Typ, Raum, Funktion, Name</td><td>Drawer offen lassen, in der Tabelle nacheinander auf die sechs Zellen klicken</td><td>Kein Dropdown, keine Stift-Symbole</td><td>✅</td></tr>
<tr><td>J2</td><td>Drawer zu, dieselben Zellen</td><td>Drawer schließen, dieselben Zellen erneut anklicken</td><td>Öffnen wieder normal</td><td>✅</td></tr>
<tr><td>J3</td><td>Drawer offen, Kontextmenü „Raum bearbeiten", danach Drawer schließen</td><td>Bei offenem Drawer Rechtsklick auf eine Zeile → „Raum bearbeiten"; danach den Drawer schließen und die Zelle beobachten</td><td>Beide Einträge sind ausgegraut (Tooltip nennt den Grund), Klick bewirkt nichts; Zelle klappt nach dem Schließen des Drawers <strong>nicht</strong> von selbst auf</td><td>✅ (nachgeprüft nach dem Fix von B-30)</td></tr>
<tr><td>J4</td><td>Drawer offen, Boolean-Schalter und Blitz-Knopf in der Wert-Spalte</td><td>Bei offenem Drawer einen Boolean-Schalter umlegen und den Blitz-Knopf einer Button-Zeile klicken</td><td>Funktionieren weiter (Absicht)</td><td>✅</td></tr>
<tr><td>J5</td><td>Drawer offen, Zeilen anhaken</td><td>Bei offenem Drawer mehrere Zeilen anhaken, in der Batch-Leiste z. B. die Rolle setzen</td><td>Batch-Leiste arbeitet normal (Absicht)</td><td>✅</td></tr>
</tbody>
</table>

## K · Sidebar

Der Drawer klappt die Sidebar automatisch ein, um Platz zu schaffen. Prüft, dass er nur seine eigene Automatik zurücknimmt und eine manuelle Entscheidung des Nutzers immer gewinnt — auch über einen Reload hinweg.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>K1</td><td>Sidebar offen, Drawer öffnen</td><td>Sidebar aufgeklappt lassen, Zeile anklicken</td><td>Sidebar klappt ein</td><td>✅</td></tr>
<tr><td>K2</td><td>Drawer schließen</td><td>Drawer per X schließen</td><td>Sidebar kommt zurück</td><td>✅</td></tr>
<tr><td>K3</td><td>Sidebar war schon eingeklappt, Drawer öffnen und schließen</td><td>Sidebar per <code>Ctrl+B</code> einklappen, dann Drawer öffnen und wieder schließen</td><td>Bleibt eingeklappt, und die Spalten passen sich beim Öffnen <em>und</em> Schließen an</td><td>✅ (nachgeprüft nach dem Fix von B-21 — genau der dort beschriebene Fall, vorher blieb die Spaltenbreite stehen)</td></tr>
<tr><td>K4</td><td>Drawer offen, Sidebar per <code>Ctrl+B</code> selbst aufklappen, Drawer schließen</td><td>Drawer öffnen (Sidebar klappt ein), <code>Ctrl+B</code> drücken, danach Drawer schließen</td><td>Bleibt offen — manuelle Entscheidung gewinnt</td><td>✅</td></tr>
<tr><td>K5</td><td>App neu laden</td><td>Sidebar manuell auf einen Zustand setzen, Drawer öffnen und schließen, dann F5</td><td>Sidebar startet nach der zuletzt <strong>manuell</strong> gesetzten Vorliebe, nicht nach dem Auto-Einklappen</td><td>✅</td></tr>
</tbody>
</table>

## L · Schmales Fenster

Unter 768 px ist für Tabelle und Drawer nebeneinander kein Platz. Prüft, dass der Drawer dort die volle Breite nimmt statt beides unbrauchbar schmal zu quetschen.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>L1</td><td>Fenster unter 768 px, Drawer öffnen</td><td>Fenster unter 768 px verschmälern (oder DevTools-Geräteansicht), Zeile anklicken</td><td>Drawer nimmt die volle Breite, Tabelle ausgeblendet</td><td>✅</td></tr>
</tbody>
</table>

## M · Kommandopalette

Der dritte Einstieg: `Ctrl+K` → „Objekt-Editor ein/aus". Prüft besonders den Fall ohne Auswahl, aber mit Fokusrahmen — für diese Registry gibt es kein Test-Harness.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>M1</td><td><code>Ctrl+K</code>, „Objekt-Editor ein/aus"</td><td>Zeile auswählen, <code>Ctrl+K</code>, „Objekt-Editor" tippen, Treffer mit Enter auslösen — zweimal</td><td>Schaltet um</td><td>✅</td></tr>
<tr><td>M2</td><td>Ohne Markierung, aber mit Fokusrahmen auf einer Zeile</td><td>Auswahl per Escape aufheben, mit ↑/↓ nur den Fokusrahmen setzen, Befehl über <code>Ctrl+K</code> auslösen; danach ohne Fokusrahmen wiederholen</td><td>Öffnet diese Zeile. Ohne beides passiert nichts</td><td>✅</td></tr>
</tbody>
</table>

## N · Drag & Drop

Drag & Drop und die Drawer-Markierung malen beide auf dieselbe Zeile, seit `ee0b022` über getrennte CSS-Kanäle. Prüft, dass sich Auswahl-Fläche und Drop-Rahmen nicht gegenseitig auslöschen. Nur relevant, wenn `dragDropEnabled` genutzt wird.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td>N1</td><td>Dual-Pane, Zeile auf ein <code>alias.0.*</code>-Ziel ziehen</td><td><code>dragDropEnabled</code> und zweiten Pane einschalten, Pane 2 auf <code>alias.0</code> filtern, Zeile aus Pane 1 auf eine Zielzeile ziehen</td><td>Grüner Rahmen am Ziel, Alias-Dialog vorbefüllt</td><td>✅</td></tr>
<tr><td>N2</td><td>Dasselbe Ziel gleichzeitig ausgewählt</td><td>Die Zielzeile vorher anklicken (Auswahl bleibt), dann erneut eine Zeile darauf ziehen</td><td>Blaue Fläche <strong>und</strong> grüner Rahmen. Seit <code>ee0b022</code> sind das zwei getrennte CSS-Kanäle; falls zu unruhig, umgestalten</td><td>✅</td></tr>
</tbody>
</table>

---

## O · Gerätetyp-Vorlagen

Der Vorlagen-Block im Dialog „Neuer Datenpunkt" (Objekttyp `device`/`channel` → „Gerätetyp-Vorlage verwenden"). Deckt ab, was die Suite nicht sieht: ob die Liste im Dialog scrollt statt ihn zu sprengen, ob das Dropdown am Bildschirmrand im Bild bleibt, und wie sich der Fehlerbericht bedienen lässt.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-09-20</th></tr></thead>
<tbody>
<tr><td>O1</td><td>Lange Liste scrollt im Dialog</td><td>Neuer Datenpunkt → <code>Gerät</code> → Vorlage anhaken → <code>Media player</code> (24 States). Fensterhöhe ca. 900 px</td><td>Die State-Liste scrollt in ihrem eigenen Kasten, der Dialog bleibt bei <code>min(760px, 92vh)</code>, „Anlegen" bleibt sichtbar</td><td>⬜</td></tr>
<tr><td>O2</td><td>Dropdown am unteren Rand</td><td>Dialog so öffnen, dass er am unteren Bildschirmrand endet, dann das Gerätetyp-Dropdown aufklappen</td><td>Liste bleibt im Bild, Filter-Feld hat direkt den Fokus, Tippen filtert, ↑/↓ bewegen die Markierung, Enter wählt, Escape schließt <strong>nur</strong> das Dropdown</td><td>⬜</td></tr>
<tr><td>O3</td><td>Klick daneben schließt das Dropdown</td><td>Dropdown aufklappen, dann ins ID-Feld klicken</td><td>Dropdown schließt, ohne die Auswahl zu ändern</td><td>⬜</td></tr>
<tr><td>O4</td><td>Fehlerbericht bedienbar</td><td>Vorlage gegen einen Namespace anlegen, in dem ein Ziel-State schon existiert und nicht überschrieben werden kann (Teilfehler erzwingen)</td><td>Bericht bleibt stehen, „Erneut versuchen" und „Schließen" sind per Tab erreichbar, Escape schließt den Dialog</td><td>⬜</td></tr>
<tr><td>O5</td><td>Während des Anlegens nicht wegklickbar</td><td>Vorlage mit vielen States gegen eine langsame Instanz anlegen und währenddessen Escape drücken bzw. neben den Dialog klicken</td><td>Dialog bleibt stehen, „Anlegen" ist ausgegraut, kein zweiter Durchlauf startbar</td><td>⬜</td></tr>
</tbody>
</table>

---

## P · States-Tab

Der **States**-Tab im Objekt-Editor (`common.states`, die Werte→Bezeichnung-Zuordnung eines aufzählbaren Datenpunkts). Nur sichtbar für einen `state`-Datenpunkt mit `common.type` `number` oder `string`. Deckt ab, was die Suite nicht sieht: Fokus, Scrollverhalten in der Drawer-Spalte, ob der reine Icon-Marker ohne Tooltip verständlich ist, und das Zusammenspiel mit Dirty-Gate und Spaltenanzeige.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-09-27</th></tr></thead>
<tbody>
<tr><td>P1</td><td>Fokus nach „Eintrag hinzufügen"</td><td>Datenpunkt mit `common.type` <code>number</code> oder <code>string</code> öffnen, States-Tab wählen, auf „Eintrag hinzufügen" klicken</td><td>Fokus landet direkt im Wert-Feld der neuen Zeile, ohne Zwischenklick</td><td>⬜</td></tr>
<tr><td>P2</td><td>Lange Liste scrollt im Tab</td><td>Eine Werteliste mit ca. 30 Einträgen laden (oder im JSON-Modus einfügen)</td><td>Die Zeilenliste scrollt in ihrem eigenen Bereich; Editor-Kopfzeile und die Save-Fußzeile bleiben stehen</td><td>⬜</td></tr>
<tr><td>P3</td><td>„Aktueller Wert"-Marker folgt live</td><td>States-Tab bei einem Datenpunkt öffnen, dessen Wert sich laufend ändert (z. B. ein zyklischer Zustand), Marker beobachten ohne selbst etwas zu tippen</td><td>Der Marker wandert auf die Zeile des jeweils aktuellen Werts, ohne den Draft zu verändern. Der Marker ist reiner Icon (blauer Punkt, kein Text) — mitprüfen, ob er auch ohne Hover auf den Tooltip als „das ist der aktuelle Wert" verständlich ist</td><td>⬜</td></tr>
<tr><td>P4</td><td>JSON-Modus, Hin- und Rückweg</td><td>„Als JSON bearbeiten" anhaken, eine Werte-Map einfügen, wieder abhaken; danach ein ungültiges JSON einfügen</td><td>Nach dem Abhaken zeigen die Zeilen die eingefügte Map, numerische Schlüssel numerisch sortiert; das ungültige JSON zeigt eine Fehlermeldung und lässt die Zeilen unverändert</td><td>⬜</td></tr>
<tr><td>P5</td><td>Tab-Wechsel verwirft den Rohtext</td><td>Im JSON-Modus einen nicht parsbaren Text stehen lassen, auf einen anderen Editor-Tab wechseln und zurück zum States-Tab</td><td>Der nicht parsbare Text ist absichtlich weg; die letzte gültige Map ist erhalten geblieben</td><td>⬜</td></tr>
<tr><td>P6</td><td>Dirty Gate</td><td>Eine Bezeichnung ändern, dann Escape drücken oder eine andere Zeile in der Tabelle anklicken</td><td>„Änderungen verwerfen?" erscheint; nach dem Speichern erscheint es beim gleichen Wechsel nicht mehr</td><td>⬜</td></tr>
<tr><td>P7</td><td>Legacy-Kodierung zeigt Bezeichnungen</td><td>Einen Datenpunkt öffnen, dessen <code>common.states</code> als Array vorliegt (<code>["off","on"]</code>), Wert-Spalte in der Tabelle und den Werte-Dialog ansehen</td><td>Beide zeigen die Bezeichnung aus dem Array, nicht nur ein einzelnes Zeichen</td><td>⬜</td></tr>
<tr><td>P8</td><td>Save gesperrt bei Fehler</td><td>Einen doppelten oder leeren Wert eintragen; danach im JSON-Modus denselben Zustand herstellen</td><td>„Speichern" ist ausgegraut; im JSON-Modus erscheint zusätzlich der Hinweistext, der auf die Liste zurückverweist</td><td>⬜</td></tr>
<tr><td>P9</td><td>Minimale Drawer-Breite</td><td>Drawer auf die minimale Breite (ca. 25 %) ziehen, States-Tab öffnen</td><td>Nichts läuft über den Rand hinaus; das Bezeichnung-Feld bleibt bedienbar</td><td>⬜</td></tr>
<tr><td>P10</td><td>Neue Bedienelemente in allen sechs Themes</td><td>States-Tab in <code>light</code>, <code>dark</code>, <code>abyss</code> und den drei Catppuccin-Themes öffnen, jeweils mit ein- und ausgeschaltetem „Als JSON bearbeiten"</td><td>Checkbox, Zeilenfelder, Fehler- und Hinweiszeile und der „aktuell"-Punkt sind in jedem Theme lesbar und passen zur Umgebung — keine weiße Systemzeichnung im dunklen Drawer</td><td>⬜</td></tr>
<tr><td>P11</td><td>Stale-Banner trifft den Raw-Modus</td><td>States-Tab im JSON-Modus öffnen, Text ändern, das Objekt von außen ändern (zweites Fenster oder Adapter), dann im Banner „Verwerfen und neu laden" drücken</td><td>Das Textfeld zeigt danach die neu geladene Map, nicht mehr den Text von vorher; Speichern schreibt genau das, was zu sehen ist</td><td>⬜</td></tr>
</tbody>
</table>

---

## Q · JSON-Tab, Einrückung

Tab, Shift+Tab und Enter im JSON-Tab (Idee [Y](ideas.md#y--indentation-keys-in-the-json-editor)). Die Suite deckt die reinen Edits und die Tastenverdrahtung ab, nicht aber den Undo-Stack des Browsers und nicht den Fokuswechsel — `document.execCommand` gibt es in jsdom nicht, dort läuft immer der Fallback-Pfad.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-09-28</th></tr></thead>
<tbody>
<tr><td>Q1</td><td>Tab rückt ein</td><td>Editor öffnen, JSON-Tab, Cursor an den Anfang einer Zeile setzen, Tab drücken</td><td>Zwei Leerzeichen erscheinen, der Fokus bleibt im Textfeld, das Syntax-Highlighting rutscht mit</td><td>⬜</td></tr>
<tr><td>Q2</td><td>Tab trifft den Tabstopp</td><td>Cursor auf eine ungerade Spalte setzen (z. B. hinter das erste Zeichen einer eingerückten Zeile), Tab drücken</td><td>Es wird nur auf das nächste Vielfache von 2 aufgefüllt, nicht stur um zwei Zeichen</td><td>⬜</td></tr>
<tr><td>Q3</td><td>Blockeinrückung</td><td>Mehrere Zeilen markieren (Maus oder Shift+↓), Tab drücken</td><td>Jede markierte Zeile wandert eine Ebene nach rechts, Leerzeilen bleiben leer, die Markierung umfasst danach dieselben Zeilen</td><td>⬜</td></tr>
<tr><td>Q4</td><td>Shift+Tab rückt aus</td><td>Denselben Block markieren, Shift+Tab drücken</td><td>Jede Zeile wandert eine Ebene nach links, nichts rutscht hinter den Zeilenanfang</td><td>⬜</td></tr>
<tr><td>Q5</td><td>Shift+Tab als Fluchtweg</td><td>Cursor in eine Zeile ohne führende Leerzeichen setzen, Shift+Tab drücken</td><td>Text bleibt unverändert, der Fokus verlässt das Textfeld nach hinten (Fokusring auf dem vorherigen Bedienelement) — das ist der Tastatur-Ausweg aus der Tab-Falle</td><td>⬜</td></tr>
<tr><td>Q6</td><td>Escape als Fluchtweg nach vorn</td><td>Cursor ins Textfeld, Escape drücken — einmal im Drawer, einmal mit Editor als Dialog</td><td>Drawer: Fokus springt zurück in die Tabelle, der Drawer bleibt offen (zweistufiges Escape). Dialog: der Dialog schließt</td><td>⬜</td></tr>
<tr><td>Q7</td><td>Enter hält die Einrückung</td><td>Ans Ende einer eingerückten Zeile klicken, Enter drücken</td><td>Der Cursor steht auf der neuen Zeile auf derselben Spalte wie der Text darüber</td><td>⬜</td></tr>
<tr><td>Q8</td><td>Enter öffnet ein Klammerpaar</td><td>Cursor zwischen <code>{</code> und <code>}</code> setzen, Enter drücken</td><td>Drei Zeilen: öffnende Klammer, leere Zeile eine Ebene tiefer mit dem Cursor darin, schließende Klammer auf der Ebene der öffnenden</td><td>⬜</td></tr>
<tr><td>Q9</td><td>Undo übersteht die Einrückung</td><td>Mehrfach Tab und Enter drücken, dann mehrfach Ctrl+Z</td><td>Jeder Schritt wird einzeln zurückgenommen, bis der Ausgangstext steht — der Entwurf wird nicht auf einen Schlag zurückgesetzt und nicht eingefroren</td><td>⬜</td></tr>
<tr><td>Q10</td><td>Speichern nach Einrückung</td><td>Ein Objekt per Tab/Enter umformatieren, Speichern drücken</td><td>Speichert ohne Syntaxfehler; die Formatierung ist reine Optik, das PUT enthält dasselbe Objekt</td><td>⬜</td></tr>
<tr><td>Q11</td><td>Scroll-Sync bleibt heil</td><td>Eine Zeile so weit einrücken, dass sie über die rechte Kante hinausläuft, dann waagerecht scrollen</td><td>Farbige Ebene und Text bleiben deckungsgleich</td><td>⬜</td></tr>
<tr><td>Q12</td><td>Import-Editor ist nicht betroffen</td><td><code>ImportDatapointsModal</code> öffnen, dort Tab drücken</td><td>Verhält sich wie vorher (Fokuswechsel) — die Tastenbehandlung sitzt nur im JSON-Tab des Objekt-Editors</td><td>⬜</td></tr>
</tbody>
</table>

---

## R · JSON-Tab, Zeilennummern

Die Zeilennummern-Spalte im JSON-Tab (Idee [H](ideas.md#h--line-numbers-in-the-json-editor)). Die Suite prüft Anzahl, Breite und die rote Markierung im DOM — nicht die **Ausrichtung** und nicht den Scroll-Gleichlauf, denn jsdom misst alles mit 0×0.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-09-28</th></tr></thead>
<tbody>
<tr><td>R1</td><td>Nummern sitzen auf ihrer Zeile</td><td>Editor öffnen, JSON-Tab, ein Objekt mit mindestens 30 Zeilen wählen, oben und unten vergleichen</td><td>Jede Nummer liegt auf derselben Grundlinie wie ihre Zeile — auch bei Zeile 30, ohne aufsummierten Versatz</td><td>⬜</td></tr>
<tr><td>R2</td><td>Senkrechter Gleichlauf</td><td>Im Textfeld nach unten scrollen (Rad und Cursor-Navigation)</td><td>Nummern scrollen mit, kein Nachziehen, keine halbe Zeile Versatz</td><td>⬜</td></tr>
<tr><td>R3</td><td>Waagerecht bleibt die Spalte stehen</td><td>Eine lange Zeile erzeugen, waagerecht scrollen</td><td>Die Nummernspalte bleibt sichtbar an ihrem Platz, nur Text und Farbebene wandern</td><td>⬜</td></tr>
<tr><td>R4</td><td>Breite wächst mit</td><td>Objekt mit unter 10 Zeilen, eines mit über 10 und eines mit über 100 Zeilen ansehen</td><td>Spalte wird breiter, wenn die Nummern mehr Stellen brauchen; jede Nummer steht vollständig in **einer** Zeile (kein Umbruch in einzelne Ziffern, siehe B-50 in <a href="bugs.md">bugs.md</a>); der Text springt entsprechend, ohne die Farbebene zu verschieben</td><td>⬜</td></tr>
<tr><td>R5</td><td>Fehlerzeile wird markiert</td><td>Ein Komma in der Mitte des Dokuments löschen, Speichern drücken</td><td>Unten die Fehlermeldung, und genau die Nummer der gemeldeten Zeile ist rot und fett — Zeile prüfen, nicht nur „irgendeine ist rot"</td><td>⬜</td></tr>
<tr><td>R6</td><td>Markierung verschwindet beim Tippen</td><td>Nach R5 ein Zeichen eingeben</td><td>Fehlerzeile und Meldung sind weg (<code>onDraftChange</code> setzt den Fehler zurück)</td><td>⬜</td></tr>
<tr><td>R7</td><td>Speicherfehler markiert nichts</td><td>Speichern mit gültigem JSON erzwingen, während die Instanz nicht erreichbar ist (z. B. Adapter kurz stoppen)</td><td>Fehlerzeile bleibt ungefärbt, nur die Meldung unten erscheint</td><td>⬜</td></tr>
<tr><td>R8</td><td>Schmaler Drawer</td><td>Drawer auf 25 % ziehen, JSON-Tab öffnen</td><td>Spalte kostet 2–3 Zeichen, der Text bleibt benutzbar, nichts wird abgeschnitten oder umgebrochen</td><td>⬜</td></tr>
<tr><td>R9</td><td>Alle sechs Themes</td><td>JSON-Tab in <code>light</code>, <code>dark</code>, <code>abyss</code> und den drei Catppuccin-Themes öffnen</td><td>Spaltenhintergrund, Trennlinie und Nummern sind vom Editor unterscheidbar und passen zum Theme — kein weißer Block im dunklen Drawer; Rot der Fehlerzeile bleibt lesbar</td><td>⬜</td></tr>
<tr><td>R10</td><td>Dialog-Oberfläche</td><td>Einstellung „Objekt-Editor als Dialog" einschalten, Editor neu öffnen, JSON-Tab</td><td>Spalte sieht gleich aus und läuft gleich mit wie im Drawer</td><td>⬜</td></tr>
<tr><td>R11</td><td>Markieren und Kopieren</td><td>Im Textfeld mehrere Zeilen markieren und mit Ctrl+C kopieren, danach über die Nummern ziehen</td><td>Die Nummern landen nicht in der Zwischenablage und lassen sich nicht markieren</td><td>⬜</td></tr>
<tr><td>R12</td><td>Zusammenspiel mit der Einrückung</td><td>Per Enter mehrere Zeilen einfügen und per Tab einrücken (Abschnitt Q)</td><td>Nummern kommen sofort dazu, bleiben deckungsgleich, Cursorzeile und Nummer passen zusammen</td><td>⬜</td></tr>
</tbody>
</table>

---

## Ohne automatische Abdeckung

Diese haben keinen Test hinter sich und verdienen besondere Aufmerksamkeit:

- **M2** — für die Kommandoregistry von `StateList` existiert kein Test-Harness
- **R1**–**R4**, **R9** — Ausrichtung, Scroll-Gleichlauf und Theme-Farben der Zeilennummern sind in jsdom nicht messbar (alles 0×0, keine Themes geladen); die Suite prüft nur Anzahl, Breite in `ch` und die geteilten Metrikwerte
- **Q9**, **Q5**, **Q6** — `document.execCommand` fehlt in jsdom, daher prüft die Suite nur den Fallback-Pfad; der native Undo-Stack und jeder Fokuswechsel sind ausschließlich im Browser prüfbar
- **E1**, Teil „Auswahl bleibt erhalten" — der Guard sitzt in `App.tsx`, wofür es keine Testdatei gibt
- **B3**, **B3b**, **C2** — jsdom misst jedes Element mit 0×0, ein echter Scrolltest ist dort nicht möglich. Die Tests zum Fix von B-19 prüfen nur die Verdrahtung (jede Zeile trägt ihr `data-index` und meldet sich beim Messer an) und die Platzhalter-Arithmetik (`virtualSpacers`), nicht das Ergebnis an der Fensterkante. Genau diese Lücke hat B-19 durch die Suite gelassen — und den ersten Fixversuch gleich mit, der bei grüner Suite immer noch danebenlag

## Bekannte Absichten, die wie Defekte aussehen

- **I3** — die Oberfläche friert für die Dauer einer Editor-Sitzung ein, damit ein Umschalten keinen laufenden Entwurf aushängt
- **J4**, **J5** — Schalter, Trigger und Batch-Leiste sind bewusst nicht gesperrt: sie schalten den Datenpunkt bzw. arbeiten auf angehakten Zeilen, statt einen Editor zu öffnen
- **H2** — der eingefrorene Drawer ist der einzige Fall, in dem Drawer und zwei Panes gleichzeitig zu sehen sind
