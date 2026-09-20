# Device Type Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Creating a `device` or `channel` in `NewDatapointModal` can optionally apply a device type template and create the matching child states in one submit.

**Architecture:** A generated, committed catalog of 38 device templates (derived from `iobroker.type-detector@3.0.5`) feeds a pure selection module, which feeds a new picker component inside the existing modal. Submitting runs one new batch mutation that creates the parent first, then each selected child sequentially, collecting failures instead of throwing, and patches the React Query cache exactly once.

**Tech Stack:** React 18, TypeScript (strict, `noUnusedLocals`/`noUnusedParameters`), TanStack React Query v5, Tailwind v4, Vitest + @testing-library/react + jsdom, lucide-react.

**Design:** [../specs/2026-09-20-device-type-templates-design.md](../specs/2026-09-20-device-type-templates-design.md) · **Idea:** W in [../../ideas.md](../../ideas.md)

---

## Context you need before starting

Read these first — the plan assumes you know them:

- `src/components/modals/NewDatapointModal.tsx` — the dialog being extended. ~460 lines, one `<form>`, fields rendered conditionally on `objectType`.
- `src/hooks/useObjectMutations.ts:96` — `useCreateDatapoint`, the existing single-object create. The new batch mutation lives beside it.
- `src/api/iobroker.ts:1701` — `createObject(id, common, objectType)`, a PUT that throws `Error('API error: <status> <statusText>')` on a non-ok response.
- `src/context/ToastContext.tsx:60` — `useToast()` returns `showToast(message, type, action?)`. `type` is required on purpose.
- `src/components/modals/CreateAliasModal.test.tsx` — the house style for modal tests: `vi.mock` the hooks barrel `../../hooks/useStates`, `cleanup()` in `afterEach` because dialogs portal into `document.body`.

House rules that will bite you if ignored:

- **Project language is English.** Code, identifiers, comments, commit messages — all English. Only user-facing UI strings are bilingual, written inline as `isEn ? 'Create' : 'Anlegen'`. Do **not** add strings to `src/utils/i18n.ts`; that module resolves ioBroker's localized `common.name` objects and is unrelated.
- **Tailwind v4 with themed class overrides.** `src/styles/themes/*.css` override Tailwind's *generated class names*. Reuse the utility combinations already present in `NewDatapointModal.tsx` rather than inventing new ones, or the six themes will not follow.
- Tests live next to the code: `foo.ts` → `foo.test.ts`.

Commands:

| | |
|---|---|
| Test (once) | `npm test` |
| Test one file | `npx vitest run src/utils/deviceTemplates.test.ts` |
| Type check | `npx tsc --noEmit -p tsconfig.app.json` |
| Lint | `npm run lint` |

---

## File Structure

**Created:**

| Path | Responsibility |
|---|---|
| `scripts/gen-device-templates.mjs` | One-off generator. Reads an unpacked `iobroker.type-detector` tarball, writes the catalog. Never imported by the app, never run by a build. |
| `src/utils/deviceTemplatesData.ts` | **Generated** catalog only: the `TemplateState` / `DeviceTemplate` interfaces and `DEVICE_TEMPLATES` (38 entries). Rewritten wholesale by every generator run — never hand-edit. |
| `src/utils/deviceTemplates.ts` | Hand-written. Re-exports the types, derives `DEVICE_TEMPLATES_BY_KEY`, and holds the pure helpers `templateStateId` / `templateCommon`. The import surface for every consumer — nothing outside this file imports `deviceTemplatesData`. No IO, no React. |
| `src/utils/deviceTemplates.test.ts` | Catalog invariants + helper behaviour. |
| `src/utils/templateSelection.ts` | Pure selection state: preselect rule, rename validation, collision detection, mapping a selection to create items. No React. |
| `src/utils/templateSelection.test.ts` | Selection logic. |
| `src/components/modals/DeviceTemplatePicker.tsx` | The type dropdown + state list. Controlled: takes `rows`, emits changes. |
| `src/components/modals/DeviceTemplatePicker.test.tsx` | Picker behaviour. |
| `src/components/modals/NewDatapointModal.test.tsx` | New — the modal has no test today. |

**Modified:**

| Path | Change |
|---|---|
| `src/hooks/useObjectMutations.ts` | Add `useCreateObjectsMany` beside `useCreateDatapoint`. |
| `src/hooks/useObjectMutations.test.tsx` | Append the batch-mutation cases. The file exists with 9 tests for `useSetState` / `useCreateDatapoint` / the delete mutations, and already has `mockCreateObject` / `makeWrapper` / `makeQueryClient` helpers plus a `vi.mock('../api/iobroker')` — reuse them, do not add a second mock. Note the `.tsx` extension: the tests render a provider, and esbuild's `.ts` loader does not parse JSX. |
| `src/hooks/useStates.ts` | Re-export `useCreateObjectsMany` from the barrel. |
| `src/components/modals/NewDatapointModal.tsx` | Template checkbox, picker, preview line, batch submit, result list. |
| `docs/ideas.md`, `docs/features.md`, `docs/manuel-tests.md`, `CLAUDE.md` | Documentation. |

Why the catalog is two files: the generator rewrites its output wholesale, so anything hand-written that lives in it is lost on the next run. Keeping `DEVICE_TEMPLATES` alone in `deviceTemplatesData.ts` means the helpers can be edited like ordinary code, and consumers still see one module (`deviceTemplates.ts`) rather than choosing between two.

Why `templateSelection.ts` is separate from the picker: every rule worth testing (which rows start checked, what a rename does, when a row collides) is pure data-to-data. Keeping it out of the component means those tests need no DOM, and the picker's own tests only have to prove that clicks reach the right function.

---

## Task 0: Branch

**Files:** none

- [ ] **Step 1: Confirm the working tree is clean**

```bash
git status --short
```

Expected: no output. If `src/components/modals/NewDatapointModal.tsx` still shows as modified, **stop** — those are unrelated in-progress changes that must be committed on `master` first (decided during design).

- [ ] **Step 2: Create the branch**

```bash
git checkout -b feat/device-type-templates
```

Expected: `Switched to a new branch 'feat/device-type-templates'`

---

## Task 1: Generated catalog

**Files:**
- Create: `scripts/gen-device-templates.mjs`
- Create: `src/utils/deviceTemplates.ts` (written by the script)
- Create: `src/utils/deviceTemplates.test.ts`

Background: `iobroker.type-detector` exports only `Types` and `ChannelDetector`. The `patterns` object we need is a `var` inside the `ChannelDetector()` function body, so it cannot be imported. The generator slices three regions out of the package's `index.js` (the `Types` enum, the `SharedPatterns` object, the `patterns` object) and evaluates them in a `vm` sandbox whose global returns `undefined` for unknown identifiers — the patterns reference helper functions like `roleOrEnumBlind` that we do not need and that would otherwise throw `ReferenceError`.

- [ ] **Step 1: Write the failing test**

