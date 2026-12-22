import type { CaptainBrute } from './entities/CaptainBrute';
import type { FishmanCaptain } from './entities/FishmanCaptain';
import type { MarineOfficer } from './entities/MarineOfficer';
import type { StormCaptain } from './entities/StormCaptain';
import type { TidalEmperor } from './entities/TidalEmperor';

/** Shared boss union extracted from Game.ts for encounter factories. */
export type Boss =
  | CaptainBrute
  | MarineOfficer
  | FishmanCaptain
  | StormCaptain
  | TidalEmperor;
