import { Environment } from './game/Environment';
import { BattleArt } from './game/BattleArt';
import Phaser from 'phaser';
import { DEPTH, PALETTE, SPAWN, TERRAIN, TEX_SCALE, WORLD } from '../config';
import { sfx } from '../core/audio';
import { SpatialGrid } from '../core/grid';
import { applyTextResolution, setupWorldCamera, viewHeight, viewWidth } from '../core/hidpi';
import { ImagePool } from '../core/pool';
import { Rng, rng as globalRng } from '../core/rng';
import { challengeSummary, resolveRunConfig } from '../core/runconfig';
import { EV, bus, createRun, hud, syncHud } from '../core/state';
import type { Enemy } from '../core/types';
import { createThemeClock } from '../data/themes';
import { TYPESAFE_PASSIVE } from '../data/passives';
import { generateTerrain } from '../data/terrain';
import { Fx } from '../systems/fx';
import { xpForLevel } from '../systems/progression';
import {
  applyChoice,
  beginVictory,
  checkLevelUp,
  continueEndless,
  handleChoiceAction,
  openBossReward,
  openEvolution,
  openUpgrades,
  refreshHudLists,
} from './game/progression';
import {
  applyQaBossKills,
  applyQaEvent,
  applyQaEvolution,
  applyQaPassives,
  applyQaSkip,
  readQaCommitDuration,
  readQaCommitNeed,
  readQaEventCharge,
  readQaOrbLife,
} from './game/qa';
import { buildTerrain, updateTerrain } from './game/terrain';
import { syncGridToCamera, togglePause, updateCamera } from './game/camera';
import { interactEvent } from './game/objectives';
import { cycleFocus, updateFocus } from './game/focus';
import { drawBeams, drawFocusMark, updateBeams } from './game/overlays';
import { updateEntrance } from './game/boss';
import { pruneEntities } from './game/entities';
import { updatePassives, updatePlayer } from './game/player';
import {
  syncHazardHud,
  updateBreakpointMarks,
  updateDeadlockLinks,
  updateThemes,
} from './game/hazards';
import { updateEnemies, updateSpawner } from './game/enemies';
import { updateCommentWalls, updateWeapons } from './game/weapons';
import { updateBurn, updateChain, updateProjectiles } from './game/projectiles';
import { updateOrbs, updatePickups } from './game/loot';
import { GameState } from './game/state';

export class GameScene extends Phaser.Scene {
  private art!: BattleArt;
  private environment!: Environment;
  readonly session = new GameState();

  constructor() {
    super('Game');
  }