Create `src/utils/deviceTemplates.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { DEVICE_TEMPLATES, DEVICE_TEMPLATES_BY_KEY, templateStateId, templateCommon } from './deviceTemplates';
import { isValidIoBrokerId } from './validation';

describe('DEVICE_TEMPLATES catalog', () => {
  it('holds the 37 templates that survive both filters', () => {
    expect(DEVICE_TEMPLATES).toHaveLength(37);
  });

  it('has no duplicate keys', () => {
    const keys = DEVICE_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('drops the chart pattern, which has no state with a defaultRole', () => {
    expect(DEVICE_TEMPLATES.some((t) => t.key === 'chart')).toBe(false);
  });

  it('drops the image pattern, which keeps only indicator states', () => {
    // Upstream `image` is a URL plus maintenance flags. The URL state carries no
    // defaultRole, so the filter leaves four indicators and nothing to create.
    expect(DEVICE_TEMPLATES.some((t) => t.key === 'image')).toBe(false);
  });

  it('has no duplicate state name inside one template', () => {
    for (const t of DEVICE_TEMPLATES) {
      const names = t.states.map((s) => s.name);
      expect(new Set(names).size, `duplicate name in ${t.key}`).toBe(names.length);
    }
  });

  it('gives every state a non-empty role and a name that forms a valid id', () => {
    for (const t of DEVICE_TEMPLATES) {
      expect(t.states.length, `${t.key} has no states`).toBeGreaterThan(0);
      for (const s of t.states) {
        expect(s.role, `${t.key}.${s.name}`).not.toBe('');
        expect(isValidIoBrokerId(templateStateId('javascript.0.parent', s.name)), `${t.key}.${s.name}`).toBe(true);
      }
    }
  });

  it('labels every template in both languages', () => {
    for (const t of DEVICE_TEMPLATES) {
      expect(t.label.en, t.key).toBeTruthy();
      expect(t.label.de, t.key).toBeTruthy();
    }
  });

  it('gives every template at least one required state', () => {
    for (const t of DEVICE_TEMPLATES) {
      expect(t.states.some((s) => s.required), `${t.key} has no required state`).toBe(true);
    }
  });

  it('gives every template at least one non-indicator state', () => {
    for (const t of DEVICE_TEMPLATES) {
      expect(t.states.some((s) => !s.indicator), `${t.key} is all indicators`).toBe(true);
    }
  });

  it('indexes by key', () => {
    expect(DEVICE_TEMPLATES_BY_KEY.get('dimmer')?.label.en).toBe('Dimmer');
    expect(DEVICE_TEMPLATES_BY_KEY.get('nope')).toBeUndefined();
  });
});

describe('dimmer template', () => {
  const dimmer = DEVICE_TEMPLATES.find((t) => t.key === 'dimmer')!;

  it('carries SET as the required, writable, percent-valued level', () => {
    const set = dimmer.states.find((s) => s.name === 'SET')!;
    expect(set).toMatchObject({
      role: 'level.dimmer', type: 'number', write: true, read: true, required: true, indicator: false, unit: '%',
    });
  });

  it('marks the maintenance states as indicators', () => {
    const unreach = dimmer.states.find((s) => s.name === 'UNREACH')!;
    expect(unreach).toMatchObject({ role: 'indicator.maintenance.unreach', indicator: true, required: false, write: false });
  });
});

describe('thermostat template', () => {
  it('carries the defaultStates map on MODE', () => {
    const mode = DEVICE_TEMPLATES.find((t) => t.key === 'thermostat')!.states.find((s) => s.name === 'MODE')!;
    expect(mode.states).toEqual({ '0': 'AUTO', '1': 'MANUAL' });
  });
});

describe('templateStateId', () => {
  it('appends the name as the last segment', () => {
    expect(templateStateId('alias.0.Living.Lamp', 'SET')).toBe('alias.0.Living.Lamp.SET');
  });
});

describe('templateCommon', () => {
  it('maps a template state onto common, omitting unit and states when absent', () => {
    const onSet = DEVICE_TEMPLATES.find((t) => t.key === 'dimmer')!.states.find((s) => s.name === 'ON_SET')!;
    expect(templateCommon(onSet, 'Switch')).toEqual({
      name: 'Switch', type: 'boolean', role: 'switch.light', read: true, write: true,
    });
  });

  it('carries unit and states through when present', () => {
    const set = DEVICE_TEMPLATES.find((t) => t.key === 'dimmer')!.states.find((s) => s.name === 'SET')!;
    expect(templateCommon(set, 'Level')).toMatchObject({ unit: '%' });

    const mode = DEVICE_TEMPLATES.find((t) => t.key === 'thermostat')!.states.find((s) => s.name === 'MODE')!;
    expect(templateCommon(mode, 'Mode').states).toEqual({ '0': 'AUTO', '1': 'MANUAL' });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/utils/deviceTemplates.test.ts`
Expected: FAIL — `Failed to resolve import "./deviceTemplates"`.

- [ ] **Step 3: Write the generator**

Create `scripts/gen-device-templates.mjs`:

```js
// One-off generator for src/utils/deviceTemplates.ts. Not part of any build.
//
// iobroker.type-detector exports only `Types` and `ChannelDetector`; the
// `patterns` object we need is a `var` inside the ChannelDetector function
// body. So we slice the three relevant source regions out of its index.js and
// evaluate them in a sandbox whose global answers `undefined` for every unknown
// identifier — the patterns reference enum-detection helpers we do not need.
//
// Usage (the package is deliberately NOT a dependency of this repo):
//   cd "$(mktemp -d)" && npm pack iobroker.type-detector@3.0.5 && tar xzf *.tgz
//   node <repo>/scripts/gen-device-templates.mjs ./package/index.js <repo>/src/utils/deviceTemplates.ts

import fs from 'node:fs';
import vm from 'node:vm';

const SRC = process.argv[2];
const OUT = process.argv[3];
if (!SRC || !OUT) {
  console.error('usage: gen-device-templates.mjs <type-detector/index.js> <out.ts>');
  process.exit(1);
}

// No upstream equivalent — curated here. A new upstream pattern key throws below
// rather than shipping an unlabelled entry.
const LABELS = {
  airCondition:    { en: 'Air conditioner',     de: 'Klimaanlage' },
  blinds:          { en: 'Blind',               de: 'Jalousie' },
  blindButtons:    { en: 'Blind (buttons)',     de: 'Jalousie (Tasten)' },
  button:          { en: 'Button',              de: 'Taster' },
  buttonSensor:    { en: 'Button sensor',       de: 'Tastsensor' },
  camera:          { en: 'Camera',              de: 'Kamera' },
  cie:             { en: 'Light (CIE)',         de: 'Licht (CIE)' },
  ct:              { en: 'Light (color temp.)', de: 'Licht (Farbtemperatur)' },
  dimmer:          { en: 'Dimmer',              de: 'Dimmer' },
  door:            { en: 'Door',                de: 'Tür' },
  fireAlarm:       { en: 'Fire alarm',          de: 'Feuermelder' },
  floodAlarm:      { en: 'Flood alarm',         de: 'Wassermelder' },
  gate:            { en: 'Gate',                de: 'Tor' },
  hue:             { en: 'Light (hue)',         de: 'Licht (Farbton)' },
  humidity:        { en: 'Humidity',            de: 'Luftfeuchtigkeit' },
  image:           { en: 'Image',               de: 'Bild' },
  info:            { en: 'Info',                de: 'Info' },
  levelSlider:     { en: 'Slider',              de: 'Schieberegler' },
  light:           { en: 'Light',               de: 'Licht' },
  location:        { en: 'Location',            de: 'Standort' },
  location_one:    { en: 'Location (single)',   de: 'Standort (einzeln)' },
  lock:            { en: 'Lock',                de: 'Schloss' },
  mediaPlayer:     { en: 'Media player',        de: 'Media-Player' },
  motion:          { en: 'Motion',              de: 'Bewegung' },
  rgb:             { en: 'Light (RGB)',         de: 'Licht (RGB)' },
  rgbSingle:       { en: 'Light (RGB single)',  de: 'Licht (RGB einzeln)' },
  rgbwSingle:      { en: 'Light (RGBW single)', de: 'Licht (RGBW einzeln)' },
  socket:          { en: 'Socket',              de: 'Steckdose' },
  temperature:     { en: 'Temperature',         de: 'Temperatur' },
  thermostat:      { en: 'Thermostat',          de: 'Thermostat' },
  vacuumCleaner:   { en: 'Vacuum cleaner',      de: 'Staubsauger' },
  volume:          { en: 'Volume',              de: 'Lautstärke' },
  volumeGroup:     { en: 'Volume group',        de: 'Lautstärke-Gruppe' },
  warning:         { en: 'Warning',             de: 'Warnung' },
  weatherCurrent:  { en: 'Weather (current)',   de: 'Wetter (aktuell)' },
  weatherForecast: { en: 'Weather (forecast)',  de: 'Wetter (Vorhersage)' },
  window:          { en: 'Window',              de: 'Fenster' },
  windowTilt:      { en: 'Window (tilt)',       de: 'Fenster (gekippt)' },
};

const L = fs.readFileSync(SRC, 'utf8').split('\n');
const typesStart = L.findIndex((l) => l.includes('var Types = {'));
const typesEnd = L.findIndex((l, i) => i > typesStart && /^\};\s*$/.test(l));
const sharedStart = L.findIndex((l) => l.includes('var SharedPatterns = {'));
const sharedEnd = L.findIndex((l, i) => i > sharedStart && /^\};\s*$/.test(l));
const patStart = L.findIndex((l) => l.includes('var patterns = {'));
const patEnd = L.findIndex((l, i) => i > patStart && /^ {4}\};\s*$/.test(l));
if ([typesStart, typesEnd, sharedStart, sharedEnd, patStart, patEnd].some((i) => i < 0)) {
  throw new Error('Upstream layout changed — could not locate Types / SharedPatterns / patterns');
}

const head = [...L.slice(typesStart, typesEnd + 1), ...L.slice(sharedStart, sharedEnd + 1)].join('\n');
const body = L.slice(patStart, patEnd + 1).join('\n').replace(/^ {4}var patterns = \{/, 'var patterns = {');
const sandbox = new Proxy({}, { has: () => true, get: (t, k) => (k in t ? t[k] : undefined) });
vm.runInNewContext(`${head}\n${body}\n;out = patterns;`, sandbox);
const patterns = sandbox.out;

const STATE_TYPES = ['array', 'boolean', 'file', 'json', 'mixed', 'number', 'object', 'string'];

/** Upstream `type` may be an array ('boolean,number'); take the first known one. */
function pickType(s) {
  const raw = s.defaultType ?? s.type;
  const first = Array.isArray(raw) ? raw[0] : raw;
  return first && STATE_TYPES.includes(first) ? first : 'mixed';
}

const entries = [];
for (const [key, pat] of Object.entries(patterns)) {
  const states = (pat.states || []).filter((s) => s.defaultRole);
  if (!states.length) continue; // drops `chart`
  // A pattern whose surviving states are all indicators can only create
  // maintenance flags — no device, no value, nothing worth offering. Drops
  // `image`, whose URL state is the substance and carries no defaultRole.
  if (!states.some((s) => !s.indicator)) continue;
  const label = LABELS[key];
  if (!label) throw new Error(`No label curated for pattern key "${key}"`);
  const seen = new Set();
  const mapped = [];
  for (const s of states) {
    if (seen.has(s.name)) continue; // upstream `multiple` patterns repeat a name
    seen.add(s.name);
    mapped.push({
      name: s.name,
      role: s.defaultRole,
      type: pickType(s),
      write: s.write === true,
      read: s.read !== false,
      required: !!s.required,
      indicator: !!s.indicator,
      ...(s.defaultUnit ? { unit: s.defaultUnit } : {}),
      ...(s.defaultStates ? { states: s.defaultStates } : {}),
    });
  }
  entries.push({ key, type: pat.type, label, states: mapped });
}
entries.sort((a, b) => a.label.en.localeCompare(b.label.en));

/** One state per line — a 2-space-indented JSON dump of this table is 3800 lines. */
function serializeTemplate(t) {
  const states = t.states.map((s) => `      ${JSON.stringify(s)},`).join('\n');
  return `  {\n    key: ${JSON.stringify(t.key)},\n    type: ${JSON.stringify(t.type)},\n    label: ${JSON.stringify(t.label)},\n    states: [\n${states}\n    ],\n  },`;
}

const out = `// GENERATED FILE — regenerate with scripts/gen-device-templates.mjs.
// Curated labels live in that script, everything else is derived.
//
// Source: iobroker.type-detector@3.0.5, the \`patterns\` object inside
// \`ChannelDetector()\` in its index.js. That object is NOT exported (the package
// exports only \`Types\` and \`ChannelDetector\`), so the generator evaluates that
// source range in a sandbox. type-detector is deliberately not a dependency of
// this repo — the generator is pointed at an unpacked tarball.
//
// Which fields carry over, and why: type-detector is a *detector*, so its \`role\`
// entries are RegExps and useless for creating objects. The fields upstream marks
// "for detection irrelevant, but will be used by iobroker.devices"
// (\`defaultRole\`, \`defaultUnit\`, \`defaultStates\`, \`defaultType\`) exist for
// creating objects, which is exactly our case. States without a \`defaultRole\` are
// dropped ("only states WITH defaultRole will show up in UI"), which removes the
// \`chart\` pattern entirely. Upstream \`type\` may list several; the first is taken,
// and a state with no type at all becomes 'mixed'.

