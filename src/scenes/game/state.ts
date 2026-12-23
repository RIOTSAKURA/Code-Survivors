import type Phaser from 'phaser';
import { SPAWN, TERRAIN } from '../../config';
import type { SpatialGrid } from '../../core/grid';
import type { ImagePool } from '../../core/pool';
import type { Rng } from '../../core/rng';
import type {
  Beam,
  Clone,
  Enemy,
  EvolutionId,
  Orb,
  Orbiter,
  Pickup,
  Projectile,
  RunState,
  UpgradeId,
  WeaponId,
} from '../../core/types';
import { createThemeClock } from '../../data/themes';
import type { ActiveTheme, ThemeClock } from '../../data/themes';
import type { BossReward } from '../../data/rewards';
import type { Terrain, TerrainEvent, TerrainZone } from '../../data/terrain';
import type { ZoneMods } from '../../systems/terrain';
import type { BurnPatch } from '../../systems/burn';
import type { Fx } from '../../systems/fx';
import { xpForLevel } from '../../systems/progression';

interface BossEntrance {
  x: number;
  y: number;
  color: number;
  sprite: Phaser.GameObjects.Image | null;
  t: number;
  materialised: boolean;
  waveActive: boolean;
  waveDone: boolean;
  waveRadius: number;
  waveMax: number;
  ringAt: number;
  holdAt: number;
  returning: boolean;
  returnEnd: number;
}

interface CommentWall {
  x: number;
  y: number;
  angle: number;
  length: number;
  damage: number;
  until: number;
  nextTick: number;
}

interface ChainBlast {
  x: number;
  y: number;
  radius: number;
  damage: number;
  at: number;
  depth: number;
}

interface DeadlockLink {
  aId: number;
  bId: number;
  armAt: number;
  until: number;
  hitAt: number;
}

interface BreakpointMark {
  x: number;
  y: number;
  radius: number;
  damage: number;
  at: number;
  blastAt: number;
}

export class GameState {
  run!: RunState;
  rng!: Rng;
  grid!: SpatialGrid<Enemy>;
  fx!: Fx;
  images!: ImagePool;
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  orbs: Orb[] = [];
  pickups: Pickup[] = [];
  orbiters: Orbiter[] = [];
  clones: Clone[] = [];
  beams: Beam[] = [];
  burnPatches: BurnPatch[] = [];
  commentWalls: CommentWall[] = [];
  chainBlasts: ChainBlast[] = [];
  deadlockLinks: DeadlockLink[] = [];
  breakpointMarks: BreakpointMark[] = [];
  playerSprite!: Phaser.GameObjects.Image;
  playerX = 0;
  playerY = 0;
  facing = 0;
  invulnUntil = 0;
  knockVx = 0;
  knockVy = 0;
  gridSprite!: Phaser.GameObjects.TileSprite;
  dangerGraphics!: Phaser.GameObjects.Graphics;
  beamGraphics!: Phaser.GameObjects.Graphics;
  focusGraphics!: Phaser.GameObjects.Graphics;
  rangeGraphics!: Phaser.GameObjects.Graphics;
  lastRange = -1;
  keys!: Record<string, Phaser.Input.Keyboard.Key>;
  weaponTimers = new Map<WeaponId, number>();
  spawnTimer = 0;
  nextBossAt = SPAWN.bossFirstAt;
  bossGeneration = 0;
  enemyId = 1;
  pickupId = 1;
  xpNeed = xpForLevel(1);
  choosing = false;
  paused = false;
  chooseTimer = 0;
  pendingChoices: UpgradeId[] = [];
  pendingEvolutions: WeaponId[] = [];
  pendingEvolutionCards: EvolutionId[] = [];
  qaEvolutions: WeaponId[] = [];
  pendingRewards: BossReward[] = [];
  rewardSource: 'boss' | 'packet' = 'boss';
  pendingFree = 0;
  panelSource: 'level' | 'free' | 'evolution' | 'reward' = 'level';
  lastPauseToggle = -1000;
  panelOpen = false;
  focusId = 0;
  focusStacks = 0;
  focusHitAt = -10;
  focusUntil = 0;
  focusScanAt = 0;
  focusFxAt = -10;
  eventChargeTime = TERRAIN.event.chargeTime;
  commitDuration = TERRAIN.commit.duration;
  commitNeed = TERRAIN.commit.need;
  eventSpawnTimer = TERRAIN.event.spawnEvery;
  commitSpawnTimer = 0;
  activeCommit: TerrainEvent | null = null;
  activeEvent: TerrainEvent | null = null;
  nextEventAt = 0;
  eventBag: TerrainEvent['kind'][] = [];
  parallelFxAt = -10;
  reflectCharge = 0;
  lastBossReflectChargeAt = -10;
  reflectShieldActive = false;
  weakFxAt = -10;
  gcCharge = 0;
  gcLastPickup = -10;
  gcSweeps = 0;
  typesafeShield = false;
  lastDamageAt = 0;
  damageAngle?: number;
  lastBlastShake = -1;
  shieldSprite: Phaser.GameObjects.Image | null = null;
  orbitPhase = 0;
  clonePhase = 0;
  orbiterSeq = 0;
  orbLifeScale = 1;
  entrance: BossEntrance | null = null;
  activeBoss: Enemy | null = null;
  themeClock: ThemeClock = createThemeClock();
  activeTheme: ActiveTheme | null = null;
  themeKey = '';
  pendingVictory = false;
  awaitingEndless = false;
  terrain!: Terrain;
  activeZone: TerrainZone | null = null;
  zoneMods: ZoneMods = { speed: 1, cooldown: 1 };
  zoneGraphics!: Phaser.GameObjects.Graphics;
  zoneHalos: Phaser.GameObjects.Image[] = [];
  zoneRings: Phaser.GameObjects.Image[] = [];
  nextZoneShuffleAt = 0;
  zoneLabels: Phaser.GameObjects.Text[] = [];
  scratch: Enemy[] = [];
  scratch2: Enemy[] = [];
  targetScratch: Enemy[] = [];
}

export type GameContext = Pick<
  Phaser.Scene,
  'add' | 'cameras' | 'events' | 'input' | 'scale' | 'scene' | 'time' | 'tweens'
> & { readonly session: GameState };
