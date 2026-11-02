import { describe, expect, it } from 'vitest';
import { resolveDirectHit } from '../src/systems/damage';

const INVULN = 0.7;

describe('direct damage gate', () => {
  it('ignores every later hit while the player is invulnerable', () => {
    const first = resolveDirectHit(10, { invulnUntil: 0, shield: false }, INVULN);
    expect(first.applies).toBe(true);
    expect(first.invulnUntil).toBeCloseTo(10.7, 6);

    const second = resolveDirectHit(
      10,
      { invulnUntil: first.invulnUntil, shield: false },
      INVULN,
    );
    expect(second.applies).toBe(false);
    expect(second.invulnUntil).toBe(first.invulnUntil);

    const later = resolveDirectHit(
      10.8,
      { invulnUntil: second.invulnUntil, shield: false },
      INVULN,
    );
    expect(later.applies).toBe(true);
  });

  it('keeps the invulnerability window after the shield breaks', () => {
    const blocked = resolveDirectHit(20, { invulnUntil: 0, shield: true }, INVULN);
    expect(blocked.applies).toBe(false);
    expect(blocked.shieldBroke).toBe(true);
    expect(blocked.invulnUntil).toBeCloseTo(20.7, 6);

    const sameFrame = resolveDirectHit(
      20,
      { invulnUntil: blocked.invulnUntil, shield: false },
      INVULN,
    );
    expect(sameFrame.applies).toBe(false);
    expect(sameFrame.shieldBroke).toBe(false);
  });

  it('folds links, barrages and blasts into a single protection window', () => {
    let state = { invulnUntil: 0, shield: false };
    let hits = 0;
    const blast = resolveDirectHit(40, state, INVULN);
    state = { invulnUntil: blast.invulnUntil, shield: false };
    if (blast.applies) hits += 1;
    for (const at of [40, 40.1, 40.59]) {
      const hit = resolveDirectHit(at, state, INVULN);
      state = { invulnUntil: hit.invulnUntil, shield: false };
      if (hit.applies) hits += 1;
    }
    expect(hits).toBe(1);

    const after = resolveDirectHit(40.71, state, INVULN);
    expect(after.applies).toBe(true);
  });
});
