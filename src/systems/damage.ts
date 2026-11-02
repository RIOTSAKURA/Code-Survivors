export interface DirectHitState {
  invulnUntil: number;
  shield: boolean;
}

export interface DirectHitOutcome {
  applies: boolean;
  shieldBroke: boolean;
  invulnUntil: number;
}

export function resolveDirectHit(
  now: number,
  state: DirectHitState,
  invulnTime: number,
): DirectHitOutcome {
  if (now < state.invulnUntil) {
    return { applies: false, shieldBroke: false, invulnUntil: state.invulnUntil };
  }
  if (state.shield) {
    return { applies: false, shieldBroke: true, invulnUntil: now + invulnTime };
  }
  return { applies: true, shieldBroke: false, invulnUntil: now + invulnTime };
}