  create(): void {
    const game = this.session;
    const config = resolveRunConfig();
    game.run = createRun(config.slots, config);
    game.rng = new Rng(config.gameSeed ?? config.seed);
    game.grid = new SpatialGrid<Enemy>(110);
    game.enemies = [];
    game.projectiles = [];
    game.orbs = [];
    game.pickups = [];
    game.orbiters = [];
    game.clones = [];
    game.beams = [];
    game.burnPatches = [];
    game.commentWalls = [];
    game.chainBlasts = [];
    game.deadlockLinks = [];
    game.breakpointMarks = [];
    game.weaponTimers.clear();
    game.spawnTimer = 1.2;
    game.nextBossAt = SPAWN.bossFirstAt;
    game.bossGeneration = 0;
    game.enemyId = 1;
    game.pickupId = 1;
    game.xpNeed = xpForLevel(1);
    game.choosing = false;
    game.paused = false;
    game.pendingChoices = [];
    game.pendingEvolutions = [];
    game.pendingEvolutionCards = [];
    game.qaEvolutions = [];
    game.pendingRewards = [];
    game.rewardSource = 'boss';
    game.pendingFree = 0;
    game.panelSource = 'level';
    game.lastPauseToggle = -1000;
    game.panelOpen = false;
    game.focusId = 0;
    game.focusStacks = 0;
    game.focusHitAt = -10;
    game.focusUntil = 0;
    game.focusScanAt = 0;
    game.focusFxAt = -10;
    game.eventChargeTime = readQaEventCharge();
    game.commitDuration = readQaCommitDuration();
    game.commitNeed = readQaCommitNeed();
    game.eventSpawnTimer = TERRAIN.event.spawnEvery;
    game.commitSpawnTimer = 0;
    game.activeCommit = null;
    game.activeEvent = null;
    game.nextEventAt = game.run.time + TERRAIN.eventSystem.firstDelay;
    game.eventBag = [];
    game.parallelFxAt = -10;
    game.reflectCharge = 0;
    game.lastBossReflectChargeAt = -10;
    game.reflectShieldActive = false;
    game.weakFxAt = -10;
    game.gcCharge = 0;
    game.gcLastPickup = -10;
    game.gcSweeps = 0;
    game.typesafeShield = false;
    game.lastDamageAt = 0;
    game.damageAngle = undefined;
    game.lastBlastShake = -1;
    game.shieldSprite = null;
    game.orbitPhase = 0;
    game.clonePhase = 0;
    game.orbiterSeq = 0;
    game.orbLifeScale = readQaOrbLife();
    game.entrance = null;
    game.activeBoss = null;
    game.themeClock = createThemeClock();
    game.activeTheme = null;
    game.themeKey = '';
    game.pendingVictory = false;
    game.awaitingEndless = false;
    game.activeZone = null;
    game.zoneMods = { speed: 1, cooldown: 1 };
    game.zoneLabels = [];
    game.zoneHalos = [];
    game.zoneRings = [];
    game.nextZoneShuffleAt = 0;
    game.invulnUntil = 0;
    game.knockVx = 0;
    game.knockVy = 0;
    game.lastRange = -1;
    hud.boss = null;
    hud.choices = 0;
    hud.damageFlash = 0;
    hud.gameOver = false;
    hud.paused = false;
    hud.events = [];
    hud.cache = null;
    hud.focus = null;
    hud.theme = null;
    hud.gc = null;
    hud.shield = false;
    hud.shieldCharge = 0;
    hud.parallelHits = 0;
    hud.rareModules = 0;
    hud.bossKills = 0;
    hud.rerolls = game.run.rerolls;
    hud.skips = game.run.skips;
    hud.weaponSlots = game.run.weaponSlots;
    hud.victory = false;
    hud.endless = false;
    hud.hazards = { links: 0, marks: 0, breakpoints: 0, daemons: 0, empowered: 0 };
    hud.panel = null;
    hud.panelCards = 0;
    hud.challenge = config.kind === 'standard' ? null : challengeSummary(config);
    hud.runId = `${Date.now().toString(36)}-${Math.floor(globalRng.next() * 0xffffff).toString(36)}`;
    hud.version++;

    game.playerX = WORLD.width / 2;
    game.playerY = WORLD.height / 2;
    game.facing = -Math.PI / 2;
    game.run.pendingLevels = 1;
    applyQaSkip(this);
    applyQaPassives(this);
    applyQaEvolution(this);
    applyQaBossKills(this);
    refreshHudLists(this);

    game.images = new ImagePool(this, 640, DEPTH.projectile, Phaser.BlendModes.ADD);
    game.fx = new Fx(this);
    this.art = new BattleArt(this);

    const mainCam = this.cameras.main;
    mainCam.flashEffect.alpha = 0.13;
    game.gridSprite = this.add
      .tileSprite(0, 0, viewWidth(mainCam), viewHeight(mainCam), 'grid')
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.ground);
    game.gridSprite.setTileScale(TEX_SCALE, TEX_SCALE);
    this.environment = new Environment(this);

    this.add
      .rectangle(WORLD.width / 2, WORLD.height / 2, WORLD.width, WORLD.height)
      .setStrokeStyle(6, 0x89b4fa, 0.25)
      .setDepth(DEPTH.ground);

