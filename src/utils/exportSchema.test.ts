import { describe, it, expect } from 'vitest';
import type { IoBrokerObject } from '../types/iobroker';
import { applyExportSchema, buildExportPayload, stripNulls, COMMON_SCHEMA_KEYS, OBJECT_SCHEMA_KEYS } from './exportSchema';

const full = {
  _id: 'hm-rpc.0.ABC.1.STATE',
  type: 'state',
  common: {
    name: 'Licht', type: 'boolean', role: 'switch', unit: '%',
    read: true, write: true, min: 0, max: 100, step: 1,
    states: { 0: 'off', 1: 'on' },
    custom: { 'sql.0': { enabled: true } },
    desc: 'desc', members: ['a'], smartName: 'Licht',
    alias: { id: 'x' }, enabled: true, supportCustoms: true,
    source: 'src', engineType: 'Javascript/js', icon: 'i.png',
  },
  native: { RAW: 1 },
  from: 'system.adapter.hm-rpc.0',
  user: 'system.user.admin',
  ts: 1700000000000,
} as unknown as IoBrokerObject;

const minimal = {
  _id: '0_userdata.0.dp',
  type: 'state',
  common: { name: 'DP' },
  native: {},
} as unknown as IoBrokerObject;

describe('applyExportSchema', () => {
  it('emits every schema key of a complete object, in schema order', () => {
    const out = applyExportSchema(full, full._id);
    expect(Object.keys(out)).toEqual([...OBJECT_SCHEMA_KEYS]);
    expect(Object.keys(out.common as object)).toEqual([...COMMON_SCHEMA_KEYS]);
  });

  it('keeps every real value of a complete object', () => {
    const out = applyExportSchema(full, full._id);
    expect(out).toEqual({ ...full });
  });

  it('fills missing fields with null', () => {
    const out = applyExportSchema(minimal, minimal._id);
    const common = out.common as Record<string, unknown>;
    expect(common.name).toBe('DP');
    expect(common.unit).toBeNull();
    expect(common.min).toBeNull();
    expect(common.states).toBeNull();
    expect(common.custom).toBeNull();
    expect(common.alias).toBeNull();
    expect(out.native).toEqual({});
    expect(out.from).toBeNull();
    expect(out.user).toBeNull();
    expect(out.ts).toBeNull();
  });

  it('keeps falsy values instead of turning them into null', () => {
    const obj = {
      _id: 'a.0.b', type: 'state',
      common: { name: '', unit: '', read: false, write: false, min: 0, states: {} },
      native: {},
    } as unknown as IoBrokerObject;
    const common = applyExportSchema(obj, 'a.0.b').common as Record<string, unknown>;
    expect(common.name).toBe('');
    expect(common.unit).toBe('');
    expect(common.read).toBe(false);
    expect(common.write).toBe(false);
    expect(common.min).toBe(0);
    expect(common.states).toEqual({});
  });

  it('keeps unknown fields and puts them behind the schema keys', () => {
    const obj = {
      _id: 'a.0.b', type: 'state',
      common: { name: 'X', def: 5, color: '#fff' },
      native: {},
      acl: { object: 1636 },
    } as unknown as IoBrokerObject;
    const out = applyExportSchema(obj, 'a.0.b');
    expect(out.acl).toEqual({ object: 1636 });
    expect(Object.keys(out)).toEqual([...OBJECT_SCHEMA_KEYS, 'acl']);
    const common = out.common as Record<string, unknown>;
    expect(common.def).toBe(5);
    expect(common.color).toBe('#fff');
    expect(Object.keys(common)).toEqual([...COMMON_SCHEMA_KEYS, 'def', 'color']);
  });

  it('drops the derived enums field', () => {
    const obj = { ...minimal, enums: { 'enum.rooms.living': 'Living' } } as unknown as IoBrokerObject;
    expect(applyExportSchema(obj, minimal._id)).not.toHaveProperty('enums');
  });

  it('returns an all-null schema when the object is missing', () => {
    const out = applyExportSchema(undefined, 'ghost.0.dp');
    expect(out._id).toBe('ghost.0.dp');
    expect(out.type).toBeNull();
    expect(out.native).toBeNull();
    const common = out.common as Record<string, unknown>;
    expect(Object.keys(common)).toEqual([...COMMON_SCHEMA_KEYS]);
    expect(Object.values(common).every((v) => v === null)).toBe(true);
  });

  it('lets the map key win over a mismatching obj._id', () => {
    const out = applyExportSchema(full, 'other.0.id');
    expect(out._id).toBe('other.0.id');
  });

  it('keeps unknown fields whose names collide with Object.prototype members', () => {
    const obj = {
      _id: 'a.0.b', type: 'state',
      common: { name: 'X', toString: 'v1', constructor: 'v2' },
      native: {},
      valueOf: 'v3',
    } as unknown as IoBrokerObject;
    const out = applyExportSchema(obj, 'a.0.b');
    const common = out.common as Record<string, unknown>;
    expect(common.toString).toBe('v1');
    expect(common.constructor).toBe('v2');
    expect(out.valueOf).toBe('v3');
  });

  it('normalizes explicitly undefined fields to null', () => {
    const obj = {
      _id: 'a.0.b', type: 'state',
      common: { name: 'X', min: undefined },
      native: {},
      from: undefined,
    } as unknown as IoBrokerObject;
    const out = applyExportSchema(obj, 'a.0.b');
    expect((out.common as Record<string, unknown>).min).toBeNull();
    expect(out.from).toBeNull();
    expect(JSON.parse(JSON.stringify(out)).common).toHaveProperty('min', null);
  });

  it('keeps a __proto__ field as an own property instead of setting the prototype', () => {
    const obj = JSON.parse('{"_id":"a.0.b","type":"state","common":{"name":"X","__proto__":{"polluted":"yes"}},"native":{}}');
    const out = applyExportSchema(obj, 'a.0.b');
    const common = out.common as Record<string, unknown>;
    expect(Object.keys(common)).toContain('__proto__');
    expect(Object.getPrototypeOf(common)).toBe(Object.prototype);
    expect((common as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('stripNulls', () => {
  it('removes null keys recursively', () => {
    expect(stripNulls({ a: 1, b: null, c: { d: null, e: 2, f: { g: null } } }))
      .toEqual({ a: 1, c: { e: 2, f: {} } });
  });

  it('keeps falsy non-null values', () => {
    expect(stripNulls({ a: false, b: 0, c: '', d: [], e: {} }))
      .toEqual({ a: false, b: 0, c: '', d: [], e: {} });
  });

  it('leaves null array elements in place so indexes do not shift', () => {
    expect(stripNulls({ a: [1, null, 2] })).toEqual({ a: [1, null, 2] });
  });

  it('strips nulls inside objects nested in arrays', () => {
    expect(stripNulls({ a: [{ b: null, c: 3 }] })).toEqual({ a: [{ c: 3 }] });
  });

  it('passes primitives through unchanged', () => {
    expect(stripNulls(5)).toBe(5);
    expect(stripNulls('x')).toBe('x');
    expect(stripNulls(null)).toBeNull();
  });

  it('round-trips an object through applyExportSchema without loss', () => {
    const obj = {
      _id: '0_userdata.0.dp', type: 'state',
      common: { name: 'DP', type: 'number', role: 'value', read: true, write: false, unit: '' },
      native: {},
    } as unknown as IoBrokerObject;
    expect(stripNulls(applyExportSchema(obj, obj._id))).toEqual({ ...obj });
  });

  it('drops enums on the round-trip', () => {
    const obj = {
      _id: '0_userdata.0.dp', type: 'state',
      common: { name: 'DP' }, native: {},
      enums: { 'enum.rooms.living': 'Living' },
    } as unknown as IoBrokerObject;
    expect(stripNulls(applyExportSchema(obj, obj._id)))
      .toEqual({ _id: '0_userdata.0.dp', type: 'state', common: { name: 'DP' }, native: {} });
  });

  it('keeps a __proto__ key as an own property instead of setting the prototype', () => {
    const parsed = JSON.parse('{"common":{"__proto__":{"polluted":"yes"},"name":"x","gone":null}}');
    const out = stripNulls(parsed) as Record<string, Record<string, unknown>>;
    expect(Object.keys(out.common)).toEqual(['__proto__', 'name']);
    expect(Object.getPrototypeOf(out.common)).toBe(Object.prototype);
    expect(out.common.polluted).toBeUndefined();
  });
});

describe('buildExportPayload', () => {
  const objects = {
    'b.0.two': { _id: 'b.0.two', type: 'state', common: { name: 'Two' }, native: {} },
    'a.0.one': { _id: 'a.0.one', type: 'state', common: { name: 'One' }, native: {} },
  } as unknown as Record<string, IoBrokerObject>;

  it('returns an empty object for an empty id list', () => {
    expect(buildExportPayload([], objects)).toEqual({});
  });

  it('keeps the order of the given ids', () => {
    expect(Object.keys(buildExportPayload(['b.0.two', 'a.0.one'], objects)))
      .toEqual(['b.0.two', 'a.0.one']);
  });

  it('emits a full schema entry per id', () => {
    const out = buildExportPayload(['a.0.one'], objects);
    expect(Object.keys(out['a.0.one'] as object)).toEqual([...OBJECT_SCHEMA_KEYS]);
  });

  it('emits an all-null entry for an id with no object', () => {
    const out = buildExportPayload(['ghost.0.dp'], objects);
    expect((out['ghost.0.dp'] as Record<string, unknown>)._id).toBe('ghost.0.dp');
    expect((out['ghost.0.dp'] as Record<string, unknown>).type).toBeNull();
  });

  it('handles ids that collide with Object.prototype members', () => {
    const out = buildExportPayload(['__proto__', 'toString'], objects);
    expect(Object.keys(out)).toEqual(['__proto__', 'toString']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect((out['toString'] as Record<string, unknown>).type).toBeNull();
    expect((out['__proto__'] as Record<string, unknown>)._id).toBe('__proto__');
  });
});
