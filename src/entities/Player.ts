import * as THREE from 'three';
import type { ActiveAttackHit, AttackKind, Gear4Stance, GearLevel, ObstacleDef } from '../core/types';
import { clampToArena, resolveEntityObstacles } from '../systems/Collision';

export type AttackPhase = 'IDLE' | 'CHARGE' | 'EXTEND' | 'HOLD' | 'RETRACT';

export interface PlayerAttackCallbacks {
  onAttackStart?: (kind: AttackKind) => void;
  onGatlingTick?: () => void;
  onBazookaLaunch?: () => void;
  onDash?: () => void;
  onBalloon?: () => void;
  onRocket?: () => void;
  onGearChange?: (gear: GearLevel, stance: Gear4Stance) => void;
  onTrail?: (kind: 'steam' | 'cloud', position: THREE.Vector3) => void;
  onJump?: (position: THREE.Vector3) => void;
  onLand?: (position: THREE.Vector3) => void;
  onEat?: (position: THREE.Vector3) => void;
  onBounce?: (position: THREE.Vector3) => void;
}

const TARNISHED_DURATION = 12;
const GEAR5_EXHAUSTION_DURATION = 5;
const GEAR3_SHRINK_DURATION = 4;
const GEAR3_DURATION = 8;
const GEAR4_DURATION = 11;
const GEAR5_DURATION = 25;
// DECISION: Gear 4 cycles bounce -> snake -> tank on 4/G; timers: G3 shrink 4 s, G4 11 s + 12 s Tarnished, G5 25 s + 5 s exhaustion.
const GEAR4_ORDER: Gear4Stance[] = ['bounce', 'snake', 'tank'];