    game.terrain = generateTerrain(config.seed);
    hud.seed = config.seed;
    hud.zones = game.terrain.zones.length;
    buildTerrain(this);
    applyQaEvent(this);

    game.rangeGraphics = this.add.graphics().setDepth(DEPTH.ground + 1);
    game.dangerGraphics = this.add.graphics().setDepth(DEPTH.particle + 1.5);
    game.beamGraphics = this.add.graphics().setDepth(DEPTH.beam).setBlendMode(Phaser.BlendModes.ADD);
    game.focusGraphics = this.add.graphics().setDepth(DEPTH.beam - 0.5).setBlendMode(Phaser.BlendModes.ADD);

    game.playerSprite = this.add.image(game.playerX, game.playerY, 'player').setDepth(DEPTH.particle + 0.5);
    game.playerSprite.setBlendMode(Phaser.BlendModes.NORMAL);
    game.playerSprite.setTint(PALETTE.cyan);

    game.shieldSprite = this.add
      .image(game.playerX, game.playerY, 'zoneRing')
      .setDepth(DEPTH.player + 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(PALETTE.white)
      .setDisplaySize(TYPESAFE_PASSIVE.radius * 2, TYPESAFE_PASSIVE.radius * 2)
      .setVisible(false);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD.width, WORLD.height);
    cam.startFollow(game.playerSprite, true, 0.12, 0.12);
    cam.setBackgroundColor(PALETTE.bgDeep);
    setupWorldCamera(cam);

    const keyboard = this.input.keyboard!;
    game.keys = keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT') as Record<
      string,
      Phaser.Input.Keyboard.Key
    >;
    const onPauseKey = () => {
      if (!game.run.over && !game.choosing && !hud.confirming) togglePause(this);
    };
    keyboard.on('keydown-P', onPauseKey);
    keyboard.on('keydown-ESC', onPauseKey);
    keyboard.on('keydown-M', () => bus.emit(EV.sfxToggle, undefined));
    keyboard.on('keydown-E', () => interactEvent(this));
    keyboard.on('keydown-F', () => cycleFocus(this));

    const onChoice = (payload: { index: number }) => applyChoice(this, payload.index);
    const onChoiceAction = (payload: { action: 'reroll' | 'skip' }) =>
      handleChoiceAction(this, payload.action);
    const onEndless = () => continueEndless(this);
    const onRestart = () => this.scene.restart();
    const onResize = () => {
      game.gridSprite.setSize(viewWidth(cam), viewHeight(cam));
      this.environment.resize();
    };
    bus.on(EV.choicePicked, onChoice);
    bus.on(EV.choiceAction, onChoiceAction);
    bus.on(EV.endless, onEndless);
    bus.on(EV.restart, onRestart);
    this.scale.on('resize', onResize);

    this.events.once('shutdown', () => {
      bus.off(EV.choicePicked, onChoice);
      bus.off(EV.choiceAction, onChoiceAction);
      bus.off(EV.endless, onEndless);
      bus.off(EV.restart, onRestart);
      this.scale.off('resize', onResize);
      sfx.stopMusic(0);
      game.fx.clear();
      hud.boss = null;
      hud.panel = null;
      hud.events = [];
      hud.cache = null;
      hud.focus = null;
      hud.theme = null;
      hud.gc = null;
      hud.shield = false;
      hud.shieldCharge = 0;
    });