import type { IoBrokerObjectCommon } from '../types/iobroker';

/** One state a device template creates below the device/channel. */
export interface TemplateState {
  /** Last ID segment, from type-detector's \`name\` (SET, ACTUAL, ON_SET, …). */
  name: string;
  /** \`common.role\`, from \`defaultRole\`. */
  role: string;
  type: 'array' | 'boolean' | 'file' | 'json' | 'mixed' | 'number' | 'object' | 'string';
  write: boolean;
  read: boolean;
  /** Pre-checked in the picker. */
  required: boolean;
  /** Indicator states (WORKING, UNREACH, LOWBAT, …) are grouped separately. */
  indicator: boolean;
  unit?: string;
  states?: Record<string, string>;
}

/** A device type offered when creating a device or channel. */
export interface DeviceTemplate {
  /** type-detector pattern key, e.g. 'dimmer'. Stable id, never shown. */
  key: string;
  /** type-detector \`Types\` value. Several keys can share one (location/location_one). */
  type: string;
  label: { en: string; de: string };
  states: TemplateState[];
}

export const DEVICE_TEMPLATES: DeviceTemplate[] = [
${entries.map(serializeTemplate).join('\n')}
];

export const DEVICE_TEMPLATES_BY_KEY: ReadonlyMap<string, DeviceTemplate> =
  new Map(DEVICE_TEMPLATES.map((t) => [t.key, t]));

/** Child object id a template state gets below \`parentId\`. */
export function templateStateId(parentId: string, name: string): string {
  return \`\${parentId}.\${name}\`;
}

/** \`common\` payload for one template state. \`name\` is the display name. */
export function templateCommon(s: TemplateState, name: string): Partial<IoBrokerObjectCommon> {
  return {
    name,
    type: s.type,
    role: s.role,
    read: s.read,
    write: s.write,
    ...(s.unit ? { unit: s.unit } : {}),
    ...(s.states ? { states: s.states } : {}),
  };
}
`;

fs.writeFileSync(OUT, out);
console.log(`${entries.length} templates, ${entries.reduce((n, e) => n + e.states.length, 0)} states -> ${OUT}`);
```

- [ ] **Step 4: Run the generator**

```bash
REPO="$PWD"
TMP="$(mktemp -d)"
cd "$TMP" && npm pack iobroker.type-detector@3.0.5 && tar xzf iobroker.type-detector-3.0.5.tgz
node "$REPO/scripts/gen-device-templates.mjs" ./package/index.js "$REPO/src/utils/deviceTemplates.ts"
cd "$REPO" && rm -rf "$TMP"
```

Expected: `37 templates, 363 states -> …/src/utils/deviceTemplatesData.ts`

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/utils/deviceTemplates.test.ts`
Expected: PASS, 17 tests.

If the count assertions fail, the upstream version resolved to something other than 3.0.5 — pin it and regenerate rather than adjusting the numbers.

- [ ] **Step 6: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add scripts/gen-device-templates.mjs src/utils/deviceTemplates.ts src/utils/deviceTemplates.test.ts
git commit -m "feat(templates): add generated device type catalog

Derived from iobroker.type-detector@3.0.5's patterns object, which is not
exported — the generator slices and sandbox-evaluates that source range.
37 templates, 363 states; `chart` drops out because no state of it carries
a defaultRole, `image` because the ones that do are all indicators."
```

---

## Task 2: Selection logic

**Files:**
- Create: `src/utils/templateSelection.ts`
- Create: `src/utils/templateSelection.test.ts`

This module owns everything the picker knows about state without owning any DOM. `parentId` is the id typed into the modal's ID field and changes on every keystroke, so collisions are recomputed rather than captured once.

- [ ] **Step 1: Write the failing test**

Create `src/utils/templateSelection.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { DEVICE_TEMPLATES_BY_KEY } from './deviceTemplates';
import {
  initialSelection, setRowChecked, setAllChecked, renameRow,
  revalidate, selectedCreateItems, hasBlockingError, checkedCount,
} from './templateSelection';

const dimmer = DEVICE_TEMPLATES_BY_KEY.get('dimmer')!;
const noIds = new Set<string>();

describe('initialSelection', () => {
  it('checks the required states only', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', noIds);
    expect(rows.filter((r) => r.checked).map((r) => r.name)).toEqual(['SET']);
  });

  it('keeps every state as a row, checked or not', () => {
    expect(initialSelection(dimmer, 'alias.0.Lamp', noIds)).toHaveLength(dimmer.states.length);
  });

  it('unchecks and marks a row whose target id already exists', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    const set = rows.find((r) => r.name === 'SET')!;
    expect(set.collision).toBe(true);
    expect(set.checked).toBe(false);
  });
});

describe('setRowChecked / setAllChecked', () => {
  it('toggles one row by name', () => {
    const rows = setRowChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'ACTUAL', true);
    expect(rows.find((r) => r.name === 'ACTUAL')!.checked).toBe(true);
    expect(rows.find((r) => r.name === 'SET')!.checked).toBe(true);
  });

  it('checks everything except colliding rows', () => {
    const rows = setAllChecked(initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.ACTUAL'])), true);
    expect(rows.find((r) => r.name === 'ACTUAL')!.checked).toBe(false);
    expect(rows.filter((r) => r.checked)).toHaveLength(dimmer.states.length - 1);
  });

  it('unchecks everything', () => {
    expect(setAllChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), false).some((r) => r.checked)).toBe(false);
  });

  it('counts the checked rows', () => {
    expect(checkedCount(initialSelection(dimmer, 'alias.0.Lamp', noIds))).toBe(1);
  });
});

describe('renameRow', () => {
  it('renames and keeps the row checked', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'Level', 'alias.0.Lamp', noIds);
    const row = rows.find((r) => r.source.name === 'SET')!;
    expect(row.name).toBe('Level');
    expect(row.error).toBeUndefined();
  });

  it('flags an empty name', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', '', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('invalid');
  });

  it('flags a name that does not form a valid id', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('invalid');
  });

  it('flags a name that duplicates another row', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'ACTUAL', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('duplicate');
  });

  it('flags a rename onto an existing object as a collision', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'Level', 'alias.0.Lamp', new Set(['alias.0.Lamp.Level']));
    const row = rows.find((r) => r.source.name === 'SET')!;
    expect(row.collision).toBe(true);
    expect(row.checked).toBe(false);
  });
});

