// Headless server-authoritative combat simulation.
// Runs inside a Cloudflare Durable Object; no Three.js rendering, pure math.
import * as THREE from 'three';
import { pointToSegmentDistanceSq } from '../systems/Collision';

export interface SimPlayer {
  id: string;
  name: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: number;
  hp: number;
  maxHp: number;
  gear: number;
  armamentActive: boolean;
  alive: boolean;
}

export interface SimPlayerState {
  id: string;
  name: string;
  position: { x: number; y: number; z: number };
  rotation: number;
  hp: number;
  maxHp: number;
  gear: number;
  alive: boolean;
}

export interface SimInput {
  type: 'input';
  dx: number;
  dz: number;
  jump: boolean;
  attack: string | null;
  gear: number;
  ts: number;
}

export interface SimState {
  players: SimPlayerState[];
  timestamp: number;
}

const PLAYER_RADIUS = 0.52;
const PLAYER_HEIGHT = 1.9;
const ARENA_RADIUS = 40;

export class ServerCombatSim {
  private players = new Map<string, SimPlayer>();

  addPlayer(id: string, name: string, x = 0, z = 0): SimPlayer {
    const p: SimPlayer = {
      id, name,
      position: new THREE.Vector3(x, 0, z),
      velocity: new THREE.Vector3(),
      rotation: 0,
      hp: 100, maxHp: 100,
      gear: 1, armamentActive: false,
      alive: true,
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id: string) { this.players.delete(id); }

  setPlayerName(id: string, name: string) { const p = this.players.get(id); if (p) p.name = name; }

  applyInput(id: string, input: SimInput) {
    const p = this.players.get(id);
    if (!p || !p.alive) return;
    const speed = 6;
    const dir = new THREE.Vector3(input.dx, 0, input.dz);
    if (dir.lengthSq() > 0) dir.normalize();
    p.position.x += dir.x * speed * 0.05;
    p.position.z += dir.z * speed * 0.05;
    const max = ARENA_RADIUS - PLAYER_RADIUS - 0.65;
    p.position.x = THREE.MathUtils.clamp(p.position.x, -max, max);
    p.position.z = THREE.MathUtils.clamp(p.position.z, -max, max);
    if (dir.lengthSq() > 0.0001) p.rotation = Math.atan2(dir.x, dir.z);
    if (input.attack) this.resolveAttack(p, input.attack, input.gear);
  }

  private resolveAttack(attacker: SimPlayer, kind: string, gear: number) {
    const dmg = this.attackDamage(kind, gear, attacker.armamentActive);
    const reach = this.attackReach(kind, gear);
    const radius = 0.6 * this.attackRadiusMult(kind, gear);
    const start = attacker.position.clone();
    const tip = start.clone().add(new THREE.Vector3(Math.sin(attacker.rotation) * reach, 0, Math.cos(attacker.rotation) * reach));

    for (const target of this.players.values()) {
      if (target.id === attacker.id || !target.alive) continue;
      const enemyCenterY = target.position.y + PLAYER_HEIGHT * 0.52;
      const distSq = pointToSegmentDistanceSq(
        target.position.x, enemyCenterY, target.position.z,
        start.x, start.y, start.z,
        tip.x, tip.y, tip.z,
      );
      if (distSq <= (radius + PLAYER_RADIUS) ** 2) {
        target.hp = Math.max(0, target.hp - dmg);
        if (target.hp <= 0) target.alive = false;
        const kd = new THREE.Vector3(target.position.x - attacker.position.x, 0, target.position.z - attacker.position.z).normalize();
        target.velocity.set(kd.x * 8, 7, kd.z * 8);
      }
    }
  }

  private attackDamage(kind: string, gear: number, armament: boolean): number {
    let base = kind === 'pistol' ? 20 : kind === 'gatling' ? 9 : kind === 'bazooka' ? 58 : 14;
    const gMult = gear === 5 ? 2.0 : gear === 4 ? 1.3 : gear === 3 ? 1.35 : gear === 2 ? 0.9 : 1.0;
    return Math.max(1, Math.round(base * gMult * (armament ? 1.25 : 1)));
  }

  private attackReach(kind: string, gear: number): number {
    if (kind === 'bazooka') return gear === 5 ? 9.6 : 7.0;
    if (kind === 'pistol') return gear === 5 ? 7.2 : 6.2;
    if (kind === 'gatling') return 5.5;
    return 5;
  }

  private attackRadiusMult(kind: string, gear: number): number {
    if (kind === 'gatling') return 1.6;
    if (gear === 5) return 1.5;
    if (gear === 3) return 1.7;
    return 1.0;
  }

  tick(dt: number) {
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      p.position.addScaledVector(p.velocity, dt);
      p.velocity.multiplyScalar(Math.pow(0.85, dt * 60));
    }
  }

  getState(): SimState {
    return {
      players: Array.from(this.players.values()).map(p => ({
        id: p.id, name: p.name,
        position: { x: p.position.x, y: p.position.y, z: p.position.z },
        rotation: p.rotation,
        hp: p.hp, maxHp: p.maxHp,
        gear: p.gear,
        alive: p.alive,
      })),
      timestamp: Date.now(),
    };
  }
}
