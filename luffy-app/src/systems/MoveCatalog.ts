export type MoveGroup = 'basic' | 'gear2' | 'gear3' | 'gear4' | 'gear5' | 'haki';

export interface MoveEntry {
  name: string;
  input: string;
  group: MoveGroup;
  description: string;
  gear?: 1 | 2 | 3 | 4 | 5;
}

export const MOVE_CATALOG: MoveEntry[] = [
  { name: 'Gum-Gum Pistol', input: 'J', group: 'basic', description: 'A stretched fist snaps out in a straight line — the reliable bread-and-butter jab.', gear: 1 },
  { name: 'Jet Pistol', input: 'J (Gear 2)', group: 'gear2', description: 'Gear 2 speeds up the pistol into a scorching jet-powered punch.', gear: 2 },
  { name: 'Jet Gatling', input: 'K', group: 'gear2', description: 'A blur of rapid jet punches that shreds through crowds and interrupts windups.', gear: 2 },
  { name: 'Gum-Gum Bazooka', input: 'L', group: 'gear3', description: 'Inflate the arm and unleash a crushing two-handed smash that breaks guards.', gear: 3 },
  { name: 'Giant Pistol', input: 'L (finisher)', group: 'gear3', description: 'A Giant-size finisher that slams a massive rubber fist down on a staggered foe.', gear: 3 },
  { name: 'Gum-Gum Rocket', input: 'F', group: 'basic', description: 'Launch yourself rocket-style toward a marked enemy to close the gap instantly.' },
  { name: 'Gum-Gum Balloon', input: 'B', group: 'basic', description: 'Inflate to bounce attacks back — cannonballs reflected by the balloon hit their owners.' },
  { name: 'Armament Hardening', input: 'H', group: 'haki', description: 'Harden your limbs with Busoshoku Haki for +25% damage and to punch through Seastone armor.' },
  { name: 'Observation Haki', input: 'Shift', group: 'haki', description: 'Dash on the exact frame an enemy winds up to earn a Perfect Dodge.' },
  { name: 'Conqueror\'s Haki', input: 'E', group: 'haki', description: 'Release a crushing burst of willpower that stuns or knocks out weak-willed foes.' },
  { name: 'Gear 4 Boundman', input: 'J', group: 'gear4', description: 'Bounce stance: inflame your arms and ricochet jet-powered punches off enemies and walls.', gear: 4 },
  { name: 'Snakeman', input: 'K', group: 'gear4', description: 'Snake stance: fire coiling, homing shots that weave past incoming projectiles.', gear: 4 },
  { name: 'Tankman', input: 'L', group: 'gear4', description: 'Tank stance: absorb a heavy hit and counter with a swollen rubber blow.', gear: 4 },
  { name: 'Gear 5 Cartoon Attacks', input: 'J / K / L', group: 'gear5', description: 'Freed rubber power turns every jab, rapid volley, and swing into a wild cartoon attack.', gear: 5 },
  { name: 'G2 Jet Stamp', input: 'J (finisher)', group: 'gear2', description: 'Signature Gear 2 finisher: a blazing downward jet kick that stamps the fight shut.', gear: 2 },
  { name: 'G3 Giant Pistol Slam', input: 'L (finisher)', group: 'gear3', description: 'Signature Gear 3 finisher: a colossal pistol slam that flattens the arena floor.', gear: 3 },
  { name: 'G4 Kong Gun', input: 'J (finisher)', group: 'gear4', description: 'Signature Gear 4 finisher: a compressed Kong-sized fist that detonates on impact.', gear: 4 },
  { name: 'G5 Cartoon Mallet', input: 'V (G5)', group: 'gear5', description: 'Signature Gear 5 finisher: summon a giant cartoon mallet and wallop the enemy silly.', gear: 5 },
  { name: 'Gear Signature Finisher', input: 'V', group: 'basic', description: 'One signature finisher per Gear: Jet Stamp, Giant Pistol Slam, Kong Gun / Snake Shot / Tankman Counter, or Cartoon Mallet.' },
];

export function movesForGroup(group: MoveGroup): MoveEntry[] {
  return MOVE_CATALOG.filter((move) => move.group === group);
}
