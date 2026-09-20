import { describe, it, expect } from 'vitest';
import { DEVICE_TEMPLATES, DEVICE_TEMPLATES_BY_KEY, templateStateId, templateCommon } from './deviceTemplates';
import { isValidIoBrokerId } from './validation';

describe('DEVICE_TEMPLATES catalog', () => {
  it('holds the 37 templates that survive the defaultRole and indicator-only filters', () => {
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

  it('is sorted by label.en, ascending', () => {
    const labels = DEVICE_TEMPLATES.map((t) => t.label.en);
    const sorted = [...labels].sort((a, b) => a.localeCompare(b));
    expect(labels).toEqual(sorted);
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
