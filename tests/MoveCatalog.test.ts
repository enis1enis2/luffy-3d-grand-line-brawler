import { describe, it, expect } from 'vitest';
import { MOVE_CATALOG, movesForGroup } from '../src/systems/MoveCatalog';

describe('MoveCatalog', () => {
  it('every move has a name, input, and group', () => {
    for (const m of MOVE_CATALOG) {
      expect(m.name).toBeTruthy();
      expect(m.input).toBeTruthy();
      expect(['basic', 'gear2', 'gear3', 'gear4', 'gear5', 'haki']).toContain(m.group);
    }
  });

  it('movesForGroup filters correctly', () => {
    expect(movesForGroup('gear5').every((m) => m.group === 'gear5')).toBe(true);
    expect(movesForGroup('haki').length).toBeGreaterThan(0);
    expect(movesForGroup('basic').length).toBeGreaterThan(0);
  });

  it('gear-tagged moves only appear in matching gear groups', () => {
    for (const m of MOVE_CATALOG) {
      if (m.gear === 5) expect(m.group).toBe('gear5');
      if (m.gear === 4) expect(m.group).toBe('gear4');
    }
  });
});
