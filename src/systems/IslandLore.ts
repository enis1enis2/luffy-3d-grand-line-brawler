import type { IslandId, EnemyKind } from '../core/types';

export interface IslandLore {
  id: IslandId;
  routeName: string;
  mapName: string;
  epithet: string;
  bossName: string;
  bossKind: EnemyKind;
  recommendedBounty: number;
  briefing: string;
  news: string;
  threat: string;
  threatDetail: string;
}

export const ISLAND_LORE: Record<IslandId, IslandLore> = {
  1: {
    id: 1,
    routeName: 'Village Dock',
    mapName: 'Island 1 — Village Dock',
    epithet: 'First Landfall',
    bossName: 'Captain Brute',
    bossKind: 'captain_brute',
    recommendedBounty: 30000000,
    briefing: 'Cast off from the Village Dock and clear the ruffians shaking down the harbor.',
    news: 'Every ship that docks pays a "protection" fee. The locals are done waiting for the Marines.',
    threat: 'A brute blocks the pier.',
    threatDetail: 'The Dockside Brute swings heavy haymakers from the far end of the arena. Bait the windup, dash through, and answer with a Gum-Gum Pistol combo.',
  },
  2: {
    id: 2,
    routeName: 'Marine Base',
    mapName: 'Island 2 — Marine Base',
    epithet: 'Justice Under Banners',
    bossName: 'Marine Captain',
    bossKind: 'marine_captain',
    recommendedBounty: 50000000,
    briefing: 'Storm the Marine Base and tear down the captain who calls this island his territory.',
    news: 'Fresh wanted posters bear your face, and the base has sworn to collect the bounty.',
    threat: 'The Marine Captain holds the yard.',
    threatDetail: 'Shield guards screen the captain, so break their lines with a Bazooka or flank around them, then keep the pressure on before the captain regroups.',
  },
  3: {
    id: 3,
    routeName: 'Underwater Cove',
    mapName: 'Island 3 — Underwater Cove',
    epithet: 'Tide of the Fishmen',
    bossName: 'Fishman Captain',
    bossKind: 'fishman_captain',
    recommendedBounty: 80000000,
    briefing: 'Slip into the Underwater Cove and drive the fishman raiders back into the deep.',
    news: 'Cargo ships keep vanishing in the surf. Survivors rave about nets and scales in the moonlight.',
    threat: 'The Fishman Captain rules the tide.',
    threatDetail: 'Sea-Prism Stone nets are strung across the platforms, and fishmen are stronger near water — remember, Devil Fruit users can\'t swim! Stay on the walkways and keep your feet dry.',
  },
  4: {
    id: 4,
    routeName: 'Sky Ruins',
    mapName: 'Island 4 — Sky Ruins',
    epithet: 'Crown Above the Clouds',
    bossName: 'Marine Vice Admiral',
    bossKind: 'marine_vice_admiral',
    recommendedBounty: 120000000,
    briefing: 'Climb into the Sky Ruins and silence the vice admiral lording over the clouds.',
    news: 'Cannon crews have turned the old ruins into a floating fortress.',
    threat: 'A vice admiral commands the ruins.',
    threatDetail: 'Cannon fire thunders from every side of the arena. Use Gum-Gum Balloon to send the shots straight back, then close in while the guns reload.',
  },
  5: {
    id: 5,
    routeName: 'Storm Fort',
    mapName: 'Island 5 — Storm Fort',
    epithet: 'Thunder Never Sleeps',
    bossName: 'Storm Captain',
    bossKind: 'storm_captain',
    recommendedBounty: 200000000,
    briefing: 'Break through the Storm Fort and put its lightning-wielding captain on the ropes.',
    news: 'The sky over the fort never clears, and its captain brags that the storm answers to him alone.',
    threat: 'The Storm Captain calls the thunder.',
    threatDetail: 'Lightning cracks across the whole fort, but it is harmless to Luffy because he is rubber. Read the flashes, slip between strikes, and punish with Jet Gatling.',
  },
  6: {
    id: 6,
    routeName: 'Final Arena',
    mapName: 'Island 6 — Final Arena',
    epithet: 'Last Grand Line Duel',
    bossName: 'Tidal Emperor',
    bossKind: 'tidal_emperor',
    recommendedBounty: 400000000,
    briefing: 'Step into the Final Arena and earn your crew a place in legend.',
    news: 'The whole world is watching the last arena for the final duel.',
    threat: 'The Tidal Emperor waits in the ring.',
    threatDetail: 'The emperor\'s aura holds against ordinary attacks and his fishmen kin fight harder near the water. Awaken Gear 5 to shatter the shield, then answer with cartoon attacks.',
  },
};

export function nextIslandFor(current: IslandId): IslandId | null {
  switch (current) {
    case 1: return 2;
    case 2: return 3;
    case 3: return 4;
    case 4: return 5;
    case 5: return 6;
    case 6: return null;
  }
}
