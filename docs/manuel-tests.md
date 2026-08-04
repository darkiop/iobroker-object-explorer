# Manuelle Tests — Objekt-Editor (Drawer & Dialog)

Abnahmeliste für den Umbau des Objekt-Editors auf Branch `feat/object-drawer`. Deckt ab, was die Testsuite nicht erreicht: Layout, Fokus, Scrollverhalten und alles, was erst im Browser gegen eine echte ioBroker-Instanz sichtbar wird.

**Voraussetzungen:** `npm run dev` (Port 5173) gegen eine echte Instanz · Fenster breiter als 768 px · Einstellung „Objekt-Editor als Dialog" **aus** · zweiter Pane **zu** · Gruppierung **an**.

**Status:** ⬜ offen · ✅ ok · ❌ Fehler · ➖ entfällt

Bei ❌ bitte einen Eintrag in [bugs.md](bugs.md) anlegen und hier die ID vermerken.

Die Statusspalte trägt das Datum des Durchgangs. Ein weiterer Durchgang bekommt eine **neue** Spalte rechts daneben, die alte bleibt stehen — so ist ablesbar, was ein Fix repariert und was er nebenbei zerlegt hat.

---

## A · Drawer, Grundlagen

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| A1 | Zeile anklicken | Editor öffnet als Spalte rechts, Tabelle bleibt sichtbar | ⬜ |
| A2 | Divider ziehen | Breite ändert sich, Tabellenspalten passen sich danach an | ⬜ |
| A3 | Doppelklick auf den Divider | Breite springt auf 40 % | ⬜ |
| A4 | Neu laden, Zeile anklicken | Zuvor gezogene Breite ist erhalten | ⬜ |
| A5 | X im Drawer | Schließt, Zeile bleibt markiert | ⬜ |

## B · Blättern mit ↑/↓

Hier saßen B-14 und B-15.

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| B1 | Drawer offen, ↑/↓ | Auswahl wandert, Editor zieht mit, Zeile ist sichtbar markiert | ⬜ |
| B2 | Drawer schließen, **erneut** öffnen, ↑/↓ | Zieht weiterhin mit. B-14 griff erst ab dem zweiten Öffnen | ⬜ |
| B3 | ↑/↓ bis an den Rand des sichtbaren Bereichs | Liste scrollt korrekt mit | ⬜ |
| B4 | ↑/↓ auf eine zugeklappte Gruppe zu | Gruppe klappt auf, Zeile wird markiert und angescrollt | ⬜ |
| B5 | Drawer zu, ↑/↓ | Nur Fokusrahmen wandert; Enter öffnet | ⬜ |

## C · Ordner, Kanal, Gerät

Diese Typen rendern als Separator-Zeile, nicht als normale Tabellenzeile. Hier saßen B-16 und B-17.

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| C1 | Mit ↑/↓ auf eine Ordner-, Kanal- oder Gerätezeile | Flächig blau markiert, identisch zu einem Datenpunkt — nicht nur ein Rahmen | ⬜ |
| C2 | Solche Zeile außerhalb des Sichtbereichs anfahren | Wird angescrollt | ⬜ |
| C3 | Mit der Maus über die Zeile fahren | Stift erscheint, Klick öffnet den Editor | ⬜ |
| C4 | Symbole prüfen | Geräte zeigen das Geräte-, Kanäle das Kanal-Symbol | ⬜ |
| C5 | Echter Ordner | Nicht kursiv, nicht blass, kein Tooltip „Virtueller Ordner" | ⬜ |
| C6 | Echter virtueller Ordner (Pfadsegment ohne Objekt) | Weiterhin kursiv, blass, mit Tooltip | ⬜ |

## D · Dirty-Gate

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| D1 | JSON ändern, dann ↓ | „Änderungen verwerfen?" erscheint, Editor wechselt nicht | ⬜ |
| D2 | Im Dialog abbrechen | Markierung springt auf die ursprüngliche Zeile zurück, Entwurf steht noch | ⬜ |
| D3 | Nochmal ↓, bestätigen | Wechselt, Entwurf verworfen | ⬜ |
| D4 | Details-Tab, Rolle ändern, dann ↓ | Keine Rückfrage — speichert pro Feld | ⬜ |
| D5 | JSON-Tab speichern | Toast, Drawer bleibt offen | ⬜ |
| D6 | Details-, History- oder Skripte-Tab | Speichern-Knopf ausgegraut | ⬜ |

## E · Escape

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| E1 | Zeile anklicken, ohne in den Drawer zu klicken Escape | Drawer schließt, Auswahl bleibt erhalten | ⬜ |
| E2 | JSON geändert, dann Escape | Rückfrage statt kommentarlos verwerfen | ⬜ |
| E3 | Escape bei geschlossenem Drawer | Nur der Fokusrahmen verschwindet | ⬜ |
| E4 | History-Modal aus dem Editor öffnen, Escape | Schließt nur das Modal, Drawer bleibt | ⬜ |

