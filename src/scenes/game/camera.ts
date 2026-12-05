import { PALETTE } from '../../config';
import { sfx } from '../../core/audio';
import { EV, bus, hud } from '../../core/state';
import type { GameContext } from './state';

export function togglePause(scene: GameContext): void {
  const game = scene.session;
  const now = scene.time.now;
  if (now - game.lastPauseToggle < 250) return;
  game.lastPauseToggle = now;
  game.paused = !game.paused;
  hud.paused = game.paused;
  if (game.paused) sfx.pauseMusic();
  else sfx.resumeMusic();
  bus.emit(EV.banner, { text: game.paused ? 'paused' : 'resumed', sub: '', ms: 700 });
}

export function syncGridToCamera(scene: GameContext): void {
  const game = scene.session;
  game.gridSprite.tilePositionX = scene.cameras.main.scrollX;
  game.gridSprite.tilePositionY = scene.cameras.main.scrollY;
}

export function updateCamera(scene: GameContext): void {
  const game = scene.session;
  syncGridToCamera(scene);
  const range = game.run.stats.pickupRadius;
  if (range !== game.lastRange) {
    game.lastRange = range;
    game.rangeGraphics.clear();
    game.rangeGraphics.lineStyle(1.5, PALETTE.green, 0.16);
    game.rangeGraphics.strokeCircle(0, 0, range);
    game.rangeGraphics.setPosition(game.playerX, game.playerY);
  }
}
