import { describe, expect, it } from 'vitest';
import { isUuid, token, uuid } from './index';

describe('platform/ids', () => {
  it('makes distinct lower-case UUIDv4 keys', () => {
    const keys = new Set(Array.from({ length: 1000 }, () => uuid()));
    expect(keys.size).toBe(1000);
    for (const k of keys) expect(isUuid(k)).toBe(true);
  });

  it('accepts only UUIDv4', () => {
    expect(isUuid('3f9a8c2e-1b4d-4e6f-9a0b-1c2d3e4f5a6b')).toBe(true);
    expect(isUuid('3F9A8C2E-1B4D-4E6F-9A0B-1C2D3E4F5A6B')).toBe(false); // upper case
    expect(isUuid('3f9a8c2e-1b4d-1e6f-9a0b-1c2d3e4f5a6b')).toBe(false); // version 1
    expect(isUuid('3f9a8c2e-1b4d-4e6f-ca0b-1c2d3e4f5a6b')).toBe(false); // wrong variant
    expect(isUuid('3f9a8c2e1b4d4e6f9a0b1c2d3e4f5a6b')).toBe(false);
    expect(isUuid(42)).toBe(false);
  });

  it('makes unpadded base64url tokens of the requested size', () => {
    const t = token();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes
    expect(token(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(new Set(Array.from({ length: 200 }, () => token())).size).toBe(200);
    expect(() => token(8)).toThrow(RangeError);
    expect(() => token(32.5)).toThrow(RangeError);
  });
});
