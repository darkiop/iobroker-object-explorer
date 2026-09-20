// One-off generator for src/utils/deviceTemplatesData.ts. Not part of any build.
//
// iobroker.type-detector exports only `Types` and `ChannelDetector`; the
// `patterns` object we need is a `var` inside the ChannelDetector function
// body. So we slice the three relevant source regions out of its index.js and
// evaluate them in a sandbox whose global answers `undefined` for every unknown
// identifier — the patterns reference enum-detection helpers we do not need.
//
// This generator only emits the data half of the catalog (DEVICE_TEMPLATES and
// its supporting types). The hand-written helpers (DEVICE_TEMPLATES_BY_KEY,
// templateStateId, templateCommon) live in src/utils/deviceTemplates.ts and are
// not touched by regeneration.
//
// Usage (the package is deliberately NOT a dependency of this repo):
//   cd "$(mktemp -d)" && npm pack iobroker.type-detector@3.0.5 && tar xzf *.tgz
//   node <repo>/scripts/gen-device-templates.mjs ./package/index.js <repo>/src/utils/deviceTemplatesData.ts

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

// Mirrored in the generated `TemplateState['type']` union (src/utils/deviceTemplatesData.ts)
// and in the pre-existing STATE_TYPES in src/components/modals/NewDatapointModal.tsx:8.
// All three must change together.
const STATE_TYPES = ['array', 'boolean', 'file', 'json', 'mixed', 'number', 'object', 'string'];

/**
 * Upstream `type` may be an array ('boolean,number'); take the first one.
 * No type at all is legitimate (several upstream states carry none) and stays
 * silent. A type that IS given but not one we recognise is upstream contract
 * drift — warn loudly rather than swallowing it, since 'mixed' would hide it.
 */
function pickType(s, key) {
  const raw = s.defaultType ?? s.type;
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first) return 'mixed';
  if (STATE_TYPES.includes(first)) return first;
  console.warn(`Unrecognised type "${first}" for pattern "${key}" state "${s.name}" — falling back to 'mixed'`);
  return 'mixed';
}

// Curated exception, found via the throw below: type-detector's `airCondition`
// pattern offers two mutually exclusive SWING mappings — a numeric
// multi-position swing and a boolean on/off toggle — for hardware that reports
// swing position differently. Both carry a defaultRole, so both survive the
// filter above and collide under the same state name; this is a genuine
// upstream alternative, not an accidental repeat. We keep the richer numeric
// variant (already what shipped, since it comes first in the source array)
// and drop the boolean one here instead of letting the loud check below reject
// the whole regeneration for a case we've already looked at and decided on.
const DROP_STATES = new Set(['airCondition SWING switch.mode.swing']);
const usedDropStates = new Set();

const entries = [];
for (const [key, pat] of Object.entries(patterns)) {
  const states = (pat.states || [])
    .filter((s) => s.defaultRole)
    .filter((s) => {
      const dropKey = `${key} ${s.name} ${s.defaultRole}`;
      if (!DROP_STATES.has(dropKey)) return true;
      usedDropStates.add(dropKey);
      return false;
    });
  if (!states.length) continue; // drops `chart`
  // A pattern whose surviving states are all indicators can only create
  // maintenance flags — no device, no value, nothing worth offering. Drops
  // `image`, whose URL state is the substance and carries no defaultRole.
  // LABELS keeps its `image` entry regardless: it costs nothing, and a future
  // upstream release that gives URL a defaultRole brings the template back
  // automatically instead of throwing on a missing label.
  if (!states.some((s) => !s.indicator)) continue;
  const label = LABELS[key];
  if (!label) throw new Error(`No label curated for pattern key "${key}"`);
  const seen = new Map();
  const mapped = [];
  for (const s of states) {
    const mappedState = {
      name: s.name,
      role: s.defaultRole,
      type: pickType(s, key),
      write: s.write === true,
      read: s.read !== false,
      required: !!s.required,
      indicator: !!s.indicator,
      ...(s.defaultUnit ? { unit: s.defaultUnit } : {}),
      ...(s.defaultStates ? { states: s.defaultStates } : {}),
    };
    const existing = seen.get(s.name);
    if (existing) {
      // upstream `multiple` patterns repeat a name — verify it is actually a
      // harmless repeat rather than trusting that assumption blindly.
      const fields = ['role', 'type', 'write', 'read', 'required', 'indicator', 'unit', 'states'];
      const differs = fields.some((f) => JSON.stringify(existing[f]) !== JSON.stringify(mappedState[f]));
      if (differs) {
        throw new Error(
          `Pattern "${key}" repeats state name "${s.name}" with conflicting mappings:\n` +
          `  first:  ${JSON.stringify(existing)}\n` +
          `  second: ${JSON.stringify(mappedState)}`,
        );
      }
      continue; // identical repeat, harmless skip
    }
    seen.set(s.name, mappedState);
    mapped.push(mappedState);
  }
  entries.push({ key, detectorType: pat.type, label, states: mapped });
}
entries.sort((a, b) => a.label.en.localeCompare(b.label.en));

for (const dropKey of DROP_STATES) {
  if (!usedDropStates.has(dropKey)) {
    console.warn(`DROP_STATES entry "${dropKey}" matched nothing this run — upstream may have changed, re-evaluate it`);
  }
}

/** One state per line — a 2-space-indented JSON dump of this table is 3800 lines. */
function serializeTemplate(t) {
  const states = t.states.map((s) => `      ${JSON.stringify(s)},`).join('\n');
  return `  {\n    key: ${JSON.stringify(t.key)},\n    detectorType: ${JSON.stringify(t.detectorType)},\n    label: ${JSON.stringify(t.label)},\n    states: [\n${states}\n    ],\n  },`;
}

const out = `// GENERATED FILE — regenerate with scripts/gen-device-templates.mjs.
// Curated labels live in that script. This file holds only DEVICE_TEMPLATES and
// its supporting types; the hand-written helpers built on top of it
// (DEVICE_TEMPLATES_BY_KEY, templateStateId, templateCommon) live in
// src/utils/deviceTemplates.ts and are not regenerated.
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
  detectorType: string;
  label: { en: string; de: string };
  states: TemplateState[];
}

export const DEVICE_TEMPLATES: DeviceTemplate[] = [
${entries.map(serializeTemplate).join('\n')}
];
`;

fs.writeFileSync(OUT, out);
console.log(`${entries.length} templates, ${entries.reduce((n, e) => n + e.states.length, 0)} states -> ${OUT}`);