describe('revalidate', () => {
  it('recomputes collisions against a new parent id, keeping the checked set', () => {
    const rows = setRowChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'ACTUAL', true);
    const moved = revalidate(rows, 'alias.0.Other', new Set(['alias.0.Other.ACTUAL']));
    expect(moved.find((r) => r.name === 'ACTUAL')!.collision).toBe(true);
    expect(moved.find((r) => r.name === 'ACTUAL')!.checked).toBe(false);
    expect(moved.find((r) => r.name === 'SET')!.checked).toBe(true);
  });

  it('clears a collision that no longer applies', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    expect(revalidate(rows, 'alias.0.Other', noIds).find((r) => r.name === 'SET')!.collision).toBe(false);
  });
});

describe('selectedCreateItems', () => {
  it('maps the checked rows onto create items below the parent', () => {
    const rows = setRowChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'ON_SET', true);
    const items = selectedCreateItems(rows, 'alias.0.Lamp');
    expect(items).toEqual([
      {
        id: 'alias.0.Lamp.SET',
        objectType: 'state',
        common: { name: 'SET', type: 'number', role: 'level.dimmer', read: true, write: true, unit: '%' },
      },
      {
        id: 'alias.0.Lamp.ON_SET',
        objectType: 'state',
        common: { name: 'ON_SET', type: 'boolean', role: 'switch.light', read: true, write: true },
      },
    ]);
  });

  it('returns nothing when no row is checked', () => {
    expect(selectedCreateItems(setAllChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), false), 'alias.0.Lamp')).toEqual([]);
  });
});

