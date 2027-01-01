import { describe, expect, it } from 'vitest';
import { compareSemver, isNewerVersion } from './appUpdate';

describe('appUpdate version checks', () => {
  it('compares semantic versions accurately including v-prefixes and prereleases', () => {
    expect(compareSemver('1.2.1', '1.2.0')).toBe(1);
    expect(compareSemver('1.3.0', '1.2.9')).toBe(1);
    expect(compareSemver('v2.0.0', '1.2.0')).toBe(1);
    expect(compareSemver('1.2.0-beta.1', '1.2.0')).toBe(-1);
    expect(compareSemver('1.2.0-beta.2', '1.2.0-beta.1')).toBe(1);
    expect(compareSemver('1.2.0-beta-2', '1.2.0-beta-1')).toBe(1);
    expect(compareSemver('1.2.0-rc.1+build.2', '1.2.0-rc.1+build.9')).toBe(0);
    expect(compareSemver('1.2.0', '1.2.0')).toBe(0);
    expect(compareSemver('1.1.9', '1.2.0')).toBe(-1);
  });

  it('detects updates via higher semver OR higher CI build number', () => {
    expect(isNewerVersion(1, 1, '1.2.0', '1.2.1')).toBe(true);
    expect(isNewerVersion(5, 6, '1.2.0', '1.2.0')).toBe(true);
    expect(isNewerVersion(6, 6, '1.2.0', '1.2.0')).toBe(false);
    expect(isNewerVersion(7, 6, '1.2.0', '1.2.0')).toBe(false);
    expect(isNewerVersion(10, 1, '1.2.0', '1.1.0')).toBe(false);
  });
});
