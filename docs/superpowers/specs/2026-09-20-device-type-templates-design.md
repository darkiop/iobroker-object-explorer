# Device type templates when creating a datapoint — design

**Idea:** [W](../../ideas.md) · **Status:** approved, not implemented

## Problem

ioBroker Admin offers a device type when creating a device, and materialises the
matching states from it. This app's `NewDatapointModal` creates exactly one
object. Creating a dimmer by hand means nine separate dialogs, and the roles have
to be remembered correctly each time.

## Goal

Creating a `device` or `channel` optionally applies a device type template, which
creates the matching child states in one submit. Opt-in; the dialog is unchanged
for anyone who does not tick the box.

## Catalog

`src/utils/deviceTemplates.ts` — generated data plus pure helpers, no IO, no React.

Source is `iobroker.type-detector@3.0.5`. Its `patterns` object is **not
exported** (the package exports only `Types` and `ChannelDetector`), so the table
is produced by evaluating that source range in a sandbox and committed as data.
The generator is committed too, as `scripts/gen-device-templates.mjs` — a one-off
tool run by hand (like `scripts/freeze-probe.js`), **not** a build step and not a
runtime dependency. type-detector is never added to `package.json`; the script is
pointed at a tarball unpacked outside the repo. Rationale: the 38 entries change
rarely, and the curated labels would be overwritten by an automatic regeneration.

Which upstream fields carry over and why: type-detector is a *detector*, so its
`role` entries are RegExps and useless for creating objects. The fields upstream
marks "for detection irrelevant, but will be used by iobroker.devices"
(`defaultRole`, `defaultUnit`, `defaultStates`, `defaultType`) exist for exactly
this purpose — iobroker.devices is what Admin's device dialog uses.

```ts
export interface TemplateState {
  name: string;      // last ID segment, from `name` (SET, ACTUAL, ON_SET, …)
  role: string;      // defaultRole
  type: 'array' | 'boolean' | 'file' | 'json' | 'mixed' | 'number' | 'object' | 'string';
  write: boolean;    // upstream `write`; undefined → false
  read: boolean;     // upstream `read`; undefined → true
  required: boolean;
  indicator: boolean;
  unit?: string;     // defaultUnit
  states?: Record<string, string>; // defaultStates
}

export interface DeviceTemplate {
  key: string;   // type-detector pattern key, stable id, never shown
  type: string;  // type-detector Types value
  label: { en: string; de: string };
  states: TemplateState[];
}
```

Generation rules:

- States without `defaultRole` are dropped — upstream: *"only states WITH
  defaultRole will show up in UI"*. This removes the `chart` pattern entirely.
- A pattern whose surviving states are **all indicators** is dropped too: it
  could only create maintenance flags (WORKING / UNREACH / LOWBAT / MAINTAIN /
  ERROR), never a value. This removes `image`, whose substance is a `URL` state
  that carries no `defaultRole`.
- What is left: **37 templates with 363 states**.
- Upstream `type` may list several (`'boolean,number'` on thermostat
  BOOST/POWER/PARTY) → first entry. Where upstream has neither `type` nor
  `defaultType`, the type is `'mixed'` (7 states: blinds/blindButtons/gate/lock
  `DIRECTION`, `info.ACTUAL`, `warning.LEVEL`, `weatherCurrent.ICON`).
- `label` has no upstream equivalent and is curated EN/DE.
- Duplicate `name` within a template (upstream `multiple` patterns) keeps the
  first.

Helpers: `templateStateId(parentId, name)`, `templateCommon(state, name)`,
`DEVICE_TEMPLATES_BY_KEY`.

### Catalog invariants

Verified against the generated table; the tests assert them:

- 37 templates, no duplicate `key`, no duplicate `name` within a template.
- Every `role` non-empty, every generated id valid per `isValidIoBrokerId`.
- Every template has at least one `required` state and at least one
  non-indicator state. Both hold by construction — the generator drops any
  pattern that would violate the second, and no surviving pattern violates the
  first. The picker relies on this: it has no empty-selection case.

## UI

In `NewDatapointModal`, only while `objectType === 'device' || 'channel'`,
directly below the object-type grid and above the ID field:

- Checkbox "Use device type template" / "Gerätetyp-Vorlage verwenden", **default
  off**.