export class Player {
  public readonly root = new THREE.Group();
  public readonly visual = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 0, 6);
  public readonly velocity = new THREE.Vector3();
  public readonly radius = 0.52;
  public readonly height = 1.9;

  public hp = 100;
  public maxHp = 100;
  public stamina = 100;
  public maxStamina = 100;
  public haki = 0;
  public maxHaki = 100;
  /** Actual HP lost on the last successful hit (after resistances and floors). */
  public lastDamageTaken = 0;
  public grounded = true;

  // Gears 1-5
  public gear: GearLevel = 1;
  public maxUnlockedGear: GearLevel = 1;
  public powerLevel = 1;
  private damageMult = 1;
  public gear4Stance: Gear4Stance = 'bounce';
  public gear4Timer = 0;
  public gear5Timer = 0;
  /** Gear 5 was awakened in the final boss fight, not earned at LV 8. */
  public gear5Awakened = false;
  /** 8 s Gear 3 form timer; Gear 3 drains 4 stamina/s and cannot be held forever. */
  public gear3Timer = 0;
  /** 4 s shrunken-legs penalty after Giant Smash ends. */
  public gear3WeakTimer = 0;
  /** Bounce stance ricochet limit (one bounce per second). */
  public bounceCooldown = 0;
  public bounceCount = 0;
  public gear5BounceCount = 0;
  /** 12 s black-limb lockout after Gear 4 expires. */
  public tarnishedTimer = 0;
  /** 5 s hungry/slow exhaustion after Gear 5 expires. */
  public gear5ExhaustTimer = 0;
  /** Armament Hardening toggle (H). Never blocked by Seastone. */
  public armamentActive = false;
  /** 0.25 s transformation beat after a Gear switch. */
  public gearSwitchTimer = 0;

  // Rocket Grapple state (fixed pull, never homing)
  public rocketTimer = 0;
  private rocketCooldown = 0;
  private readonly rocketTarget = new THREE.Vector3();

  // Balloon (B) projectile reflect state
  public balloonTimer = 0;
  public balloonCooldown = 0;
  public readonly balloonMaxCooldown = 2.4;

  // Seastone Gear lock timer (Gears 2-5 only)
  public seastoneLockTimer = 0;

  // Observation Haki Perfect Dodge buff
  public perfectDodgeBuffTimer = 0;
  public perfectDodgeRecentTimer = 0;

  // Brief meat eating animation timer
  public eatTimer = 0;

  private facingYaw = Math.PI; // facing -Z initially
  private bobTime = 0;
  private idleClock = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDir = new THREE.Vector3();
  private hurtFlash = 0;
  private invulnTimer = 0;
  private counterBuffTimer = 0;
  private airStretchTimer = 0;
  private landSquashTimer = 0;
  private trailTimer = 0;

  // Unified attack state (Pistol, Gatling, Bazooka/Giant Smash)
  public activeAttack: AttackKind | null = null;
  public attackPhase: AttackPhase = 'IDLE';
  private attackGear: GearLevel = 1;
  private attackTimer = 0;
  private attackCooldown = 0;
  public pistolCooldown = 0;
  public readonly pistolMaxCooldown = 0.55;
  public gatlingCooldown = 0;
  public readonly gatlingMaxCooldown = 1.45;
  public bazookaCooldown = 0;
  public readonly bazookaMaxCooldown = 2.1;
  public hakiCooldown = 0;
  public readonly hakiMaxCooldown = 5.0;
  private attackDir = new THREE.Vector3(0, 0, -1);
  private attackLength = 0;
  private attackId = 0;
  private gatlingTickTimer = 0;
  private readonly attackOrigin = new THREE.Vector3();
  private readonly attackTip = new THREE.Vector3();
  private readonly attackOriginL = new THREE.Vector3();
  private readonly attackTipL = new THREE.Vector3();
  private readonly callbacks: PlayerAttackCallbacks;

  // Meshes for animation
  private readonly hatGroup = new THREE.Group();
  private readonly gear5Hair = new THREE.Group();
  private readonly leftArm: THREE.Mesh;
  private readonly rightArm: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly stretchArmR: THREE.Mesh;
  private readonly stretchFistR: THREE.Mesh;
  private readonly stretchArmL: THREE.Mesh;
  private readonly stretchFistL: THREE.Mesh;
  private readonly gatlingGroup = new THREE.Group();
  private readonly gatlingFists: THREE.Mesh[] = [];
  private readonly chargeGlow: THREE.Mesh;
  private readonly vestMat: THREE.MeshStandardMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;

  constructor(
    scene: THREE.Scene,
    spawn: { x: number; y: number; z: number },
    callbacks: PlayerAttackCallbacks = {},
  ) {
    this.callbacks = callbacks;
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.root.position.copy(this.position);
    this.root.add(this.visual);

    // Materials
    this.skinMat = new THREE.MeshStandardMaterial({ color: '#f3c397', roughness: 0.65 });
    this.vestMat = new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.55 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: '#2b59c3', roughness: 0.65 });
    const strawMat = new THREE.MeshStandardMaterial({ color: '#f4d35e', roughness: 0.72 });
    const bandMat = new THREE.MeshStandardMaterial({ color: '#d62828', roughness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1d1f26', roughness: 0.7 });
    const sandalMat = new THREE.MeshStandardMaterial({ color: '#9c6644', roughness: 0.8 });

    // Torso (red vest capsule)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.52, 8, 14), this.vestMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    this.visual.add(torso);

    // Shorts waist
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.34, 14), shortsMat);
    shorts.position.y = 0.64;
    shorts.castShadow = true;
    this.visual.add(shorts);

    // Yellow sash
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 16), strawMat);
    sash.rotation.x = Math.PI / 2;
    sash.position.y = 0.8;
    this.visual.add(sash);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), this.skinMat);
    head.position.y = 1.66;
    head.castShadow = true;
    this.visual.add(head);

    // Eyes (facing +Z in local model space)
    const eyeGeo = new THREE.SphereGeometry(0.045, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, darkMat);
    eyeL.position.set(-0.11, 1.68, 0.29);
    const eyeR = new THREE.Mesh(eyeGeo, darkMat);
    eyeR.position.set(0.11, 1.68, 0.29);
    this.visual.add(eyeL, eyeR);

    // Straw Hat (iconic silhouette) in a group so it can sway
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.06, 20), strawMat);
    brim.position.y = 1.88;
    brim.rotation.x = -0.12;
    brim.castShadow = true;
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.33, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      strawMat,
    );
    crown.position.y = 1.87;
    crown.rotation.x = -0.12;
    crown.castShadow = true;
    const hatBand = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 8, 18), bandMat);
    hatBand.rotation.x = Math.PI / 2 - 0.12;
    hatBand.position.y = 1.92;
    this.hatGroup.add(brim, crown, hatBand);
    this.visual.add(this.hatGroup);

    // Gear 5 white cloud-hair
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#e9d5ff',
      emissiveIntensity: 0.55,
      roughness: 0.9,
    });
    for (let i = 0; i < 5; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), cloudMat);
      const a = (i / 5) * Math.PI * 2;
      puff.position.set(Math.cos(a) * 0.27, 1.92 + (i % 2) * 0.1, Math.sin(a) * 0.2);
      this.gear5Hair.add(puff);
    }
    this.gear5Hair.visible = false;
    this.visual.add(this.gear5Hair);

    // Arms
    const armGeo = new THREE.CapsuleGeometry(0.1, 0.44, 6, 10);
    this.leftArm = new THREE.Mesh(armGeo, this.skinMat);
    this.leftArm.position.set(-0.46, 1.12, 0);
    this.leftArm.castShadow = true;
    this.rightArm = new THREE.Mesh(armGeo, this.skinMat);
    this.rightArm.position.set(0.46, 1.12, 0);
    this.rightArm.castShadow = true;
    this.visual.add(this.leftArm, this.rightArm);

    // Legs + Sandals
    const legGeo = new THREE.CapsuleGeometry(0.12, 0.36, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, this.skinMat);
    this.leftLeg.position.set(-0.18, 0.34, 0);
    this.leftLeg.castShadow = true;
    this.rightLeg = new THREE.Mesh(legGeo, this.skinMat);
    this.rightLeg.position.set(0.18, 0.34, 0);
    this.rightLeg.castShadow = true;

    const footL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.28), sandalMat);
    footL.position.set(0, -0.26, 0.05);
    this.leftLeg.add(footL);
    const footR = footL.clone();
    this.rightLeg.add(footR);

    this.visual.add(this.leftLeg, this.rightLeg);

    // Stretch arm & fist meshes (world-space positioned)
    const stretchGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 10);
    stretchGeo.rotateX(Math.PI / 2);
    const fistGeo = new THREE.SphereGeometry(0.32, 12, 10);

    this.stretchArmR = new THREE.Mesh(stretchGeo, this.skinMat);
    this.stretchArmR.visible = false;
    this.stretchArmR.castShadow = true;
    this.stretchFistR = new THREE.Mesh(fistGeo, this.skinMat);
    this.stretchFistR.visible = false;
    this.stretchFistR.castShadow = true;

    this.stretchArmL = new THREE.Mesh(stretchGeo, this.skinMat);
    this.stretchArmL.visible = false;
    this.stretchArmL.castShadow = true;
    this.stretchFistL = new THREE.Mesh(fistGeo, this.skinMat);
    this.stretchFistL.visible = false;
    this.stretchFistL.castShadow = true;

    scene.add(this.stretchArmR, this.stretchFistR, this.stretchArmL, this.stretchFistL);

    // Gatling blur fist barrage (world space group attached to scene)
    const blurMat = new THREE.MeshBasicMaterial({
      color: '#ffd6a5',
      transparent: true,
      opacity: 0.78,
    });
    for (let i = 0; i < 6; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), blurMat);
      this.gatlingFists.push(f);
      this.gatlingGroup.add(f);
    }
    this.gatlingGroup.visible = false;
    scene.add(this.gatlingGroup);

    // Bazooka / Giant Smash charge aura ring
    this.chargeGlow = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.9, 24),
      new THREE.MeshBasicMaterial({
        color: '#facc15',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    this.chargeGlow.rotation.x = -Math.PI / 2;
    this.chargeGlow.position.y = 0.08;
    this.chargeGlow.visible = false;
    this.root.add(this.chargeGlow);

    scene.add(this.root);
  }

  // ---------------------------------------------------------------- combat API

  public tryPistol(direction: THREE.Vector3): boolean {
    if (this.hp <= 0 || this.attackPhase !== 'IDLE' || this.attackCooldown > 0 || this.pistolCooldown > 0) {
      return false;
    }
    this.attackDir.copy(direction).normalize();
    this.activeAttack = 'pistol';
    this.attackGear = this.gear;
    this.attackPhase = 'EXTEND';
    this.attackTimer = 0;
    this.attackLength = 0.6;
    this.attackId += 1;
    this.facingYaw = Math.atan2(this.attackDir.x, this.attackDir.z);
    this.callbacks.onAttackStart?.('pistol');
    return true;
  }

  public tryGatling(direction: THREE.Vector3): boolean {
    if (this.hp <= 0 || this.attackPhase !== 'IDLE' || this.attackCooldown > 0 || this.gatlingCooldown > 0) {
      return false;
    }
    if (this.stamina < 16) return false;
    this.stamina = Math.max(0, this.stamina - 16);
    this.attackDir.copy(direction).normalize();
    this.activeAttack = 'gatling';
    this.attackGear = this.gear;
    this.attackPhase = 'HOLD';
    this.attackTimer = 0;
    this.gatlingTickTimer = 0;
    this.attackId += 1;
    this.facingYaw = Math.atan2(this.attackDir.x, this.attackDir.z);
    this.callbacks.onAttackStart?.('gatling');
    return true;
  }

  public tryBazooka(direction: THREE.Vector3): boolean {
    if (this.hp <= 0 || this.attackPhase !== 'IDLE' || this.attackCooldown > 0 || this.bazookaCooldown > 0) {
      return false;
    }
    if (this.stamina < 24) return false;
    this.stamina = Math.max(0, this.stamina - 24);
    this.attackDir.copy(direction).normalize();
    this.activeAttack = 'bazooka';
    this.attackGear = this.gear;
    this.attackPhase = 'CHARGE';
    this.attackTimer = 0;
    this.attackLength = 0.6;
    this.attackId += 1;
    this.facingYaw = Math.atan2(this.attackDir.x, this.attackDir.z);
    this.callbacks.onAttackStart?.('bazooka');
    return true;
  }

  public setMaxUnlockedGear(max: GearLevel): void {
    this.maxUnlockedGear = max;
    if (max < 5) this.gear5Awakened = false;
    if (this.gear > max) {
      this.gear = 1;
      this.gear4Timer = 0;
      this.gear5Timer = 0;
      this.callbacks.onGearChange?.(1, this.gear4Stance);
    }
  }

  public isGearUnlocked(level: GearLevel): boolean {
    return level <= this.maxUnlockedGear;
  }

  /** True when Gear 5 came from the final-boss awakening instead of the LV 8 unlock. */
  public get isAwakenedGear5(): boolean {
    return this.gear5Awakened && this.powerLevel < 8;
  }

  public get gear5Duration(): number {
    return GEAR5_DURATION;
  }

  public get gear5DamageMult(): number {
    return 1.45;
  }

  public get isTarnished(): boolean {
    return this.tarnishedTimer > 0;
  }

  public get hurtFlashRatio(): number {
    return Math.min(1, this.hurtFlash / 0.2);
  }

  public get weavesProjectiles(): boolean {
    return this.gear === 4 && this.gear4Stance === 'snake' && this.gear4Timer > 0;
  }

  public applyPowerLevel(level: number, healUp = false): void {
    const prevMax = this.maxHp;
    this.powerLevel = Math.max(1, level);
    this.maxHp = 100 + (this.powerLevel - 1) * 12;
    this.damageMult = 1 + (this.powerLevel - 1) * 0.06;
    if (healUp && this.maxHp > prevMax) {
      this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - prevMax));
    }
    this.hp = Math.min(this.hp, this.maxHp);
  }

  public toggleArmament(): boolean {
    this.armamentActive = !this.armamentActive;
    return this.armamentActive;
  }

  /** Cycle Gear 4 stances: Bounce -> Snake -> Tank -> Bounce. */
  public cycleGear4Stance(): boolean {
    if (this.hp <= 0 || this.gear !== 4) return false;
    const idx = GEAR4_ORDER.indexOf(this.gear4Stance);
    this.gear4Stance = GEAR4_ORDER[(idx + 1) % GEAR4_ORDER.length];
    this.gearSwitchTimer = 0.25;
    this.callbacks.onGearChange?.(4, this.gear4Stance);
    return true;
  }

  public setGear(next: GearLevel): boolean {
    if (this.hp <= 0) return false;
    if (next > this.maxUnlockedGear) return false;

    // Re-pressing 4 while in Gear 4 cycles the active stance (G does this directly).
    if (next === 4 && this.gear === 4) {
      return this.cycleGear4Stance();
    }

    if (next === this.gear) return false;

    // Seastone locks Gears 2-5 (Gear 1 is always available).
    if (next !== 1 && this.seastoneLockTimer > 0) return false;
    // Shrunken legs, Tarnished lockout, and Gear 5 exhaustion block Gear swaps.
    if (this.gear3WeakTimer > 0) return false;
    if (next !== 1 && (this.tarnishedTimer > 0 || this.gear5ExhaustTimer > 0)) return false;

    if (next === 2 && this.stamina < 15) return false;
    if (next === 3 && this.stamina < 22) return false;
    if (next === 4 && this.stamina < 35) return false;
    if (next === 5 && this.stamina < 40) return false;

    this.gear = next;
    this.gearSwitchTimer = 0.25;
    if (next === 3) {
      this.gear3Timer = GEAR3_DURATION;
      this.gear4Timer = 0;
      this.gear5Timer = 0;
    } else if (next === 4) {
      this.gear4Timer = GEAR4_DURATION;
      this.gear3Timer = 0;
      this.gear5Timer = 0;
      this.gear4Stance = 'bounce';
    } else if (next === 5) {
      this.gear5Timer = this.gear5Duration;
      this.gear3Timer = 0;
      this.gear4Timer = 0;
    } else {
      this.gear3Timer = 0;
      this.gear4Timer = 0;
      this.gear5Timer = 0;
    }
    this.callbacks.onGearChange?.(this.gear, this.gear4Stance);
    return true;
  }

  public tryBalloon(): boolean {
    if (this.hp <= 0 || this.balloonCooldown > 0 || this.balloonTimer > 0) return false;
    if (this.stamina < 12) return false;
    this.stamina = Math.max(0, this.stamina - 12);
    this.balloonTimer = 0.72;
    this.balloonCooldown = this.balloonMaxCooldown;
    this.invulnTimer = Math.max(this.invulnTimer, 0.72);
    this.callbacks.onBalloon?.();
    return true;
  }

  // DECISION: Seastone locks Gears 2-5 for 4 s without stamina drain and never blocks Haki/Armament.
  /** Seastone cuffs lock Gears 2-5 for 4 s. No stamina drain; Haki is never blocked. */
  public applySeastoneHit(duration = 4.0): void {
    this.seastoneLockTimer = Math.max(this.seastoneLockTimer, duration);
    if (this.gear !== 1) {
      this.gear = 1;
      this.gear3Timer = 0;
      this.gear4Timer = 0;
      this.gear5Timer = 0;
      this.callbacks.onGearChange?.(1, this.gear4Stance);
    }
  }

  public grantPerfectDodge(): void {
    this.stamina = Math.min(this.maxStamina, this.stamina + 24);
    this.haki = Math.min(this.maxHaki, this.haki + 22);
    this.perfectDodgeBuffTimer = 2.6;
    this.perfectDodgeRecentTimer = 2.0;
    this.invulnTimer = Math.max(this.invulnTimer, 0.55);
  }

  /** Fixed-point grab-and-pull; never homing. */
  public tryRocket(target: THREE.Vector3): boolean {
    if (this.hp <= 0 || this.rocketCooldown > 0 || this.rocketTimer > 0) return false;
    if (this.stamina < 14) return false;
    this.stamina = Math.max(0, this.stamina - 14);
    this.rocketTarget.copy(target);
    this.rocketTimer = 0.28;
    this.rocketCooldown = 0.9;
    this.invulnTimer = Math.max(this.invulnTimer, 0.25);
    this.facingYaw = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    this.callbacks.onRocket?.();
    return true;
  }

  public tryDash(moveDir: THREE.Vector3): boolean {
    if (this.hp <= 0 || this.dashCooldown > 0 || this.dashTimer > 0) return false;
    if (this.stamina < 18) return false;
    this.stamina = Math.max(0, this.stamina - 18);
    this.dashTimer = 0.18;
    this.dashCooldown = this.gear === 2 ? 0.36 : 0.52;
    this.invulnTimer = Math.max(this.invulnTimer, this.gear === 4 ? 0.34 : 0.28);
    if (moveDir.lengthSq() > 0.01) {
      this.dashDir.copy(moveDir).normalize();
    } else {
      this.dashDir.set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw));
    }
    this.facingYaw = Math.atan2(this.dashDir.x, this.dashDir.z);
    this.callbacks.onDash?.();
    return true;
  }

  /** Gear 4 Bounce ricochet off an enemy (one bounce per second). */
  public bounceOff(origin: THREE.Vector3): void {
    if (this.gear !== 4 || this.gear4Stance !== 'bounce' || this.gear4Timer <= 0 || this.bounceCooldown > 0) {
      return;
    }
    let nx = this.position.x - origin.x;
    let nz = this.position.z - origin.z;
    const len = Math.hypot(nx, nz);
    if (len < 0.01) {
      nx = -Math.sin(this.facingYaw);
      nz = -Math.cos(this.facingYaw);
    } else {
      nx /= len;
      nz /= len;
    }
    this.bounceCooldown = 1;
    this.bounceCount += 1;
    this.dashDir.set(nx, 0, nz);
    this.dashTimer = 0.16;
    this.dashCooldown = 0.3;
    this.invulnTimer = Math.max(this.invulnTimer, 0.25);
    this.velocity.x = nx * 22;
    this.velocity.z = nz * 22;
    this.facingYaw = Math.atan2(nx, nz);
    this.callbacks.onBounce?.(this.position);
  }

  public heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  public startEating(duration = 0.7): void {
    this.eatTimer = Math.max(this.eatTimer, duration);
    this.callbacks.onEat?.(this.position);
  }

  // DECISION: rubber resistances: blunt/bullet x0.75; blade/seastone/water/wind x1.0.
  /**
   * Rubber body resistances: blunt and bullet hits deal 75% damage.
   * Blades, Seastone, and elemental water/wind/lightning use the caller's value.
   */
  public takeDamage(amount: number, knockDir: THREE.Vector3, damageType: 'blunt' | 'blade' | 'bullet' | 'seastone' | 'water' | 'wind' = 'blunt'): boolean {
    this.lastDamageTaken = 0;
    if (this.invulnTimer > 0 || this.hp <= 0) return false;
    let mult = 1.0;
    if (damageType === 'blunt' || damageType === 'bullet') mult *= 0.75;
    if (this.gear === 4 && this.gear4Timer > 0) {
      if (this.gear4Stance === 'tank') {
        mult *= 0.5;
        this.counterBuffTimer = 1.5;
      } else if (this.gear4Stance === 'bounce') {
        mult *= 0.85;
      } else if (this.gear4Stance === 'snake') {
        mult *= 0.9;
      }
    }
    const before = this.hp;
    this.hp = Math.max(0, before - Math.round(amount * mult));
    this.lastDamageTaken = before - this.hp;
    this.hurtFlash = 0.2;
    this.invulnTimer = 0.38;
    const kbMult = this.gear === 4 && this.gear4Stance === 'tank' ? 0.3 : this.gear === 4 && this.gear4Stance === 'bounce' ? 0.7 : 1.0;
    this.velocity.x += knockDir.x * 7.5 * kbMult;
    this.velocity.z += knockDir.z * 7.5 * kbMult;
    this.velocity.y = Math.max(this.velocity.y, 4.2 * kbMult);
    return true;
  }

  public gainHaki(amount: number): void {
    this.haki = Math.min(this.maxHaki, this.haki + amount);
  }

  public reset(spawn: { x: number; y: number; z: number }): void {
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.velocity.set(0, 0, 0);
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.haki = 0;
    this.gear = 1;
    this.gear4Stance = 'bounce';
    this.gear4Timer = 0;
    this.gear5Timer = 0;
    this.gear5Awakened = false;
    this.gear3Timer = 0;
    this.gear3WeakTimer = 0;
    this.bounceCooldown = 0;
    this.tarnishedTimer = 0;
    this.gear5ExhaustTimer = 0;
    this.armamentActive = false;
    this.gearSwitchTimer = 0;
    this.rocketTimer = 0;
    this.rocketCooldown = 0;
    this.balloonTimer = 0;
    this.balloonCooldown = 0;
    this.seastoneLockTimer = 0;
    this.perfectDodgeBuffTimer = 0;
    this.perfectDodgeRecentTimer = 0;
    this.eatTimer = 0;
    this.counterBuffTimer = 0;
    this.airStretchTimer = 0;
    this.landSquashTimer = 0;
    this.trailTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.facingYaw = Math.PI;
    this.bounceCount = 0;
    this.gear5BounceCount = 0;
    this.visual.scale.setScalar(1);
    this.visual.position.set(0, 0, 0);
    this.visual.rotation.set(0, this.facingYaw, 0);
    this.activeAttack = null;
    this.attackPhase = 'IDLE';
    this.attackGear = 1;
    this.attackCooldown = 0;
    this.pistolCooldown = 0;
    this.gatlingCooldown = 0;
    this.bazookaCooldown = 0;
    this.hakiCooldown = 0;
    this.hideAttackVisuals();
    this.hurtFlash = 0;
    this.invulnTimer = 0;
    this.root.position.copy(this.position);
  }

  // ------------------------------------------------------------ reach helpers

  private pistolReach(): number {
    if (this.gear === 5) return 11.0;
    if (this.gear === 4) return this.gear4Stance === 'snake' ? 12.2 : this.gear4Stance === 'bounce' ? 8.2 : 7.8;
    if (this.gear === 3) return 8.4;
    if (this.gear === 2) return 9.3; // Jet Pistol
    return 7.4;
  }

  private gatlingReach(): number {
    if (this.gear === 5) return 8.2;
    if (this.gear === 4) return this.gear4Stance === 'snake' ? 8.6 : this.gear4Stance === 'bounce' ? 6.4 : 6.0;
    if (this.gear === 3) return 6.6;
    if (this.gear === 2) return 6.9; // Jet Gatling
    return 5.4;
  }

  private bazookaReach(): number {
    if (this.gear === 5) return 9.6;
    if (this.gear === 4) return this.gear4Stance === 'snake' ? 9.8 : this.gear4Stance === 'bounce' ? 7.2 : 7.0;
    if (this.gear === 3) return 7.4;
    if (this.gear === 2) return 7.4;
    return 6.2;
  }

  public getActiveAttackHit(): ActiveAttackHit | null {
    if (!this.activeAttack) return null;

    const supportMult =
      (this.perfectDodgeBuffTimer > 0 ? 1.35 : 1.0) *
      (this.counterBuffTimer > 0 ? 1.5 : 1.0) *
      (this.armamentActive ? 1.25 : 1.0);
    const gearDmgMult =
      this.gear === 5
        ? this.gear5DamageMult
        : this.gear === 4
          ? this.gear4Stance === 'bounce'
            ? 1.28
            : this.gear4Stance === 'snake'
              ? 1.2
              : 1.15
          : this.gear === 3
            ? 1.35
            : this.gear === 2
              ? 0.9
              : 1.0;
    const gearRadMult =
      this.gear === 5
        ? 1.5
        : this.gear === 3
          ? 1.7
          : this.gear === 4
            ? this.gear4Stance === 'snake'
              ? 1.55
              : this.gear4Stance === 'bounce'
                ? 1.3
                : 1.35
            : 1.0;
    const gearBreak = this.attackGear >= 3;
    const isGear5 = this.attackGear === 5;

    if (this.activeAttack === 'pistol' && (this.attackPhase === 'EXTEND' || this.attackPhase === 'HOLD')) {
      return {
        kind: 'pistol',
        start: this.attackOrigin,
        tip: this.attackTip,
        radius: 0.48 * gearRadMult,
        damage: Math.round(20 * gearDmgMult * supportMult * this.damageMult),
        knockback:
          this.gear === 5
            ? 18
            : this.gear === 4
              ? this.gear4Stance === 'bounce'
                ? 16
                : this.gear4Stance === 'snake'
                  ? 10
                  : 12
              : this.gear === 3
                ? 15
                : 10.5,
        breaksShield: gearBreak,
        isGear5,
        gear: this.gear,
        hitStop: this.gear === 3 || this.gear === 5 ? 0.08 : 0.05,
        attackId: this.attackId,
      };
    }

    if (this.activeAttack === 'gatling' && this.attackPhase === 'HOLD') {
      return {
        kind: 'gatling',
        start: this.attackOrigin,
        tip: this.attackTip,
        radius: 1.1 * (this.gear === 3 ? 1.25 : this.gear === 5 ? 1.2 : 1),
        damage: Math.round(9 * gearDmgMult * supportMult * this.damageMult),
        knockback: this.gear === 4 ? (this.gear4Stance === 'bounce' ? 8 : 6) : this.gear === 5 ? 8 : 4.8,
        breaksShield: gearBreak,
        isGear5,
        gear: this.gear,
        hitStop: 0.02,
        attackId: this.attackId,
      };
    }

    if (this.activeAttack === 'bazooka' && (this.attackPhase === 'EXTEND' || this.attackPhase === 'HOLD')) {
      const giantSmash = this.attackGear === 3;
      return {
        kind: 'bazooka',
        start: this.attackOrigin,
        tip: this.attackTip,
        radius: giantSmash ? 1.9 : 0.85 * gearRadMult,
        // Giant Smash: 3x damage; inflated fist, wide shockwave, instantly breaks shields.
        damage: Math.round((giantSmash ? 38 * 3 : 38) * (giantSmash ? 1 : gearDmgMult) * supportMult * this.damageMult),
        knockback: giantSmash
          ? 26
          : this.gear === 5
            ? 24
            : this.gear === 4
              ? this.gear4Stance === 'bounce'
                ? 23
                : 17
              : 18,
        breaksShield: true,
        isGear5,
        gear: this.gear,
        hitStop: giantSmash ? 0.16 : this.gear === 5 ? 0.11 : 0.09,
        attackId: this.attackId,
      };
    }

    return null;
  }

  // ---------------------------------------------------------------- main update

  public update(
    dt: number,
    moveInput: THREE.Vector3,
    jumpPressed: boolean,
    obstacles: ObstacleDef[],
    arenaRadius: number,
    floorY: number,
    lockTargetPos: THREE.Vector3 | null,
    sinking = false,
  ): void {
    this.idleClock += dt;
    if (this.gear3WeakTimer > 0) this.gear3WeakTimer = Math.max(0, this.gear3WeakTimer - dt);
    if (this.tarnishedTimer > 0) this.tarnishedTimer = Math.max(0, this.tarnishedTimer - dt);
    if (this.gear5ExhaustTimer > 0) this.gear5ExhaustTimer = Math.max(0, this.gear5ExhaustTimer - dt);
    if (this.gearSwitchTimer > 0) this.gearSwitchTimer = Math.max(0, this.gearSwitchTimer - dt);
    if (this.counterBuffTimer > 0) this.counterBuffTimer = Math.max(0, this.counterBuffTimer - dt);
    if (this.eatTimer > 0) this.eatTimer = Math.max(0, this.eatTimer - dt);
    if (this.airStretchTimer > 0) this.airStretchTimer = Math.max(0, this.airStretchTimer - dt);
    if (this.landSquashTimer > 0) this.landSquashTimer = Math.max(0, this.landSquashTimer - dt);

    // Gear stamina drain / timers
    if (this.gear === 2) {
      this.stamina = Math.max(0, this.stamina - 6 * dt);
      if (this.stamina <= 0.1) {
        this.gear = 1;
        this.callbacks.onGearChange?.(1, this.gear4Stance);
      }
    } else if (this.gear === 3) {
      // DECISION: Gear 3 is a timed form: 8 s max, 4 stamina/s drain; expiry reverts to Gear 1 without the shrunken-legs penalty (only Giant Smash causes that).
      this.gear3Timer = Math.max(0, this.gear3Timer - dt);
      this.stamina = Math.max(0, this.stamina - 4 * dt);
      if (this.gear3Timer <= 0 || this.stamina <= 0.1) {
        this.gear = 1;
        this.gear3Timer = 0;
        this.callbacks.onGearChange?.(1, this.gear4Stance);
      }
    } else if (this.gear === 4) {
      this.gear4Timer = Math.max(0, this.gear4Timer - dt);
      this.stamina = Math.max(0, this.stamina - 6.5 * dt);
      if (this.gear4Timer <= 0 || this.stamina <= 0.1) {
        this.gear = 1;
        this.gear4Timer = 0;
        this.tarnishedTimer = TARNISHED_DURATION;
        this.callbacks.onGearChange?.(1, this.gear4Stance);
      }
    } else if (this.gear === 5) {
      // DECISION: v3 balance fix. Gear 5 drains 4 stamina/s (was 5/s). With 5/s a full 100 stamina bar
      // ran dry at 20 s, so the 25 s cap could never be reached; 4/s lets a full bar last the full 25 s.
      this.gear5Timer = Math.max(0, this.gear5Timer - dt);
      this.stamina = Math.max(0, this.stamina - 4 * dt);
      if (this.gear5Timer <= 0 || this.stamina <= 0.1) {
        this.gear = 1;
        this.gear5Timer = 0;
        this.gear5ExhaustTimer = GEAR5_EXHAUSTION_DURATION;
        this.callbacks.onGearChange?.(1, this.gear4Stance);
      }
    } else {
      // Stamina regenerates only once the Gear 3 shrunken-legs penalty has ended.
      if (this.gear3WeakTimer <= 0) {
        const regen = this.tarnishedTimer > 0 ? 5 : 16;
        this.stamina = Math.min(this.maxStamina, this.stamina + regen * dt);
      }
    }

    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (this.rocketCooldown > 0) this.rocketCooldown -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.pistolCooldown > 0) this.pistolCooldown = Math.max(0, this.pistolCooldown - dt);
    if (this.gatlingCooldown > 0) this.gatlingCooldown = Math.max(0, this.gatlingCooldown - dt);
    if (this.bazookaCooldown > 0) this.bazookaCooldown = Math.max(0, this.bazookaCooldown - dt);
    if (this.hakiCooldown > 0) this.hakiCooldown = Math.max(0, this.hakiCooldown - dt);
    if (this.balloonTimer > 0) this.balloonTimer = Math.max(0, this.balloonTimer - dt);
    if (this.balloonCooldown > 0) this.balloonCooldown = Math.max(0, this.balloonCooldown - dt);
    if (this.bounceCooldown > 0) this.bounceCooldown = Math.max(0, this.bounceCooldown - dt);
    if (this.seastoneLockTimer > 0) this.seastoneLockTimer = Math.max(0, this.seastoneLockTimer - dt);
    if (this.perfectDodgeBuffTimer > 0) this.perfectDodgeBuffTimer = Math.max(0, this.perfectDodgeBuffTimer - dt);
    if (this.perfectDodgeRecentTimer > 0) this.perfectDodgeRecentTimer = Math.max(0, this.perfectDodgeRecentTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt);

    // Defeat fall: dramatic collapse instead of standing idle.
    if (this.hp <= 0) {
      this.velocity.x *= 0.9;
      this.velocity.z *= 0.9;
      this.velocity.y -= 28 * dt;
      this.position.addScaledVector(this.velocity, dt);
      const groundY = resolveEntityObstacles(this.position, this.radius, obstacles, floorY);
      clampToArena(this.position, this.radius, arenaRadius);
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocity.set(0, 0, 0);
      }
      this.visual.rotation.x = THREE.MathUtils.lerp(this.visual.rotation.x, -1.35, Math.min(1, 7 * dt));
      this.root.position.copy(this.position);
      this.hideAttackVisuals();
      return;
    }

    // Movement scaled by Gear, penalties, and eating
    const gearSpeedMult =
      this.gear3WeakTimer > 0
        ? 0.6
        : this.gear === 5
          ? 1.6
          : this.gear === 2
            ? 1.5
            : this.gear === 4
              ? this.gear4Stance === 'bounce'
                ? 1.38
                : this.gear4Stance === 'snake'
                  ? 1.55
                  : 0.9
              : this.gear === 3
                ? 0.85
                : 1.0;
    const statusMult =
      (this.gear5ExhaustTimer > 0 ? 0.65 : 1.0) *
      (this.eatTimer > 0 ? 0.65 : 1.0) *
      (this.tarnishedTimer > 0 ? 0.92 : 1.0);
    const moveSpeed = 8.4 * gearSpeedMult * statusMult;
    const attackSpeedMult =
      this.attackPhase === 'IDLE' ? 1 : this.activeAttack === 'gatling' ? 0.35 : 0.25;

    if (this.rocketTimer > 0) {
      this.rocketTimer = Math.max(0, this.rocketTimer - dt);
      const dx = this.rocketTarget.x - this.position.x;
      const dy = this.rocketTarget.y - this.position.y;
      const dz = this.rocketTarget.z - this.position.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      const pullSpeed = 28;
      this.velocity.x = (dx / dist) * pullSpeed;
      this.velocity.z = (dz / dist) * pullSpeed;
      this.velocity.y = Math.max(3.5, (dy / dist) * pullSpeed * 0.6);
      this.facingYaw = Math.atan2(dx, dz);
      this.attackOrigin.set(this.position.x, this.position.y + 1.2, this.position.z);
      this.attackTip.copy(this.rocketTarget);
      this.rightArm.visible = false;
      this.stretchArmR.visible = true;
      this.stretchFistR.visible = true;
      this.placeStretchLimb(this.stretchArmR, this.stretchFistR, this.attackOrigin, this.attackTip, 1.0);
      if (this.rocketTimer === 0 || dist < 1.8) {
        this.rocketTimer = 0;
        if (this.attackPhase === 'IDLE') this.hideAttackVisuals();
      }
    } else if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const dashSpeed =
        this.gear === 2
          ? 25.4 // 1.3x dash distance
          : this.gear === 5
            ? 26
            : this.gear === 4 && this.gear4Stance === 'snake'
              ? 26
              : this.gear === 4 && this.gear4Stance === 'bounce'
                ? 24
                : 19.5;
      this.velocity.x = this.dashDir.x * dashSpeed;
      this.velocity.z = this.dashDir.z * dashSpeed;
    } else {
      const targetVx = moveInput.x * moveSpeed * attackSpeedMult;
      const targetVz = moveInput.z * moveSpeed * attackSpeedMult;
      const accel = this.grounded ? 14 : 6.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, Math.min(1, accel * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, Math.min(1, accel * dt));
    }

    // Jump & gravity: shrunken legs (Gear 3 penalty) cannot jump.
    const canJump = this.gear3WeakTimer <= 0;
    if (jumpPressed && this.grounded && canJump) {
      this.velocity.y =
        this.gear === 5
          ? 15.2
          : this.gear === 4 && this.gear4Stance === 'bounce'
            ? 14.2
            : this.gear === 4 && this.gear4Stance === 'snake'
              ? 13.2
              : 11.4;
      this.grounded = false;
      this.airStretchTimer = 0.2;
      this.callbacks.onJump?.(this.position);
    }
    this.velocity.y -= 28 * dt;

    if (sinking) {
      this.dashTimer = 0;
      this.rocketTimer = 0;
      if (this.attackPhase !== 'IDLE') {
        this.activeAttack = null;
        this.attackPhase = 'IDLE';
        this.hideAttackVisuals();
      }
      this.root.position.copy(this.position);
      this.visual.rotation.y = this.facingYaw;
      return;
    }

    const wasGrounded = this.grounded;
    const prevX = this.position.x;
    const prevZ = this.position.z;
    const stepX = this.velocity.x * dt;
    const stepZ = this.velocity.z * dt;
    this.position.addScaledVector(this.velocity, dt);

    const groundY = resolveEntityObstacles(
      this.position,
      this.radius,
      obstacles,
      floorY,
      this.velocity.y,
      this.height,
    );
    clampToArena(this.position, this.radius, arenaRadius);

    // DECISION: Gear 4 Bounce ricochet — hitting a wall, pillar, or arena edge while dashing or attacking reflects velocity once per second with a small boost.
    if (
      this.gear === 4 &&
      this.gear4Stance === 'bounce' &&
      this.gear4Timer > 0 &&
      this.bounceCooldown <= 0 &&
      (this.dashTimer > 0 || this.activeAttack !== null)
    ) {
      const pushX = this.position.x - (prevX + stepX);
      const pushZ = this.position.z - (prevZ + stepZ);
      const pushLen = Math.hypot(pushX, pushZ);
      if (pushLen > 0.002) {
        const nX = -pushX / pushLen;
        const nZ = -pushZ / pushLen;
        let dx = this.dashTimer > 0 ? this.dashDir.x : this.velocity.x;
        let dz = this.dashTimer > 0 ? this.dashDir.z : this.velocity.z;
        const dot = dx * nX + dz * nZ;
        dx -= 2 * dot * nX;
        dz -= 2 * dot * nZ;
        const dLen = Math.hypot(dx, dz) || 1;
        dx /= dLen;
        dz /= dLen;
        this.bounceCooldown = 1;
        this.bounceCount += 1;
        this.invulnTimer = Math.max(this.invulnTimer, 0.2);
        this.facingYaw = Math.atan2(dx, dz);
        if (this.dashTimer > 0) {
          this.dashDir.set(dx, 0, dz);
          this.dashTimer = 0.14;
          this.dashCooldown = 0.3;
        } else {
          this.velocity.x = dx * 12;
          this.velocity.z = dz * 12;
        }
        this.callbacks.onBounce?.(this.position);
      }
    }

    let landed = false;
    if (this.position.y <= groundY) {
      const impactVy = this.velocity.y;
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
      landed = !wasGrounded;
      // DECISION: Gear 5 cartoon landing — a fast fall bounces once like a rubber ball and squashes on impact.
      if (landed && this.gear === 5 && impactVy < -8.5) {
        this.velocity.y = 7.5;
        this.grounded = false;
        this.gear5BounceCount += 1;
      }
    } else {
      this.grounded = false;
    }
    if (landed) {
      this.landSquashTimer = 0.3;
      this.callbacks.onLand?.(this.position);
    }

    // Facing rotation
    if (this.attackPhase === 'IDLE') {
      if (moveInput.lengthSq() > 0.04) {
        const targetYaw = Math.atan2(moveInput.x, moveInput.z);
        this.facingYaw = lerpAngle(this.facingYaw, targetYaw, Math.min(1, 14 * dt));
      } else if (lockTargetPos) {
        const targetYaw = Math.atan2(lockTargetPos.x - this.position.x, lockTargetPos.z - this.position.z);
        this.facingYaw = lerpAngle(this.facingYaw, targetYaw, Math.min(1, 10 * dt));
      }
    }

    this.root.position.copy(this.position);
    this.visual.rotation.y = this.facingYaw;

    // Gear 2 leg steam / Gear 5 cloud trail / Tarnished steam
    if (this.gear === 2 || this.gear === 5 || this.tarnishedTimer > 0) {
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = this.gear === 5 ? 0.12 : 0.17;
        this.callbacks.onTrail?.(this.gear === 5 ? 'cloud' : 'steam', this.position);
      }
    } else {
      this.trailTimer = 0;
    }

    // Procedural walk / idle breathing / run lean
    const speedXZ = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded && speedXZ > 0.6) {
      this.bobTime += dt * speedXZ * 1.45;
      const swing = Math.sin(this.bobTime) * 0.6;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      if (this.attackPhase === 'IDLE') {
        this.leftArm.rotation.x = -swing * 0.85;
        this.rightArm.rotation.x = swing * 0.85;
      }
      this.visual.position.y = Math.abs(Math.sin(this.bobTime)) * 0.09;
      if (this.attackPhase === 'IDLE' && this.rocketTimer <= 0) {
        this.visual.rotation.x = THREE.MathUtils.lerp(this.visual.rotation.x, 0.1, Math.min(1, 8 * dt));
      }
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
      if (this.attackPhase === 'IDLE') {
        this.leftArm.rotation.x *= 0.85;
        this.rightArm.rotation.x *= 0.85;
      }
      // Idle breathing
      const breathe = Math.sin(this.idleClock * 2.1) * 0.022;
      this.visual.position.y = THREE.MathUtils.lerp(this.visual.position.y, breathe, Math.min(1, 8 * dt));
      if (this.attackPhase === 'IDLE' && this.rocketTimer <= 0) {
        this.visual.rotation.x = THREE.MathUtils.lerp(this.visual.rotation.x, 0, Math.min(1, 8 * dt));
      }
    }

    // Hat sway + eating/attack arm poses
    this.hatGroup.rotation.z = Math.sin(this.idleClock * 2.2) * 0.035 + (speedXZ > 0.6 ? Math.sin(this.bobTime) * 0.045 : 0);
    this.hatGroup.position.y = Math.sin(this.idleClock * 2.1) * 0.012;
    if (this.eatTimer > 0 && this.attackPhase === 'IDLE') {
      const chew = Math.sin(this.idleClock * 22) * 0.18;
      this.leftArm.rotation.x = -1.4 + chew;
      this.rightArm.rotation.x = -1.4 - chew;
    }

    // Hurt flinch
    if (this.hurtFlash > 0 && this.attackPhase === 'IDLE') {
      this.visual.rotation.x = -0.28 * (this.hurtFlash / 0.2);
    }

    // Body scale: Balloon puff, shrunken legs, Gear forms, squash & stretch
    const targetScale =
      this.balloonTimer > 0
        ? 1.52
        : this.gear3WeakTimer > 0
          ? 0.72
          : this.gear === 5
            ? 1.15 + Math.sin(this.idleClock * 12) * 0.06
            : this.gear === 4
              ? this.gear4Stance === 'tank'
                ? 1.28
                : this.gear4Stance === 'snake'
                  ? 1.14
                  : 1.2
              : 1.0;
    const baseNext = THREE.MathUtils.lerp(this.visual.scale.x, targetScale, Math.min(1, 10 * dt));
    const squash = this.landSquashTimer > 0 ? Math.sin((this.landSquashTimer / 0.22) * Math.PI) : 0;
    const stretch = this.airStretchTimer > 0 ? Math.sin((this.airStretchTimer / 0.2) * Math.PI) : 0;
    // Gear swap 0.25 s beat: quick inflate then settle.
    const swapBeat = this.gearSwitchTimer > 0 ? Math.sin((this.gearSwitchTimer / 0.25) * Math.PI) * 0.12 : 0;
    const sx = baseNext * (1 + squash * 0.18 - stretch * 0.06 + swapBeat);
    const sy = baseNext * (1 - squash * 0.22 + stretch * 0.16 + swapBeat * 0.5);
    this.visual.scale.set(sx, sy, sx);
    this.visual.rotation.z = this.gear === 5 ? Math.sin(this.idleClock * 9) * 0.035 : 0;

    // Shrunken legs scale during Gear 3 penalty
    if (this.gear3WeakTimer > 0) {
      this.leftLeg.scale.y = 0.55;
      this.rightLeg.scale.y = 0.55;
    } else {
      this.leftLeg.scale.y = 1;
      this.rightLeg.scale.y = 1;
    }

    this.gear5Hair.visible = this.gear === 5;

    // Tint by hurt / Armament / Tarnished / Gear form
    this.skinMat.color.set('#f3c397');
    if (this.hurtFlash > 0) {
      this.vestMat.emissive.set('#ff6b6b');
      this.vestMat.emissiveIntensity = 0.7;
      this.skinMat.emissive.set('#000000');
      this.skinMat.emissiveIntensity = 0;
    } else if (this.armamentActive || this.tarnishedTimer > 0) {
      // Black Armament hardening on limbs (also the Tarnished lockout look)
      this.skinMat.color.set('#1e293b');
      this.skinMat.emissive.set('#0b1220');
      this.skinMat.emissiveIntensity = 0.55;
      this.vestMat.emissive.set('#000000');
      this.vestMat.emissiveIntensity = 0;
    } else if (this.activeAttack === 'bazooka' && this.attackPhase === 'CHARGE') {
      this.vestMat.emissive.set('#facc15');
      this.vestMat.emissiveIntensity = 0.35;
      this.skinMat.emissive.set('#000000');
      this.skinMat.emissiveIntensity = 0;
    } else if (this.gear === 2) {
      this.skinMat.emissive.set('#f472b6');
      this.skinMat.emissiveIntensity = 0.35;
      this.vestMat.emissive.set('#fb7185');
      this.vestMat.emissiveIntensity = 0.2;
    } else if (this.gear === 4) {
      this.skinMat.emissive.set(
        this.gear4Stance === 'tank' ? '#334155' : this.gear4Stance === 'snake' ? '#6d28d9' : '#7f1d1d',
      );
      this.skinMat.emissiveIntensity = 0.45;
      this.vestMat.emissive.set('#facc15');
      this.vestMat.emissiveIntensity = 0.18;
    } else if (this.gear === 5) {
      this.skinMat.emissive.set('#f8fafc');
      this.skinMat.emissiveIntensity = 0.65;
      this.vestMat.emissive.set('#e9d5ff');
      this.vestMat.emissiveIntensity = 0.6;
    } else if (this.gear3WeakTimer > 0) {
      this.skinMat.emissive.set('#94a3b8');
      this.skinMat.emissiveIntensity = 0.2;
      this.vestMat.emissive.set('#000000');
      this.vestMat.emissiveIntensity = 0;
    } else {
      this.skinMat.emissive.set('#000000');
      this.skinMat.emissiveIntensity = 0;
      this.vestMat.emissive.set('#000000');
      this.vestMat.emissiveIntensity = 0;
    }

    this.updateAttack(dt);
  }

  private hideAttackVisuals(): void {
    this.stretchArmR.visible = false;
    this.stretchFistR.visible = false;
    this.stretchArmL.visible = false;
    this.stretchFistL.visible = false;
    this.gatlingGroup.visible = false;
    this.chargeGlow.visible = false;
    this.rightArm.visible = true;
    this.leftArm.visible = true;
    this.visual.rotation.x = 0;
  }

  private updateAttack(dt: number): void {
    if (!this.activeAttack || this.attackPhase === 'IDLE') {
      if (this.rocketTimer <= 0) {
        this.hideAttackVisuals();
      }
      return;
    }

    this.attackTimer += dt;

    if (this.activeAttack === 'pistol') {
      this.updatePistol();
    } else if (this.activeAttack === 'gatling') {
      this.updateGatling(dt);
    } else if (this.activeAttack === 'bazooka') {
      this.updateBazooka();
    }
  }

  private updatePistol(): void {
    this.rightArm.visible = false;
    this.stretchArmR.visible = true;
    this.stretchFistR.visible = true;

    const extendDur = 0.085;
    const holdDur = 0.075;
    const retractDur = 0.13;
    const maxReach = this.pistolReach();

    if (this.attackPhase === 'EXTEND') {
      const t = Math.min(1, this.attackTimer / extendDur);
      // Overshoot stretch during extension
      this.attackLength = THREE.MathUtils.lerp(0.6, maxReach * 1.06, t * t);
      if (this.attackTimer >= extendDur) {
        this.attackPhase = 'HOLD';
        this.attackTimer = 0;
      }
    } else if (this.attackPhase === 'HOLD') {
      this.attackLength = maxReach;
      if (this.attackTimer >= holdDur) {
        this.attackPhase = 'RETRACT';
        this.attackTimer = 0;
      }
    } else if (this.attackPhase === 'RETRACT') {
      const t = Math.min(1, this.attackTimer / retractDur);
      // Retract wobble
      const wobble = Math.sin(t * Math.PI * 2) * 0.18 * (1 - t);
      this.attackLength = THREE.MathUtils.lerp(maxReach, 0.5, t) + wobble;
      if (this.attackTimer >= retractDur) {
        this.finishAttack(0.11);
        return;
      }
    }

    const rightX = Math.cos(this.facingYaw) * 0.42;
    const rightZ = -Math.sin(this.facingYaw) * 0.42;
    this.attackOrigin.set(this.position.x + rightX, this.position.y + 1.18, this.position.z + rightZ);
    this.attackTip.copy(this.attackOrigin).addScaledVector(this.attackDir, this.attackLength);

    const gearFistBoost = this.gear === 5 ? 2.15 : this.gear === 3 ? 2.2 : this.gear === 4 ? 1.5 : 1.0;
    const phaseBoost = this.attackPhase === 'HOLD' ? 1.28 : this.attackPhase === 'EXTEND' ? 1.05 : 1.0;
    this.placeStretchLimb(this.stretchArmR, this.stretchFistR, this.attackOrigin, this.attackTip, phaseBoost * gearFistBoost);
  }

  private updateGatling(dt: number): void {
    const duration = 0.62;
    const reach = this.gatlingReach();
    const tick = this.gear === 2 ? 0.07 : 0.12;

    this.leftArm.visible = false;
    this.rightArm.visible = false;
    this.gatlingGroup.visible = true;

    // Multi-hit ticks: faster 0.07 s ticks in Gear 2 Jet Gatling.
    this.gatlingTickTimer += dt;
    if (this.gatlingTickTimer >= tick) {
      this.gatlingTickTimer = 0;
      this.attackId += 1;
      this.callbacks.onGatlingTick?.();
    }

    this.attackOrigin.set(this.position.x, this.position.y + 1.15, this.position.z);
    this.attackTip.copy(this.attackOrigin).addScaledVector(this.attackDir, reach);

    const sideX = -this.attackDir.z;
    const sideZ = this.attackDir.x;
    for (let i = 0; i < this.gatlingFists.length; i++) {
      const f = this.gatlingFists[i];
      const dist = 1.4 + Math.random() * (reach - 1.2);
      const spread = (Math.random() - 0.5) * 1.9;
      const heightOff = (Math.random() - 0.5) * 0.85;
      f.position.set(
        this.attackOrigin.x + this.attackDir.x * dist + sideX * spread,
        this.attackOrigin.y + heightOff,
        this.attackOrigin.z + this.attackDir.z * dist + sideZ * spread,
      );
      f.scale.setScalar(0.85 + Math.random() * 0.65);
    }

    if (this.attackTimer >= duration) {
      this.finishAttack(0.24);
    }
  }

  private updateBazooka(): void {
    const isGiantSmash = this.attackGear === 3;
    // Giant Smash has a 0.7 s windup; normal Bazooka is 0.34 s.
    const chargeDur = isGiantSmash ? 0.7 : 0.34;
    const extendDur = isGiantSmash ? 0.11 : 0.085;
    const holdDur = isGiantSmash ? 0.16 : 0.11;
    const retractDur = isGiantSmash ? 0.22 : 0.18;
    const maxReach = this.bazookaReach();

    if (this.attackPhase === 'CHARGE') {
      // Pull arms back visibly
      this.leftArm.visible = true;
      this.rightArm.visible = true;
      this.leftArm.rotation.x = 1.35;
      this.rightArm.rotation.x = 1.35;
      this.visual.rotation.x = -0.2;
      this.chargeGlow.visible = true;
      const p = Math.min(1, this.attackTimer / chargeDur);
      this.chargeGlow.scale.setScalar(0.7 + p * (isGiantSmash ? 1.6 : 0.9));
      const glowMat = this.chargeGlow.material as THREE.MeshBasicMaterial;
      glowMat.color.set(isGiantSmash ? '#fb923c' : '#facc15');

      if (this.attackTimer >= chargeDur) {
        this.attackPhase = 'EXTEND';
        this.attackTimer = 0;
        this.chargeGlow.visible = false;
        this.visual.rotation.x = 0.16;
        this.callbacks.onBazookaLaunch?.();
      }
      return;
    }

    this.leftArm.visible = false;
    this.rightArm.visible = false;
    this.stretchArmR.visible = true;
    this.stretchFistR.visible = true;
    this.stretchArmL.visible = true;
    this.stretchFistL.visible = true;

    if (this.attackPhase === 'EXTEND') {
      const t = Math.min(1, this.attackTimer / extendDur);
      this.attackLength = THREE.MathUtils.lerp(0.7, maxReach * 1.05, t * t);
      if (this.attackTimer >= extendDur) {
        this.attackPhase = 'HOLD';
        this.attackTimer = 0;
      }
    } else if (this.attackPhase === 'HOLD') {
      this.attackLength = maxReach;
      if (this.attackTimer >= holdDur) {
        this.attackPhase = 'RETRACT';
        this.attackTimer = 0;
      }
    } else if (this.attackPhase === 'RETRACT') {
      const t = Math.min(1, this.attackTimer / retractDur);
      this.attackLength = THREE.MathUtils.lerp(maxReach, 0.5, t) + Math.sin(t * Math.PI * 2) * 0.2 * (1 - t);
      if (this.attackTimer >= retractDur) {
        this.finishAttack(isGiantSmash ? 0.36 : 0.32);
        return;
      }
    }

    const sideX = Math.cos(this.facingYaw) * 0.44;
    const sideZ = -Math.sin(this.facingYaw) * 0.44;
    this.attackOrigin.set(this.position.x + sideX, this.position.y + 1.18, this.position.z + sideZ);
    this.attackTip.copy(this.attackOrigin).addScaledVector(this.attackDir, this.attackLength);
    this.attackOriginL.set(this.position.x - sideX, this.position.y + 1.18, this.position.z - sideZ);
    this.attackTipL.copy(this.attackOriginL).addScaledVector(this.attackDir, this.attackLength);

    // Giant Smash: heavily inflated fist
    const fistScale = isGiantSmash
      ? this.attackPhase === 'HOLD'
        ? 2.75
        : 2.35
      : this.attackPhase === 'HOLD'
        ? 1.75
        : 1.45;
    this.placeStretchLimb(this.stretchArmR, this.stretchFistR, this.attackOrigin, this.attackTip, fistScale);
    this.placeStretchLimb(this.stretchArmL, this.stretchFistL, this.attackOriginL, this.attackTipL, fistScale);
  }

  private placeStretchLimb(
    arm: THREE.Mesh,
    fist: THREE.Mesh,
    origin: THREE.Vector3,
    tip: THREE.Vector3,
    fistScale: number,
  ): void {
    const length = Math.max(0.1, origin.distanceTo(tip));
    arm.position.copy(origin).lerp(tip, 0.5);
    arm.lookAt(tip);
    arm.scale.set(1, 1, length);
    fist.position.copy(tip);
    fist.scale.setScalar(fistScale);
  }

  private finishAttack(cooldown: number): void {
    const kind = this.activeAttack;
    const usedGiantSmash = this.attackGear === 3 && kind === 'bazooka';
    // Gear 2 attack rate x1.4 -> cooldown multiplier 1 / 1.4
    const speedCdMult = this.gear === 2 ? 0.714 : 1.0;

    if (kind === 'pistol') this.pistolCooldown = this.pistolMaxCooldown * speedCdMult;
    else if (kind === 'gatling') this.gatlingCooldown = this.gatlingMaxCooldown * speedCdMult;
    else if (kind === 'bazooka') this.bazookaCooldown = this.bazookaMaxCooldown * speedCdMult;

    this.activeAttack = null;
    this.attackPhase = 'IDLE';
    this.attackCooldown = Math.max(0.18, cooldown) * speedCdMult;
    this.hideAttackVisuals();
    if (usedGiantSmash) {
      // DECISION: only Giant Smash (Gear 3 bazooka) triggers the 4 s shrunken-legs penalty; other Gear 3 attacks keep the form.
      // 4 s shrunken-legs penalty after Giant Smash: slow, no jump, no gear swap, no stamina regen.
      this.gear = 1;
      this.gear3Timer = 0;
      this.gear3WeakTimer = GEAR3_SHRINK_DURATION;
      this.callbacks.onGearChange?.(1, this.gear4Stance);
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