    sfx.playMusic('combat', 1.6);
    applyTextResolution(this);
    this.time.delayedCall(120, () => {
      if (config.kind === 'standard') {
        bus.emit(EV.banner, { text: 'npm run survive', sub: 'ENTER THE STACK', ms: 1800 });
      } else {
        const summary = challengeSummary(config);
        bus.emit(EV.banner, {
          text: 'CHALLENGE',
          sub: `${summary.label} · ${summary.mods.join(' · ')}`,
          ms: 2400,
          color: '#ffe066',
          emphasis: true,
        });
      }
    });
    game.fx.burst(game.playerX, game.playerY, PALETTE.cyan, 24, 220, 0.9, 0.9);
    game.nextZoneShuffleAt = game.run.time + TERRAIN.zoneShuffleEvery;
  }

  override update(_time: number, delta: number): void {
    this.simulate(delta);
    this.art.draw();
    this.environment.draw();
  }

  private simulate(delta: number): void {
    const steps = (window as Window & { __smokeSteps?: number }).__smokeSteps;
    const game = this.session;
    if (game.entrance || steps === undefined || !Number.isInteger(steps) || steps < 2 || steps > 5) {
      this.advance(Math.min(delta / 1000, 1 / 30));
      return;
    }
    for (let i = 0; i < steps; i++) {
      this.advance(1 / 30);
      if (game.entrance || game.paused || game.run.over || game.awaitingEndless || game.panelOpen || game.pendingVictory) break;
    }
  }

  private advance(dt: number): void {
    const game = this.session;

    if (game.run.over) {
      game.fx.update(dt);
      updateBeams(this, dt);
      drawBeams(this);
      drawFocusMark(this);
      return;
    }

    if (game.awaitingEndless) {
      game.fx.update(dt);
      updateBeams(this, dt);
      drawBeams(this);
      drawFocusMark(this);
      syncHud(game.run, game.xpNeed);
      return;
    }

    if (game.entrance) {
      updateEntrance(this, dt);
      game.fx.update(dt);
      updateBeams(this, dt);
      drawBeams(this);
      drawFocusMark(this);
      pruneEntities(this);
      syncGridToCamera(this);
      hud.orbs = game.orbs.length;
      hud.enemies = game.enemies.length;
      hud.items = game.pickups.length;
      syncHud(game.run, game.xpNeed);
      return;
    }

    if (game.choosing) {
      game.fx.update(dt);
      syncHud(game.run, game.xpNeed);
      if (game.panelOpen) return;
      if (game.chooseTimer > 0) {
        game.chooseTimer -= dt;
        return;
      }
      if (game.pendingEvolutions.length > 0) {
        openEvolution(this);
      } else if (game.pendingRewards.length > 0) {
        openBossReward(this);
      } else if (game.run.pendingLevels > 0) {
        openUpgrades(this, 'level');
      } else if (game.pendingFree > 0) {
        openUpgrades(this, 'free');
      } else {
        game.choosing = false;
        hud.choices = 0;
      }
      return;
    }

    if (game.pendingVictory && !game.choosing) {
      game.pendingVictory = false;
      beginVictory(this);
      return;
    }

    if (game.paused) {
      game.fx.update(dt * 0.25);
      return;
    }

    game.run.time += dt;
    game.grid.rebuild(game.enemies);

    updatePlayer(this, dt);
    updateFocus(this);
    updatePassives(this, dt);
    updateThemes(this, dt);
    updateTerrain(this, dt);
    updateEnemies(this, dt);
    updateDeadlockLinks(this);
    updateBreakpointMarks(this);
    syncHazardHud(this);
    updateWeapons(this, dt);
    updateProjectiles(this, dt);
    updateBurn(this);
    updateCommentWalls(this);
    updateChain(this);
    updateOrbs(this, dt);
    updatePickups(this, dt);
    updateSpawner(this, dt);
    updateBeams(this, dt);

    game.fx.update(dt);
    pruneEntities(this);
    hud.orbs = game.orbs.length;
    hud.enemies = game.enemies.length;
    hud.items = game.pickups.length;
    hud.player.x = game.playerX;
    hud.player.y = game.playerY;
    drawBeams(this);
    updateCamera(this);
    checkLevelUp(this);
    syncHud(game.run, game.xpNeed);
  }
}
