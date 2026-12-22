import type { EnemyState } from '../core/types';

export interface StateMachineConfig {
  /** Notice radius (max of sight/hearing). */
  detectRange: number;
  attackRange: number;
  windupDuration: number; // ~0.4 s telegraph
  attackDuration: number;
  recoverDuration: number;
  staggerDuration: number;
  alertDuration?: number;
}

export class EnemyStateMachine {
  public state: EnemyState = 'IDLE';
  public stateTimer = 0;
  public attackCooldown = 0;
  public hasDealtAttackHit = false;
  public readonly config: StateMachineConfig;

  constructor(config: StateMachineConfig) {
    this.config = config;
  }

  public forceState(next: EnemyState): void {
    this.state = next;
    this.stateTimer = 0;
    if (next === 'ATTACK') {
      this.hasDealtAttackHit = false;
    }
  }

  /**
   * @param canSense true when the enemy can see or hear the player this tick.
   * @returns current state
   */
  public update(dt: number, distToPlayer: number, alive: boolean, canSense = true): EnemyState {
    if (!alive) {
      this.state = 'DEFEATED';
      return this.state;
    }

    this.stateTimer += dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    switch (this.state) {
      case 'IDLE':
        // Idle enemies only notice the player by sight cone or hearing.
        if (canSense && distToPlayer <= this.config.detectRange) {
          this.forceState('ALERTED');
        }
        break;

      case 'ALERTED':
        // 0.6 s red "!" bounce, turns toward the player, then chases.
        if (this.stateTimer >= (this.config.alertDuration ?? 0.6)) {
          this.forceState('CHASE');
        }
        break;

      case 'CHASE':
        if (distToPlayer <= this.config.attackRange && this.attackCooldown <= 0) {
          this.forceState('WINDUP');
        }
        break;

      case 'WINDUP':
        if (this.stateTimer >= this.config.windupDuration) {
          this.forceState('ATTACK');
        }
        break;

      case 'ATTACK':
        if (this.stateTimer >= this.config.attackDuration) {
          this.forceState('RECOVER');
        }
        break;

      case 'RECOVER':
        if (this.stateTimer >= this.config.recoverDuration) {
          this.attackCooldown = 0;
          this.forceState('CHASE');
        }
        break;

      case 'RETURN':
        // Enemy.update handles reaching home and calling forceState('IDLE').
        break;

      case 'STAGGER':
        if (this.stateTimer >= this.config.staggerDuration) {
          this.forceState('CHASE');
        }
        break;

      case 'DEFEATED':
        break;
    }

    return this.state;
  }
}