## F · Umbenennen, Verschieben, Löschen

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| F1 | Aus dem Editor umbenennen | Drawer folgt der neuen ID, schließt nicht | ⬜ |
| F2 | Aus dem Editor verschieben | Drawer folgt der neuen ID | ⬜ |
| F3 | Aus dem Editor löschen | Drawer schließt | ⬜ |
| F4 | Datenpunkt öffnen, JSON ändern, denselben über das **Tabellen-Kontextmenü** löschen, dann andere Zeile anklicken | Editor öffnet normal. Vorher hing er bis zum Reload | ⬜ |

## G · Baum

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| G1 | Ordner-Stift im Baum | Drawer zeigt das Ordner-Objekt | ⬜ |
| G2 | Stift an einem Ordner ohne eigenes Objekt | Gerüst wird gezeigt, Speichern legt das Objekt an | ⬜ |
| G3 | Baum-Kontextmenü „Objekt bearbeiten" | Öffnet den Drawer | ⬜ |

## H · Dual-Pane

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| H1 | Zweiten Pane öffnen, Zeile anklicken | Dialog, kein Drawer | ⬜ |
| H2 | Einzel-Pane, Drawer öffnen, **dann** zweiten Pane dazuschalten | Bleibt Drawer bis zum Schließen, Entwurf überlebt | ⬜ |
| H3 | Danach schließen und neu öffnen | Jetzt Dialog | ⬜ |

## I · Umschalter und Freeze

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| I1 | „Objekt-Editor als Dialog" ein, Zeile anklicken | Vollbild-Dialog | ⬜ |
| I2 | Escape und Klick auf den Hintergrund | Schließen; mit ungespeichertem Entwurf erst nach Rückfrage | ⬜ |
| I3 | Dialog offen, `Ctrl+.`, Umschalter kippen, speichern | Editor bleibt unverändert, Entwurf überlebt. Erst Schließen und Neuöffnen wechselt die Oberfläche — Absicht, kein Defekt | ⬜ |

## J · Inline-Sperre

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| J1 | Drawer offen, Klick auf Rolle, Unit, Typ, Raum, Funktion, Name | Kein Dropdown, keine Stift-Symbole | ⬜ |
| J2 | Drawer zu, dieselben Zellen | Öffnen wieder normal | ⬜ |
| J3 | Drawer offen, Kontextmenü „Raum bearbeiten", danach Drawer schließen | Passiert nichts; Zelle klappt danach **nicht** von selbst auf | ⬜ |
| J4 | Drawer offen, Boolean-Schalter und Blitz-Knopf in der Wert-Spalte | Funktionieren weiter (Absicht) | ⬜ |
| J5 | Drawer offen, Zeilen anhaken | Batch-Leiste arbeitet normal (Absicht) | ⬜ |

## K · Sidebar

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| K1 | Sidebar offen, Drawer öffnen | Sidebar klappt ein | ⬜ |
| K2 | Drawer schließen | Sidebar kommt zurück | ⬜ |
| K3 | Sidebar war schon eingeklappt, Drawer öffnen und schließen | Bleibt eingeklappt | ⬜ |
| K4 | Drawer offen, Sidebar per `Ctrl+B` selbst aufklappen, Drawer schließen | Bleibt offen — manuelle Entscheidung gewinnt | ⬜ |
| K5 | App neu laden | Sidebar startet nach der zuletzt **manuell** gesetzten Vorliebe, nicht nach dem Auto-Einklappen | ⬜ |

## L · Schmales Fenster

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| L1 | Fenster unter 768 px, Drawer öffnen | Drawer nimmt die volle Breite, Tabelle ausgeblendet | ⬜ |

## M · Kommandopalette

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| M1 | `Ctrl+K`, „Objekt-Editor ein/aus" | Schaltet um | ⬜ |
| M2 | Ohne Markierung, aber mit Fokusrahmen auf einer Zeile | Öffnet diese Zeile. Ohne beides passiert nichts | ⬜ |

## N · Drag & Drop

Nur relevant, wenn `dragDropEnabled` genutzt wird.

| # | Test | Erwartet | 2026-08-04 |
|---|---|---|---|
| N1 | Dual-Pane, Zeile auf ein `alias.0.*`-Ziel ziehen | Grüner Rahmen am Ziel, Alias-Dialog vorbefüllt | ⬜ |
| N2 | Dasselbe Ziel gleichzeitig ausgewählt | Blaue Fläche **und** grüner Rahmen. Seit `ee0b022` sind das zwei getrennte CSS-Kanäle; falls zu unruhig, umgestalten | ⬜ |

---

## Ohne automatische Abdeckung

Diese beiden haben keinen Test hinter sich und verdienen besondere Aufmerksamkeit:

- **M2** — für die Kommandoregistry von `StateList` existiert kein Test-Harness
- **E1**, Teil „Auswahl bleibt erhalten" — der Guard sitzt in `App.tsx`, wofür es keine Testdatei gibt

## Bekannte Absichten, die wie Defekte aussehen

- **I3** — die Oberfläche friert für die Dauer einer Editor-Sitzung ein, damit ein Umschalten keinen laufenden Entwurf aushängt
- **J4**, **J5** — Schalter, Trigger und Batch-Leiste sind bewusst nicht gesperrt: sie schalten den Datenpunkt bzw. arbeiten auf angehakten Zeilen, statt einen Editor zu öffnen
- **H2** — der eingefrorene Drawer ist der einzige Fall, in dem Drawer und zwei Panes gleichzeitig zu sehen sind