- Ticked → device-type dropdown (38 entries, filter input) and the state picker.
- Picker lists every template state: checkbox, inline-editable name, role, type,
  unit, write marker. Indicator states are grouped under a separator.
- Preselect: all `required` states. Every template has at least one, enforced by
  the generator, so the preselection is never empty.
- "All" / "None" buttons; header counts "4 of 9".
- A row whose target id already exists in `existingIds` is marked and unchecked
  automatically, with a hint — not left to fail at submit.
- Inline rename validates against `isValidIoBrokerId` and against duplicates
  within the selection.
- Live preview under the ID field naming the ids that will be created.
- Switching template resets the selection to the preselect rule; inline renames
  are lost with it.

New component `src/components/modals/DeviceTemplatePicker.tsx` (dropdown, list,
selection state). `NewDatapointModal` holds `templateEnabled`, `templateKey` and
the resulting selection. Reason for the split: the modal is already ~460 lines,
and the picker has no dependency on the rest of the form.

The state-only fields (state type, role, unit, initial value, min/max) stay
hidden — they apply to `objectType === 'state'`, and template states take their
values from the template.

Room/function enum assignment applies to the device/channel only, not to each
child state. That is the ioBroker convention; membership is inherited through the
hierarchy.

i18n is inline `isEn ? … : …`, matching the rest of the file. `utils/i18n.ts` is
the localized-name helper, not a UI string catalog.

Under `alias.0.*` nothing special happens: plain states are created, without
`common.alias.id`. Mapping targets is the user's next step in the editor.

## Creating

New mutation `useCreateObjectsMany` in `src/hooks/useObjectMutations.ts`, beside
the existing single-object `useCreateDatapoint`:

```ts
interface CreateManyItem {
  id: string;
  objectType: 'state' | 'folder' | 'device' | 'channel';
  common: Partial<IoBrokerObjectCommon>;
}
interface CreateManyResult {
  created: string[];
  failed: { id: string; message: string }[];
}
```

1. Parent first. If it fails, no child is attempted; all children are reported as
   failed with a "parent failed" message.
2. Children **sequentially**, not in parallel. Each `createObject` is its own REST
   request; 24 parallel PUTs are needless pressure on one instance, and a partial
   failure would no longer be readable in order.
3. Every error is caught and collected, never thrown — the mutation always
   resolves with `CreateManyResult`.
4. **One** `setQueriesData` patch at the end for all created objects.
   `useCreateDatapoint` patches per call; N calls would be N cache writes and N
   renders across the whole table — the pattern `realtimePatch.ts` warns about.
5. No `setState`: template states get no initial value. A state without a value
   is valid in ioBroker; an invented default would be a claim about the device.

Trash is unaffected (delete path only).

### Report

`failed.length === 0` → dialog closes as today, success toast via `ToastContext`
("Device + 4 states created"). Otherwise the dialog stays open and the form is
replaced by a result list, one row per id with ok/failed and the reason, plus
"Retry" (failed entries only, never touching what exists) and "Close".

## Tests

- `src/utils/deviceTemplates.test.ts` — the catalog invariants above;
  `templateStateId` / `templateCommon` against `dimmer` (unit + write) and
  `thermostat` MODE (`states` map).
- `src/components/modals/DeviceTemplatePicker.test.tsx` — checkbox reveals the
  dropdown; template switch resets the selection; all/none; collision unchecks
  and marks; invalid inline rename shows an error.
- `src/components/modals/NewDatapointModal.test.tsx` — new file: template UI only
  for device/channel; submit passes parent + selected children; a partial failure
  renders the result list instead of closing.
- `useCreateObjectsMany` against a mocked `createObject`: parent failure skips
  children, a child failure does not abort, cache patched once.

## Docs

`docs/ideas.md` (new entry W), `docs/features.md`, `docs/manuel-tests.md`
(list scrolling inside the 760px dialog, dropdown placement with 38 entries near
the viewport edge, focus after the result list), `CLAUDE.md` one line under
"Datapoint ops". Not the README.

## Out of scope

- Per-state alias target mapping.
- User-defined or editable templates.
- A regeneration script as a build step.
- Applying a template to an existing device — separate entry point with its own
  question (how to merge with existing states). Noted as a follow-up under W.