describe('hasBlockingError', () => {
  it('is false for a clean selection', () => {
    expect(hasBlockingError(initialSelection(dimmer, 'alias.0.Lamp', noIds))).toBe(false);
  });

  it('is true while a checked row carries a rename error', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    expect(hasBlockingError(rows)).toBe(true);
  });

  it('ignores an error on an unchecked row', () => {
    let rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    rows = setRowChecked(rows, 'SET', false); // addressed by source name, not the edited one
    expect(hasBlockingError(rows)).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/utils/templateSelection.test.ts`
Expected: FAIL — `Failed to resolve import "./templateSelection"`.

- [ ] **Step 3: Write the implementation**

Create `src/utils/templateSelection.ts`:

```ts
import type { DeviceTemplate, TemplateState } from './deviceTemplates';
import { templateStateId, templateCommon } from './deviceTemplates';
import { isValidIdSegment } from './validation';
import type { IoBrokerObjectCommon } from '../types/iobroker';

/** One line in the device template picker. */
export interface TemplateRow {
  /** Current last ID segment — starts as `source.name` and is inline-editable. */
  name: string;
  source: TemplateState;
  checked: boolean;
  /** The target id already exists; the row is force-unchecked. */
  collision: boolean;
  error?: 'invalid' | 'duplicate';
}

/** What `useCreateObjectsMany` consumes. Mirrors CreateManyItem there. */
export interface TemplateCreateItem {
  id: string;
  objectType: 'state';
  common: Partial<IoBrokerObjectCommon>;
}

function collides(name: string, parentId: string, existingIds: Set<string>): boolean {
  return parentId.trim() !== '' && existingIds.has(templateStateId(parentId, name));
}

/**
 * Rows for a freshly picked template, with the required states checked. Every
 * template in the catalog has at least one — the generator drops the ones that
 * do not, so there is no empty-selection case to guard here.
 */
export function initialSelection(
  template: DeviceTemplate,
  parentId: string,
  existingIds: Set<string>
): TemplateRow[] {
  return template.states.map((source) => {
    const collision = collides(source.name, parentId, existingIds);
    return { name: source.name, source, checked: source.required && !collision, collision };
  });
}

/**
 * Checks or unchecks one row, addressed by its **template state name** — not by
 * its current display name, which the user can edit into a duplicate of another
 * row's. Matching on the editable name would toggle both of them at once.
 */
export function setRowChecked(rows: TemplateRow[], sourceName: string, checked: boolean): TemplateRow[] {
  return rows.map((r) => (r.source.name === sourceName && !r.collision ? { ...r, checked } : r));
}

/** Neither an errored nor a colliding row can be created, so "All" skips both. */
export function setAllChecked(rows: TemplateRow[], checked: boolean): TemplateRow[] {
  return rows.map((r) => ({ ...r, checked: checked ? (!r.collision && r.error === undefined) : false }));
}

export function checkedCount(rows: TemplateRow[]): number {
  return rows.filter((r) => r.checked).length;
}

/** Renames the row whose `source.name` matches, then revalidates every row. */
export function renameRow(
  rows: TemplateRow[],
  sourceName: string,
  next: string,
  parentId: string,
  existingIds: Set<string>
): TemplateRow[] {
  const renamed = rows.map((r) => (r.source.name === sourceName ? { ...r, name: next } : r));
  return revalidate(renamed, parentId, existingIds);
}

/**
 * Recomputes `collision` and `error` for every row — called after a rename and
 * whenever the parent id changes. Keeps each row's `checked` flag except that a
 * colliding row is always unchecked.
 */
export function revalidate(
  rows: TemplateRow[],
  parentId: string,
  existingIds: Set<string>
): TemplateRow[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);

  return rows.map((r) => {
    let error: TemplateRow['error'];
    // A row's name is one ID segment, so dots are invalid here even though they
    // are legal in a full id. Validating the segment alone also means a
    // half-typed parent id cannot make every row look broken.
    if (r.name.trim() === '' || !isValidIdSegment(r.name)) {
      error = 'invalid';
    } else if ((counts.get(r.name) ?? 0) > 1) {
      error = 'duplicate';
    }
    const collision = error === undefined && collides(r.name, parentId, existingIds);
    return { ...r, error, collision, checked: r.checked && !collision };
  });
}

/** True while a checked row cannot be created as named. */
export function hasBlockingError(rows: TemplateRow[]): boolean {
  return rows.some((r) => r.checked && r.error !== undefined);
}

export function selectedCreateItems(rows: TemplateRow[], parentId: string): TemplateCreateItem[] {
  return rows
    .filter((r) => r.checked && r.error === undefined)
    .map((r) => {
      // isValidIdSegment trims before testing, so a padded name validates clean
      // — the created object must not carry the padding.
      const name = r.name.trim();
      return {
        id: templateStateId(parentId, name),
        objectType: 'state' as const,
        common: templateCommon(r.source, name),
      };
    });
}
```

Note on the name check: a row's name is a single ID segment, so it goes through `isValidIdSegment` (`src/utils/validation.ts:17`, already used for the same "rename to one segment" case in `MoveDatapointModal.tsx:50`) rather than the full-id `isValidIoBrokerId`. Using the full-id check would accept a dotted name and quietly create a nested state instead of a flat one. The collision check is separate and requires a non-empty `parentId`, so a half-typed id marks nothing invalid.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/utils/templateSelection.test.ts`
Expected: PASS, 19 tests.

- [ ] **Step 5: Type check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/utils/templateSelection.ts src/utils/templateSelection.test.ts
git commit -m "feat(templates): add pure selection logic for the template picker

Preselect rule, inline rename validation, collision detection against
existing ids, and the mapping to create items — all data-to-data so the
picker component keeps no rules of its own."
```

---

## Task 3: Batch create mutation

**Files:**
- Modify: `src/hooks/useObjectMutations.ts` (add after `useCreateDatapoint`, which ends at line 145)
- Modify: `src/hooks/useStates.ts` (barrel re-export)
- Modify: `src/hooks/useObjectMutations.test.tsx` (exists, with helpers to reuse — see the File Structure table)

- [ ] **Step 1: Write the failing test**

Append this `describe` block to `src/hooks/useObjectMutations.test.tsx`, adapting it to the file's existing `mockCreateObject` / `makeWrapper` / `makeQueryClient` helpers rather than re-declaring the mock and wrapper shown here:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { queryKeys } from './queryKeys';

const createObject = vi.hoisted(() => vi.fn());

vi.mock('../api/iobroker', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/iobroker')>()),
  createObject,
}));

import { useCreateObjectsMany } from './useObjectMutations';

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const parent = { id: 'alias.0.Lamp', objectType: 'device' as const, common: { name: 'Lamp' } };
const child = (name: string) => ({
  id: `alias.0.Lamp.${name}`,
  objectType: 'state' as const,
  common: { name, type: 'boolean', role: 'switch.light', read: true, write: true },
});

describe('useCreateObjectsMany', () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  });

  it('creates the parent first, then every child, in order', async () => {
    createObject.mockResolvedValue(undefined);
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: wrapper(client) });

    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] });
    });

    expect(createObject.mock.calls.map((c) => c[0])).toEqual([
      'alias.0.Lamp', 'alias.0.Lamp.SET', 'alias.0.Lamp.ACTUAL',
    ]);
    expect(createObject.mock.calls[0][2]).toBe('device');
    expect(createObject.mock.calls[1][2]).toBe('state');
  });

  it('reports every id it created', async () => {
    createObject.mockResolvedValue(undefined);
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: wrapper(client) });

    let outcome!: Awaited<ReturnType<typeof result.current.mutateAsync>>;
    await act(async () => {
      outcome = await result.current.mutateAsync({ parent, children: [child('SET')] });
    });

    expect(outcome.created).toEqual(['alias.0.Lamp', 'alias.0.Lamp.SET']);
    expect(outcome.failed).toEqual([]);
  });

  it('skips the children when the parent fails, and reports them as blocked', async () => {
    createObject.mockRejectedValueOnce(new Error('API error: 500 Server Error'));
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: wrapper(client) });

    let outcome!: Awaited<ReturnType<typeof result.current.mutateAsync>>;
    await act(async () => {
      outcome = await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] });
    });

    expect(createObject).toHaveBeenCalledTimes(1);
    expect(outcome.created).toEqual([]);
    expect(outcome.failed.map((f) => f.id)).toEqual(['alias.0.Lamp', 'alias.0.Lamp.SET', 'alias.0.Lamp.ACTUAL']);
    expect(outcome.failed[0].message).toContain('500');
  });

  it('keeps going when one child fails and resolves instead of throwing', async () => {
    createObject
      .mockResolvedValueOnce(undefined)                                   // parent
      .mockRejectedValueOnce(new Error('API error: 404 Not Found'))       // SET
      .mockResolvedValueOnce(undefined);                                  // ACTUAL
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: wrapper(client) });

    let outcome!: Awaited<ReturnType<typeof result.current.mutateAsync>>;
    await act(async () => {
      outcome = await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] });
    });

    expect(outcome.created).toEqual(['alias.0.Lamp', 'alias.0.Lamp.ACTUAL']);
    expect(outcome.failed).toEqual([{ id: 'alias.0.Lamp.SET', message: 'API error: 404 Not Found' }]);
  });

  it('patches the objects cache once, with every created object', async () => {
    createObject.mockResolvedValue(undefined);
    client.setQueryData(queryKeys.objects.all, { 'existing.0.a': { _id: 'existing.0.a', type: 'state', common: {}, native: {} } });
    const setSpy = vi.spyOn(client, 'setQueriesData');

    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: wrapper(client) });
    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] });
    });

    await waitFor(() => expect(setSpy).toHaveBeenCalledTimes(1));
    const cached = client.getQueryData<Record<string, unknown>>(queryKeys.objects.all);
    expect(Object.keys(cached!).sort()).toEqual(['alias.0.Lamp', 'alias.0.Lamp.ACTUAL', 'alias.0.Lamp.SET', 'existing.0.a']);
  });

  it('does not patch the cache when nothing was created', async () => {
    createObject.mockRejectedValue(new Error('API error: 500 Server Error'));
    const setSpy = vi.spyOn(client, 'setQueriesData');

    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: wrapper(client) });
    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET')] });
    });

    expect(setSpy).not.toHaveBeenCalled();
  });
});
```

Note on the keys: both are plain const arrays in `src/hooks/queryKeys.ts:29-34`, not functions, so neither takes parentheses. `queryKeys.objects.root` is `['objects']` — the prefix the mutation patches through `setQueriesData`; `queryKeys.objects.all` is `['objects', 'all']` — one concrete query underneath it, which is what the test seeds and reads back.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/hooks/useObjectMutations.test.tsx`
Expected: FAIL — `useCreateObjectsMany` is not exported.

- [ ] **Step 3: Write the implementation**

Add to `src/hooks/useObjectMutations.ts`, directly below `useCreateDatapoint`:

```ts
export interface CreateManyItem {
  id: string;
  objectType: 'state' | 'folder' | 'device' | 'channel';
  common: Partial<IoBrokerObjectCommon>;
}

export interface CreateManyResult {
  created: string[];
  failed: { id: string; message: string }[];
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Creates a parent object and its children in one run.
 *
 * Three deliberate differences from `useCreateDatapoint`:
 *  - it never rejects. Every failure is collected into `CreateManyResult.failed`
 *    so the dialog can show a per-id report and offer a retry of just those.
 *  - the children run sequentially. Each `createObject` is its own REST request;
 *    a 24-state template fired in parallel is needless pressure on one instance,
 *    and a partial failure would no longer be readable in order.
 *  - the cache is patched once at the end, not once per object. Patching per
 *    object would be N cache writes and N renders across the whole table — the
 *    pattern realtimePatch.ts exists to avoid.
 *
 * No `setState` call: template states get no initial value. A state without a
 * value is valid in ioBroker, and an invented default would be a claim about the
 * device that nothing supports.
 */
export function useCreateObjectsMany() {
  const queryClient = useQueryClient();
  return useMutation<CreateManyResult, never, { parent: CreateManyItem; children: CreateManyItem[] }>({
    mutationFn: async ({ parent, children }) => {
      const created: string[] = [];
      const failed: { id: string; message: string }[] = [];

      try {
        await createObject(parent.id, parent.common, parent.objectType);
        created.push(parent.id);
      } catch (e) {
        const message = errorMessage(e);
        failed.push({ id: parent.id, message });
        for (const c of children) {
          failed.push({ id: c.id, message: `Parent ${parent.id} failed: ${message}` });
        }
        return { created, failed };
      }

      for (const c of children) {
        try {
          await createObject(c.id, c.common, c.objectType);
          created.push(c.id);
        } catch (e) {
          failed.push({ id: c.id, message: errorMessage(e) });
        }
      }
      return { created, failed };
    },
    onSuccess: (result, { parent, children }) => {
      if (result.created.length === 0) return;
      const byId = new Map<string, CreateManyItem>([parent, ...children].map((i) => [i.id, i]));
      queryClient.setQueriesData(
        { queryKey: queryKeys.objects.root },
        (old: Record<string, IoBrokerObject> | undefined) => {
          if (!old) return old;
          const next = { ...old };
          for (const id of result.created) {
            const item = byId.get(id);
            if (!item) continue;
            next[id] = {
              _id: id,
              type: item.objectType,
              common: item.common as IoBrokerObjectCommon,
              native: {},
            } as IoBrokerObject;
          }
          return next;
        }
      );
    },
  });
}
```

- [ ] **Step 4: Confirm the barrel needs no change**

`src/hooks/useStates.ts` re-exports `./useObjectMutations` with `export *`, so the new hook is already exported. Verify and change nothing.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/hooks/useObjectMutations.test.tsx`
Expected: PASS, 6 tests in the `useCreateObjectsMany` block.

- [ ] **Step 6: Type check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useObjectMutations.ts src/hooks/useObjectMutations.test.tsx
git commit -m "feat(hooks): add useCreateObjectsMany for template creation

Parent first, children sequentially, failures collected rather than
thrown, and a single cache patch at the end instead of one per object."
```

---

## Task 4: The picker component

**Files:**
- Create: `src/components/modals/DeviceTemplatePicker.tsx`
- Create: `src/components/modals/DeviceTemplatePicker.test.tsx`

The component is fully controlled: the modal owns `templateKey` and `rows`, the picker renders them and reports intent. It holds exactly one piece of local state, the dropdown's open flag and its filter text.

- [ ] **Step 1: Write the failing test**

Create `src/components/modals/DeviceTemplatePicker.test.tsx`:

```tsx
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import { initialSelection } from '../../utils/templateSelection';
import DeviceTemplatePicker from './DeviceTemplatePicker';

const dimmer = DEVICE_TEMPLATES_BY_KEY.get('dimmer')!;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPicker(overrides: Partial<React.ComponentProps<typeof DeviceTemplatePicker>> = {}) {
  const onTemplateChange = vi.fn();
  const onRowsChange = vi.fn();
  const result = render(
    <DeviceTemplatePicker
      templateKey="dimmer"
      rows={initialSelection(dimmer, 'alias.0.Lamp', new Set())}
      parentId="alias.0.Lamp"
      existingIds={new Set<string>()}
      language="en"
      onTemplateChange={onTemplateChange}
      onRowsChange={onRowsChange}
      {...overrides}
    />
  );
  return { ...result, onTemplateChange, onRowsChange };
}

describe('DeviceTemplatePicker', () => {
  it('shows the selected template label and the checked count', () => {
    renderPicker();
    expect(screen.getByRole('button', { name: /Dimmer/ })).toBeTruthy();
    expect(screen.getByText('1 of 9')).toBeTruthy();
  });

  it('lists every template state, indicators included', () => {
    renderPicker();
    expect(screen.getByText('SET')).toBeTruthy();
    expect(screen.getByText('ON_ACTUAL')).toBeTruthy();
    expect(screen.getByText('UNREACH')).toBeTruthy();
  });

  it('opens the dropdown and filters templates by label', () => {
    renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.change(screen.getByPlaceholderText('Filter…'), { target: { value: 'thermo' } });
    const list = screen.getByRole('listbox');
    expect(within(list).getByText('Thermostat')).toBeTruthy();
    expect(within(list).queryByText('Socket')).toBeNull();
  });

  it('reports a template change by key', () => {
    const { onTemplateChange } = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.click(within(screen.getByRole('listbox')).getByText('Socket'));
    expect(onTemplateChange).toHaveBeenCalledWith('socket');
  });

  it('reports a row toggle', () => {
    const { onRowsChange } = renderPicker();
    fireEvent.click(screen.getByRole('checkbox', { name: 'ACTUAL' }));
    const rows = onRowsChange.mock.calls[0][0];
    expect(rows.find((r: { source: { name: string } }) => r.source.name === 'ACTUAL').checked).toBe(true);
  });

  it('checks and unchecks everything', () => {
    const { onRowsChange } = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(onRowsChange.mock.calls[0][0].every((r: { checked: boolean }) => r.checked)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'None' }));
    expect(onRowsChange.mock.calls[1][0].some((r: { checked: boolean }) => r.checked)).toBe(false);
  });

  it('reports an inline rename', () => {
    const { onRowsChange } = renderPicker();
    fireEvent.change(screen.getByDisplayValue('SET'), { target: { value: 'Level' } });
    const rows = onRowsChange.mock.calls[0][0];
    expect(rows.find((r: { source: { name: string } }) => r.source.name === 'SET').name).toBe('Level');
  });

  it('marks a colliding row and disables its checkbox', () => {
    renderPicker({
      rows: initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET'])),
      existingIds: new Set(['alias.0.Lamp.SET']),
    });
    const box = screen.getByRole('checkbox', { name: 'SET' }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText('exists')).toBeTruthy();
  });

  it('shows the German labels', () => {
    renderPicker({ language: 'de' });
    expect(screen.getByText('1 von 9')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alle' })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/DeviceTemplatePicker.test.tsx`
Expected: FAIL — cannot resolve `./DeviceTemplatePicker`.

- [ ] **Step 3: Write the implementation**

Create `src/components/modals/DeviceTemplatePicker.tsx`:

```tsx
import { useState } from 'react';
import { ChevronDown, AlertTriangle } from 'lucide-react';
import { DEVICE_TEMPLATES, DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import type { TemplateRow } from '../../utils/templateSelection';
import { setRowChecked, setAllChecked, renameRow, checkedCount } from '../../utils/templateSelection';

interface Props {
  templateKey: string;
  rows: TemplateRow[];
  /** The id typed into the modal's ID field — collisions are relative to it. */
  parentId: string;
  existingIds: Set<string>;
  language: 'en' | 'de';
  onTemplateChange: (key: string) => void;
  onRowsChange: (rows: TemplateRow[]) => void;
}

export default function DeviceTemplatePicker({
  templateKey, rows, parentId, existingIds, language, onTemplateChange, onRowsChange,
}: Props) {
  const isEn = language === 'en';
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');

  const selected = DEVICE_TEMPLATES_BY_KEY.get(templateKey);
  const label = selected ? (isEn ? selected.label.en : selected.label.de) : '';
  const visible = filter.trim()
    ? DEVICE_TEMPLATES.filter((t) =>
        `${t.label.en} ${t.label.de} ${t.key}`.toLowerCase().includes(filter.toLowerCase()))
    : DEVICE_TEMPLATES;

  // Indicator states are listed last, behind a separator — they are the same
  // five on almost every template and would otherwise bury the real ones.
  const main = rows.filter((r) => !r.source.indicator);
  const indicators = rows.filter((r) => r.source.indicator);

  function renderRow(row: TemplateRow) {
    return (
      <div key={row.source.name} className="flex items-center gap-2 px-2 py-1">
        <input
          type="checkbox"
          aria-label={row.name}
          checked={row.checked}
          disabled={row.collision}
          onChange={(e) => onRowsChange(setRowChecked(rows, row.source.name, e.target.checked))}
          className="shrink-0 disabled:opacity-40"
        />
        <input
          type="text"
          value={row.name}
          aria-label={`${isEn ? 'ID segment for' : 'ID-Segment für'} ${row.source.name}`}
          onChange={(e) => onRowsChange(renameRow(rows, row.source.name, e.target.value, parentId, existingIds))}
          className={`w-28 shrink-0 px-1 py-0.5 text-xs rounded border bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 ${
            row.error ? 'border-red-400 dark:border-red-500' : 'border-gray-300 dark:border-gray-600'
          }`}
        />
        <span className="flex-1 min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">{row.source.role}</span>
        <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{row.source.type}</span>
        {row.source.unit && <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{row.source.unit}</span>}
        {row.source.write && <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500" title={isEn ? 'writable' : 'schreibbar'}>W</span>}
        {row.collision && (
          <span className="shrink-0 flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle size={11} />{isEn ? 'exists' : 'existiert'}
          </span>
        )}
        {row.error === 'invalid' && <span className="shrink-0 text-xs text-red-500">{isEn ? 'invalid' : 'ungültig'}</span>}
        {row.error === 'duplicate' && <span className="shrink-0 text-xs text-red-500">{isEn ? 'duplicate' : 'doppelt'}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {/* Device type dropdown */}
      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Device type' : 'Gerätetyp'}</span>
      <div className="relative">
        <button
          type="button"
          onClick={() => { setOpen((o) => !o); setFilter(''); }}
          className="w-full flex items-center justify-between px-2 py-1.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-xs text-gray-700 dark:text-gray-200"
        >
          <span>{label}</span>
          <ChevronDown size={14} />
        </button>
        {open && (
          <div className="absolute z-10 left-0 right-0 mt-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-lg">
            <input
              type="text"
              autoFocus
              value={filter}
              placeholder={isEn ? 'Filter…' : 'Filtern…'}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full px-2 py-1 text-xs border-b border-gray-200 dark:border-gray-700 bg-transparent text-gray-700 dark:text-gray-200"
            />
            <div role="listbox" className="max-h-48 overflow-y-auto">
              {visible.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="option"
                  aria-selected={t.key === templateKey}
                  onClick={() => { onTemplateChange(t.key); setOpen(false); }}
                  className={`w-full text-left px-2 py-1 text-xs hover:bg-gray-100 dark:hover:bg-gray-700 ${
                    t.key === templateKey ? 'text-blue-600 dark:text-blue-400' : 'text-gray-700 dark:text-gray-200'
                  }`}
                >
                  {isEn ? t.label.en : t.label.de}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* State list */}
      <div className="flex items-center justify-between mt-1">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          {isEn ? 'States' : 'States'}{' '}
          <span className="font-normal">
            {checkedCount(rows)} {isEn ? 'of' : 'von'} {rows.length}
          </span>
        </span>
        <div className="flex gap-1">
          <button type="button" onClick={() => onRowsChange(setAllChecked(rows, true))}
            className="px-2 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">
            {isEn ? 'All' : 'Alle'}
          </button>
          <button type="button" onClick={() => onRowsChange(setAllChecked(rows, false))}
            className="px-2 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">
            {isEn ? 'None' : 'Keine'}
          </button>
        </div>
      </div>
      <div className="max-h-56 overflow-y-auto rounded border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700/60">
        {main.map(renderRow)}
        {indicators.length > 0 && (
          <div className="px-2 py-1 text-xs text-gray-400 dark:text-gray-500 bg-gray-50 dark:bg-gray-800/60">
            {isEn ? 'Indicators' : 'Indikatoren'}
          </div>
        )}
        {indicators.map(renderRow)}
      </div>
    </div>
  );
}
```

The count renders as two adjacent text nodes (`1 of 9`) — the test asserts `screen.getByText('1 of 9')`, so keep them inside one element as written.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/modals/DeviceTemplatePicker.test.tsx`
Expected: PASS, 9 tests.

- [ ] **Step 5: Type check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/DeviceTemplatePicker.tsx src/components/modals/DeviceTemplatePicker.test.tsx
git commit -m "feat(modals): add DeviceTemplatePicker

Controlled dropdown over the 38 templates plus the state list with inline
rename, collision marking and all/none. All rules live in
utils/templateSelection; the component only renders and reports."
```

---

## Task 5: Wire the picker into NewDatapointModal

**Files:**
- Modify: `src/components/modals/NewDatapointModal.tsx`
- Create: `src/components/modals/NewDatapointModal.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/components/modals/NewDatapointModal.test.tsx`:

```tsx
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const createMutate = vi.hoisted(() => vi.fn());
const createManyAsync = vi.hoisted(() => vi.fn());
const showToast = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useStates', () => ({
  useCreateDatapoint: () => ({ mutate: createMutate, isPending: false }),
  useCreateObjectsMany: () => ({ mutateAsync: createManyAsync, isPending: false }),
  useAllRoles: () => ({ data: [] }),
  useAllUnits: () => ({ data: [] }),
}));

vi.mock('../../context/ToastContext', () => ({ useToast: () => showToast }));

import NewDatapointModal from './NewDatapointModal';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderModal(props: Partial<React.ComponentProps<typeof NewDatapointModal>> = {}) {
  const onClose = vi.fn();
  const result = render(
    <NewDatapointModal
      onClose={onClose}
      existingIds={new Set<string>()}
      language="en"
      {...props}
    />
  );
  return { ...result, onClose };
}

const templateLabel = /Use device type template/;

describe('NewDatapointModal template section', () => {
  it('is hidden for the default state object type', () => {
    renderModal();
    expect(screen.queryByLabelText(templateLabel)).toBeNull();
  });

  it('appears for device and for channel', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    expect(screen.getByLabelText(templateLabel)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Channel' }));
    expect(screen.getByLabelText(templateLabel)).toBeTruthy();
  });

  it('starts unticked and reveals the picker only when ticked', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    const box = screen.getByLabelText(templateLabel) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.queryByText(/of 9/)).toBeNull();

    fireEvent.click(box);
    expect(screen.getByText(/of \d+/)).toBeTruthy();
  });

  it('previews the ids that will be created', () => {
    renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    expect(screen.getByText(/alias\.0\.Lamp\.SET/)).toBeTruthy();
  });

  it('submits the parent plus the checked children through the batch mutation', async () => {
    createManyAsync.mockResolvedValue({ created: ['alias.0.Lamp', 'alias.0.Lamp.SET'], failed: [] });
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createManyAsync).toHaveBeenCalledTimes(1));
    const arg = createManyAsync.mock.calls[0][0];
    expect(arg.parent).toMatchObject({ id: 'alias.0.Lamp', objectType: 'device' });
    expect(arg.children.map((c: { id: string }) => c.id)).toEqual(['alias.0.Lamp.SET']);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('1'), 'success');
  });

  it('still uses the single-object mutation when the template is off', async () => {
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
    expect(createManyAsync).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled(); // the existing mutate callback closes it
  });

  it('keeps the dialog open and reports per id when a child fails', async () => {
    createManyAsync.mockResolvedValue({
      created: ['alias.0.Lamp'],
      failed: [{ id: 'alias.0.Lamp.SET', message: 'API error: 404 Not Found' }],
    });
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(screen.getByText(/404 Not Found/)).toBeTruthy());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('alias.0.Lamp.SET')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('retries only the failed ids', async () => {
    createManyAsync
      .mockResolvedValueOnce({ created: ['alias.0.Lamp'], failed: [{ id: 'alias.0.Lamp.SET', message: 'API error: 404 Not Found' }] })
      .mockResolvedValueOnce({ created: ['alias.0.Lamp.SET'], failed: [] });
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(createManyAsync).toHaveBeenCalledTimes(2));
    const second = createManyAsync.mock.calls[1][0];
    expect(second.parent.id).toBe('alias.0.Lamp.SET'); // the only remaining id leads
    expect(second.children).toEqual([]);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
```

Before implementing, check `NewDatapointModal.tsx`'s current Name field: if it has no `aria-label` or associated `<label>`, `screen.getByLabelText('Name')` will fail. Add `aria-label="Name"` to that input as part of this task rather than changing the test.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/NewDatapointModal.test.tsx`
Expected: FAIL — the template checkbox does not exist.

- [ ] **Step 3: Add the state and imports**

In `src/components/modals/NewDatapointModal.tsx`, add to the imports:

```ts
import DeviceTemplatePicker from './DeviceTemplatePicker';
import { DEVICE_TEMPLATES, DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import type { TemplateRow } from '../../utils/templateSelection';
import { initialSelection, revalidate, selectedCreateItems, hasBlockingError } from '../../utils/templateSelection';
import { useCreateObjectsMany } from '../../hooks/useStates';
import type { CreateManyItem } from '../../hooks/useObjectMutations';
import { useToast } from '../../context/ToastContext';
```

and beside the existing `useState` calls:

```ts
const [templateEnabled, setTemplateEnabled] = useState(false);
const [templateKey, setTemplateKey] = useState(DEVICE_TEMPLATES[0].key);
const [templateRows, setTemplateRows] = useState<TemplateRow[]>([]);
const [report, setReport] = useState<{ created: string[]; failed: { id: string; message: string }[] } | null>(null);
// Kept so a retry can reuse the original items — rebuilding them from the failed
// ids alone would lose each one's objectType and common.
const [lastBatch, setLastBatch] = useState<{ parent: CreateManyItem; children: CreateManyItem[] } | null>(null);

const createObjectsMany = useCreateObjectsMany();
const showToast = useToast();

const templateApplies = templateEnabled && (objectType === 'device' || objectType === 'channel');
```

- [ ] **Step 4: Keep the rows in sync with the template and the id**

Add below those declarations:

```ts
// Rebuild the rows when the template changes; revalidate them (collisions only)
// while the id is being typed. Two effects rather than one because a template
// switch deliberately discards inline renames and a keystroke must not.
useEffect(() => {
  if (!templateApplies) return;
  const template = DEVICE_TEMPLATES_BY_KEY.get(templateKey);
  if (!template) return;
  setTemplateRows(initialSelection(template, id.trim(), existingIds));
  // `id` is intentionally not a dependency — see the effect below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [templateApplies, templateKey, existingIds]);

useEffect(() => {
  if (!templateApplies) return;
  setTemplateRows((rows) => (rows.length ? revalidate(rows, id.trim(), existingIds) : rows));
}, [templateApplies, id, existingIds]);
```

If `npm run lint` rejects the inline `eslint-disable-next-line` (the rule may not be enabled in this repo), delete that comment line — it is only there to document intent.

- [ ] **Step 5: Render the checkbox and the picker**

Insert directly after the closing `</div>` of the Object type block (the one holding the four `OBJECT_TYPES` buttons) and before the ID block:

```tsx
{(objectType === 'device' || objectType === 'channel') && (
  <div className="flex flex-col gap-2 p-2 rounded border border-gray-200 dark:border-gray-700">
    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
      <input
        type="checkbox"
        checked={templateEnabled}
        onChange={(e) => setTemplateEnabled(e.target.checked)}
      />
      {isEn ? 'Use device type template' : 'Gerätetyp-Vorlage verwenden'}
    </label>
    {templateApplies && (
      <DeviceTemplatePicker
        templateKey={templateKey}
        rows={templateRows}
        parentId={id.trim()}
        existingIds={existingIds}
        language={language}
        onTemplateChange={setTemplateKey}
        onRowsChange={setTemplateRows}
      />
    )}
  </div>
)}
```

And directly below the ID input's wrapper, the preview:

```tsx
{templateApplies && id.trim() !== '' && selectedCreateItems(templateRows, id.trim()).length > 0 && (
  <p className="text-xs text-gray-500 dark:text-gray-400">
    {isEn ? 'Creates' : 'Legt an'}: {selectedCreateItems(templateRows, id.trim()).map((i) => i.id).join(', ')}
  </p>
)}
```

- [ ] **Step 6: Branch the submit**

In `handleSubmit`, after the existing `validate()` call and before the current `createDatapoint.mutate(...)`, add:

```ts
if (templateApplies) {
  if (hasBlockingError(templateRows)) {
    setError(isEn ? 'Fix the marked template states first.' : 'Markierte Vorlagen-States zuerst korrigieren.');
    return;
  }
  const children = selectedCreateItems(templateRows, id.trim());
  void runBatch(
    { id: id.trim(), objectType, common: { name: name.trim() } },
    children
  );
  return;
}
```

and add the runner beside `handleSubmit`:

```ts
async function runBatch(parent: CreateManyItem, children: CreateManyItem[]) {
  setLastBatch({ parent, children });
  const result = await createObjectsMany.mutateAsync({ parent, children });
  if (result.failed.length === 0) {
    showToast(
      isEn
        ? `Created ${parent.id} and ${children.length} state(s)`
        : `${parent.id} und ${children.length} State(s) angelegt`,
      'success'
    );
    onClose();
    return;
  }
  setReport(result);
}
```

- [ ] **Step 7: Render the report instead of the form**

Wrap the existing `<form>` so it only renders while `report === null`, and add the report branch:

```tsx
{report !== null ? (
  <div className="flex flex-col flex-1 min-h-0">
    <div className="px-5 py-4 flex-1 overflow-y-auto flex flex-col gap-2">
      <p className="text-xs text-amber-600 dark:text-amber-400">
        {isEn
          ? `${report.created.length} of ${report.created.length + report.failed.length} objects created`
          : `${report.created.length} von ${report.created.length + report.failed.length} Objekten angelegt`}
      </p>
      {report.created.map((cid) => (
        <div key={cid} className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
          <span className="text-green-600 dark:text-green-400">✓</span>
          <span className="truncate">{cid}</span>
        </div>
      ))}
      {report.failed.map((f) => (
        <div key={f.id} className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
          <span className="text-red-500">✗</span>
          <span className="truncate">{f.id}</span>
          <span className="ml-auto shrink-0 text-red-500">{f.message}</span>
        </div>
      ))}
    </div>
    <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-700 shrink-0 flex justify-end gap-2">
      <button
        type="button"
        onClick={() => {
          if (!lastBatch) { onClose(); return; }
          const failedIds = new Set(report.failed.map((f) => f.id));
          const [first, ...rest] = [lastBatch.parent, ...lastBatch.children].filter((i) => failedIds.has(i.id));
          if (!first) { onClose(); return; }
          setReport(null);
          void runBatch(first, rest);
        }}
        className="px-4 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
      >
        {isEn ? 'Retry' : 'Erneut versuchen'}
      </button>
      <button
        type="button"
        onClick={onClose}
        className="px-4 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
      >
        {isEn ? 'Close' : 'Schließen'}
      </button>
    </div>
  </div>
) : (
  /* the existing <form> … </form> */
)}
```

The retry reuses the batch mutation by promoting the first still-failed item to `parent` — taken from `lastBatch`, not rebuilt from the id, so its `objectType` and `common` survive. Retrying children whose parent already exists needs no parent step, and if the parent itself failed it is the first entry anyway, so the ordering holds either way.

`Partial<IoBrokerObjectCommon>` no longer appears in `runBatch`'s signature, so only add the `IoBrokerObjectCommon` type import if something else in the file needs it.

- [ ] **Step 8: Run the test to verify it passes**

Run: `npx vitest run src/components/modals/NewDatapointModal.test.tsx`
Expected: PASS, 8 tests.

- [ ] **Step 9: Run the whole suite**

Run: `npm test`
Expected: all green. If a pre-existing test broke, it is a real regression — fix it here, do not skip it.

- [ ] **Step 10: Type check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 11: Commit**

```bash
git add src/components/modals/NewDatapointModal.tsx src/components/modals/NewDatapointModal.test.tsx
git commit -m "feat(modals): apply a device type template when creating a device

Opt-in checkbox on device/channel reveals the picker; submitting runs the
batch mutation, reports per id on partial failure and can retry just the
failed ones. The single-object path is untouched when the box is off."
```

---

## Task 6: Documentation

**Files:**
- Modify: `docs/ideas.md`, `docs/features.md`, `docs/manuel-tests.md`, `CLAUDE.md`

- [ ] **Step 1: Add idea W**

`docs/ideas.md` uses HTML tables, one per themed section, because Markdown has no column widths. The new entry belongs in **`## 4 · Editing behaviour`** (line 83) — it changes what a write to ioBroker creates. Add this row to that section's `<tbody>`, after the existing `T` row:

```html
<tr><td><a href="#w--device-type-templates-when-creating-a-device">W</a></td><td>Device type templates when creating a device</td><td>Creating a <code>device</code> or <code>channel</code> can apply one of 38 ioBroker device types and create its states in one submit, instead of nine trips through the dialog</td><td><code>src/utils/deviceTemplates.ts</code> (generated from <code>iobroker.type-detector@3.0.5</code> by <code>scripts/gen-device-templates.mjs</code>), <code>src/utils/templateSelection.ts</code>, <code>src/components/modals/DeviceTemplatePicker.tsx</code>, <code>useCreateObjectsMany</code> in <code>src/hooks/useObjectMutations.ts</code></td><td>✅ 2026-09-20</td></tr>
```

Then add the matching entry to the `## Details` section (line 177), in the same prose style as the existing ones:

```markdown
### W — Device type templates when creating a device

ioBroker Admin offers a device type when creating a device and materialises the
matching states from it. This app created exactly one object per dialog, so a
dimmer meant nine trips through it with the roles remembered by hand.

- **Why the catalog is generated and committed, not a dependency.**
  `iobroker.type-detector` exports only `Types` and `ChannelDetector`; the
  `patterns` object holding the states is a `var` inside the `ChannelDetector()`
  function body and cannot be imported. `scripts/gen-device-templates.mjs`
  slices that source range out and evaluates it in a sandbox. A runtime
  dependency would buy nothing: the package is a *detector*, its `role` entries
  are RegExps, and only the fields upstream marks "for detection irrelevant …
  used by iobroker.devices" (`defaultRole`, `defaultUnit`, `defaultStates`,
  `defaultType`) are usable for creating objects at all.
- **Why 38 and not 39.** States without a `defaultRole` are dropped — upstream:
  "only states WITH defaultRole will show up in UI". That empties the `chart`
  pattern entirely.
- **`image` has no required state**, because its required `URL` state carries no
  `defaultRole`. Rather than dropping the template, `initialSelection()` falls
  back to every non-indicator state when a template has no required one.
- **Left out of scope:** applying a template to an *existing* device. It needs a
  merge rule for states that already exist (skip, overwrite, or offer per state)
  and a second entry point; neither question was answered here.

Planned in: [superpowers/plans/2026-09-20-device-type-templates.md](superpowers/plans/2026-09-20-device-type-templates.md) — design: [superpowers/specs/2026-09-20-device-type-templates-design.md](superpowers/specs/2026-09-20-device-type-templates-design.md)
```

Check the anchor: the `<a href="#w--…">` in the row must match the heading GitHub generates from `### W — Device type templates when creating a device`. Follow how the existing rows spell theirs (em dash dropped, spaces to hyphens).

- [ ] **Step 2: Add the feature line**

In `docs/features.md`, in `## Creating & Managing Datapoints` (line 107), directly after the "New datapoint" bullet:

```markdown
- Device type template (optional, when creating a `device` or `channel`): pick one of 38 ioBroker device types (derived from `iobroker.type-detector`) and create its states in one submit — per-state checkboxes with the required ones pre-checked, inline-editable ID segments, ids that already exist marked and skipped, and a per-id result report with retry when part of the batch fails
```

- [ ] **Step 3: Add the manual browser tests**

`docs/manuel-tests.md` is written in German — follow the file, not the project's English rule, which covers code and commits. Append a new section in the existing format:

```markdown
## F · Gerätetyp-Vorlagen

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">2026-09-20</th></tr></thead>
<tbody>
<tr><td>F1</td><td>Lange Liste scrollt im Dialog</td><td>Neuer Datenpunkt → Gerät → Vorlage an → <code>Media player</code> (24 States). Fenster 900 px hoch. Erwartung: die State-Liste scrollt in ihrem eigenen Kasten, der Dialog bleibt bei <code>min(760px, 92vh)</code> und die Fußzeile mit „Anlegen" bleibt sichtbar</td><td>⬜</td></tr>
<tr><td>F2</td><td>Dropdown am unteren Rand</td><td>Dialog so öffnen, dass er am unteren Bildschirmrand endet, dann das Gerätetyp-Dropdown aufklappen. Erwartung: die Liste bleibt im Bild, das Filter-Feld hat direkt den Fokus, Tippen filtert</td><td>⬜</td></tr>
<tr><td>F3</td><td>Fokus nach dem Fehlerbericht</td><td>Eine Vorlage gegen einen Namespace anlegen, in dem ein Ziel-State schon existiert und nicht überschrieben werden kann (Teilfehler erzwingen). Erwartung: Bericht bleibt stehen, „Erneut versuchen" und „Schließen" sind per Tab erreichbar, Escape schließt den Dialog</td><td>⬜</td></tr>
</tbody>
</table>
```

Check the last existing section letter before using `F` — if the file already has an `F`, use the next free one and keep the `F1`/`F2`/`F3` numbering in step with it.

- [ ] **Step 4: Add the CLAUDE.md line**

In `CLAUDE.md`, under **Datapoint ops** in the "Key Components" list, extend the `NewDatapointModal` mention:

```markdown
- **Datapoint ops** — `modals/NewDatapointModal` (with an optional device type template for `device`/`channel`: `src/utils/deviceTemplates.ts` is a generated catalog of 38 types derived from `iobroker.type-detector@3.0.5` — regenerate with `scripts/gen-device-templates.mjs`, the package is deliberately not a dependency; the selection rules are pure in `src/utils/templateSelection.ts`, the UI in `modals/DeviceTemplatePicker`, and the batch write in `useCreateObjectsMany`, which never rejects and patches the object cache once), `CopyDatapointModal`, …
```

Keep the rest of that line as it stands — only the `NewDatapointModal` entry gains the parenthetical.

- [ ] **Step 5: Commit**

```bash
git add docs/ideas.md docs/features.md docs/manuel-tests.md CLAUDE.md
git commit -m "docs: record device type templates as idea W"
```

---

## Task 7: Final verification

**Files:** none

- [ ] **Step 1: Full suite**

Run: `npm test`
Expected: all tests pass. Record the count.

- [ ] **Step 2: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 5: Manual check in the browser**

Run `npm run dev`, open the app, then:

1. Toolbar → New datapoint. Confirm nothing changed for the default `state` type.
2. Switch to `Device`. Tick "Use device type template", pick `Dimmer`, enter an id under a namespace you can write to. Confirm the preview lists `<id>.SET`.
3. Check `ACTUAL` as well, rename `SET` to `Level`, create. Confirm both objects appear in the table with the roles `level.dimmer` and `value.dimmer`, and that the success toast names the count.
4. Repeat with the same id — every row must show "exists" and be unchecked.
5. Work through the three rows added to `docs/manuel-tests.md` and set their status.

Report any deviation rather than fixing it silently — steps 1–4 are the acceptance criteria for this plan.

- [ ] **Step 6: Push**

```bash
git push -u origin feat/device-type-templates
```

Then use the superpowers:finishing-a-development-branch skill to decide between merge and PR.
