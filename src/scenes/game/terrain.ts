import Phaser from 'phaser';
import { DEPTH, MONO_FONT, PALETTE, PLAYER, TERRAIN, WORLD } from '../../config';
import { Rng } from '../../core/rng';
import { EV, bus, hud } from '../../core/state';
import { ZONE_DEFS, reshuffleZones } from '../../data/terrain';
import type { TerrainZone } from '../../data/terrain';
import { isZoneSpent, stepCharge, zoneHazard, zoneMods } from '../../systems/terrain';
import {
  drawBossWeak,
  drawBreakpointMarks,
  drawDaemonAuras,
  drawEmpoweredEnemies,
  drawEvolvedBlasts,
  drawPacketFragments,
} from './overlays';
import { damageEnemy } from './combat';
import { damageOverTime } from './player';
import { updateEvents } from './objectives';
import { TAU } from './constants';
import type { GameContext } from './state';

export function buildTerrain(scene: GameContext): void {
  const game = scene.session;
  const decor = scene.add.graphics().setDepth(DEPTH.ground + 1);
  for (const piece of game.terrain.decor) {
    if (piece.kind === 'comment') {
      decor.fillStyle(0x14141f, 0.42);
      decor.fillRect(piece.x, piece.y, piece.w, piece.h);
      decor.lineStyle(1, 0x313244, 0.4);
      decor.strokeRect(piece.x + 0.5, piece.y + 0.5, piece.w, piece.h);

      decor.fillStyle(0x1b1b28, 0.5);
      decor.fillRect(piece.x, piece.y, 22, piece.h);
      decor.lineStyle(1, 0x313244, 0.35);
      decor.beginPath();
      decor.moveTo(piece.x + 22.5, piece.y);
      decor.lineTo(piece.x + 22.5, piece.y + piece.h);
      decor.strokePath();

      const lineHeight = 13;
      const rows = Math.max(2, Math.floor((piece.h - 20) / lineHeight));
      const seedRng = new Rng(piece.seed);
      for (let row = 0; row < rows; row++) {
        const y = piece.y + 12 + row * lineHeight;
        decor.fillStyle(0x585b70, 0.12);
        decor.fillRect(piece.x + 30, y, piece.w - 44, 3);
        const codeWidth = Math.max(24, (piece.w - 60) * seedRng.range(0.35, 1));
        decor.fillStyle(0x7f849c, seedRng.range(0.07, 0.16));
        decor.fillRect(piece.x + 38, y, codeWidth, 3);
        decor.fillStyle(0x45475a, 0.16);
        decor.fillRect(piece.x + 8, y, 6, 3);
      }
      decor.lineStyle(2, 0x45475a, 0.55);
      decor.beginPath();
      decor.moveTo(piece.x + 14, piece.y + 8);
      decor.lineTo(piece.x + 14, piece.y + 14);
      decor.lineTo(piece.x + 20, piece.y + 14);
      decor.strokePath();
      decor.beginPath();
      decor.moveTo(piece.x + piece.w - 20, piece.y + piece.h - 14);
      decor.lineTo(piece.x + piece.w - 14, piece.y + piece.h - 14);
      decor.lineTo(piece.x + piece.w - 14, piece.y + piece.h - 8);
      decor.strokePath();
    } else if (piece.kind === 'diff') {
      decor.fillStyle(0x00ff41, 0.05);
      decor.fillRect(piece.x, piece.y, piece.w, piece.h);
      decor.fillStyle(0xff0040, 0.04);
      decor.fillRect(piece.x + 20, piece.y + 5, Math.max(20, piece.w - 60), piece.h);
    } else if (piece.kind === 'region') {
      decor.fillStyle(0x89b4fa, 0.028);
      decor.fillRect(piece.x, piece.y, piece.w, piece.h);
      decor.lineStyle(1, 0x89b4fa, 0.16);
      decor.beginPath();
      decor.moveTo(piece.x, piece.y + 0.5);
      decor.lineTo(piece.x + piece.w, piece.y + 0.5);
      decor.strokePath();
    } else {
      decor.lineStyle(2, 0x585b70, 0.3);
      decor.beginPath();
      decor.moveTo(piece.x, piece.y + 0.5);
      decor.lineTo(piece.x + piece.w, piece.y + 0.5);
      decor.strokePath();
      decor.lineStyle(1, 0x45475a, 0.22);
      for (let i = 1; i <= 3; i++) {
        decor.beginPath();
        decor.moveTo(piece.x + 14 * i, piece.y + i * 4 + 0.5);
        decor.lineTo(piece.x + piece.w - 14 * i, piece.y + i * 4 + 0.5);
        decor.strokePath();
      }
    }
  }

  for (const zone of game.terrain.zones) {
    const def = ZONE_DEFS[zone.kind];
    const halo = scene.add
      .image(zone.x, zone.y, 'zoneGlow')
      .setDepth(DEPTH.ground + 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(def.color);
    halo.setDisplaySize(zone.radius * 2, zone.radius * 2);
    halo.setAlpha(0.5);
    game.zoneHalos.push(halo);

    const ring = scene.add
      .image(zone.x, zone.y, 'zoneRing')
      .setDepth(DEPTH.ground + 2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(def.color);
    ring.setDisplaySize(zone.radius * 2, zone.radius * 2);
    game.zoneRings.push(ring);

    const label = scene.add
      .text(zone.x, zone.y - zone.radius + 30, `${def.label} ${def.name}`, {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: `#${def.color.toString(16).padStart(6, '0')}`,
        fontStyle: 'bold',
        padding: { x: 6, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.ground + 4);
    label.setStroke('#0d0d15', 4);
    label.setAlpha(0.7);
    game.zoneLabels.push(label);
  }

  game.zoneGraphics = scene.add.graphics().setDepth(DEPTH.ground + 2).setBlendMode(Phaser.BlendModes.ADD);
  drawZones(scene);
}

function drawZones(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  const g = game.zoneGraphics;
  g.clear();
  for (let i = 0; i < game.terrain.zones.length; i++) {
    const zone = game.terrain.zones[i];
    const def = ZONE_DEFS[zone.kind];
    const charge = def.good ? zone.charge : 1;
    const active = game.activeZone === zone;
    const strength = 0.35 + 0.65 * charge;

    const spent = isZoneSpent(zone.kind, zone.charge);
    const halo = game.zoneHalos[i];
    if (halo) {
      halo.setVisible(!spent);
      halo.setAlpha((active ? 0.8 : 0.4) * strength);
    }
    const ring = game.zoneRings[i];
    if (ring) {
      ring.setVisible(!spent);
      ring.setRotation(time * 0.06 + zone.id * 0.7);
      ring.setAlpha((active ? 0.95 : 0.55) * strength);
    }
    game.zoneLabels[i].setVisible(!spent);
    game.zoneLabels[i].setAlpha(active ? 1 : 0.55 + 0.25 * charge);
  }

  if (game.activeZone) {
    const zone = game.activeZone;
    const def = ZONE_DEFS[zone.kind];
    if (def.good && zone.charge < 0.999) {
      g.lineStyle(4, def.color, 0.7);
      g.beginPath();
      g.arc(zone.x, zone.y, zone.radius - 22, -Math.PI / 2, -Math.PI / 2 + TAU * zone.charge);
      g.strokePath();
    }
  }

  drawEvolvedBlasts(scene, time);
  drawDaemonAuras(scene, time);
  drawEmpoweredEnemies(scene, time);
  drawBreakpointMarks(scene, time);
  drawPacketFragments(scene, time);
  drawBossWeak(scene, time);
}

function reshuffleTerrain(scene: GameContext): void {
  const game = scene.session;
  const seed = Math.floor(game.rng.next() * 0xffffffff);
  const next = reshuffleZones(seed, game.terrain.zones, WORLD, {
    x: game.playerX,
    y: game.playerY,
    radius: PLAYER.radius,
  });
  game.terrain.zones = next;
  for (let i = 0; i < next.length; i++) {
    const zone = next[i];
    const def = ZONE_DEFS[zone.kind];
    const color = `#${def.color.toString(16).padStart(6, '0')}`;
    const halo = game.zoneHalos[i];
    if (halo) {
      halo.setPosition(zone.x, zone.y).setTint(def.color);
      halo.setDisplaySize(zone.radius * 2, zone.radius * 2);
    }
    const ring = game.zoneRings[i];
    if (ring) {
      ring.setPosition(zone.x, zone.y).setTint(def.color);
      ring.setDisplaySize(zone.radius * 2, zone.radius * 2);
    }
    const label = game.zoneLabels[i];
    if (label) {
      label.setVisible(true);
      label.setPosition(zone.x, zone.y - zone.radius + 30);
      label.setText(`${def.label} ${def.name}`);
      label.setColor(color);
    }
    game.zoneHalos[i]?.setVisible(true);
    game.zoneRings[i]?.setVisible(true);
  }
  game.activeZone = null;
  game.zoneMods = { speed: 1, cooldown: 1 };
  hud.zone = null;
  scene.cameras.main.flash(200, 137, 180, 250, false);
  game.beams.push({
    kind: 'ring',
    x: game.playerX,
    y: game.playerY,
    angle: 0,
    length: 60,
    width: 4,
    spread: 0,
    color: PALETTE.blue,
    life: 0.65,
    maxLife: 0.65,
    grow: 12,
  });
  bus.emit('sfx', 'emp');
  bus.emit(EV.banner, { text: 'TERRAIN REBUILT', sub: 'code regions recompiled', ms: 1400 });
}

export function updateTerrain(scene: GameContext, dt: number): void {
  const game = scene.session;
  if (game.run.time >= game.nextZoneShuffleAt) {
    game.nextZoneShuffleAt = game.run.time + TERRAIN.zoneShuffleEvery;
    reshuffleTerrain(scene);
  }
  let active: TerrainZone | null = null;
  let best = Infinity;
  for (const zone of game.terrain.zones) {
    if (isZoneSpent(zone.kind, zone.charge)) continue;
    const dist = Math.hypot(zone.x - game.playerX, zone.y - game.playerY);
    if (dist <= zone.radius && dist < best) {
      best = dist;
      active = zone;
    }
  }
  for (const zone of game.terrain.zones) {
    const before = zone.charge;
    zone.charge = stepCharge(zone === active, zone.charge, dt);
    if (before > 0 && isZoneSpent(zone.kind, zone.charge)) {
      game.fx.burst(zone.x, zone.y, ZONE_DEFS[zone.kind].color, 26, 320, 0.7, 1);
      game.fx.text(zone.x, zone.y, `${ZONE_DEFS[zone.kind].label} drained`, '#7f849c', 15);
      bus.emit('sfx', 'explode');
    }
  }
  game.activeZone = active;
  game.zoneMods = zoneMods(active ? active.kind : null, active ? active.charge : 0);

  for (const zone of game.terrain.zones) {
    const hazard = zoneHazard(zone.kind);
    if (zone.kind !== 'leak' && hazard.enemyDps <= 0) continue;
    const list = game.grid.query(zone.x, zone.y, zone.radius, game.scratch2);
    for (let i = 0; i < list.length; i++) {
      const enemy = list[i];
      if (enemy.dead) continue;
      if (Math.hypot(enemy.x - zone.x, enemy.y - zone.y) > zone.radius) continue;
      if (zone.kind === 'leak') enemy.slowUntil = game.run.time + 0.2;
      if (hazard.enemyDps > 0) {
        damageEnemy(scene, enemy, hazard.enemyDps * dt, false, 0, 0, false, 'terrain');
      }
    }
  }

  if (active) {
    const hazard = zoneHazard(active.kind);
    if (hazard.playerDps > 0) damageOverTime(scene, hazard.playerDps * dt, 'Crash zone');
  }

  if (active) {
    const def = ZONE_DEFS[active.kind];
    hud.zone = { label: def.label, name: def.name, charge: active.charge, good: def.good };
  } else {
    hud.zone = null;
  }

  updateEvents(scene, dt);
  drawZones(scene);
}
