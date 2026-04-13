import { CLUBS } from "../data/clubs";
import {
  ClubRuntime,
  Fixture,
  FormationName,
  GameState,
  LeagueStats,
  MarketPlayer,
  Player,
  Position,
  TacticsState,
} from "../types";
import { clamp, hashSeed, pick, rngFrom } from "./random";

const firstNames = [
  "Milan",
  "Jules",
  "Noah",
  "Luca",
  "Remi",
  "Theo",
  "Arthur",
  "Senne",
  "Mats",
  "Niels",
  "Bram",
  "Ilias",
  "Daan",
  "Tibo",
  "Ruben",
  "Axel",
  "Karel",
  "Floris",
  "Jonas",
  "Yanis",
  "Oskar",
  "Emile",
  "Hugo",
  "Arno",
];

const lastNames = [
  "Vermeulen",
  "De Smet",
  "Claes",
  "Peeters",
  "Janssens",
  "Dubois",
  "Leclercq",
  "Willems",
  "Maes",
  "Van Acker",
  "Hermans",
  "Lambert",
  "Mertens",
  "Collard",
  "Goossens",
  "Vandenberg",
  "Bogaert",
  "Lemaire",
  "Martens",
  "Declercq",
  "Hendrickx",
  "Renard",
  "Verbrugge",
  "Dumont",
];

const nationalities = ["Belgian", "Dutch", "French", "Congolese-Belgian", "Moroccan-Belgian", "Luxembourgish", "Senegalese", "Ivorian"];

const positionPlan: Position[] = [
  "GK",
  "GK",
  "RB",
  "LB",
  "CB",
  "CB",
  "CB",
  "CB",
  "CM",
  "CM",
  "CM",
  "CM",
  "WM",
  "WM",
  "WM",
  "AM",
  "AM",
  "ST",
  "ST",
  "ST",
  "RB",
  "LB",
];

const traitsByPosition: Record<Position, string[]> = {
  GK: ["Shot Stopper", "Calm Feet", "Penalty Nerve", "Sweeper Keeper"],
  RB: ["Engine", "Overlap", "Hard Tackler", "Early Crosser"],
  LB: ["Engine", "Overlap", "Hard Tackler", "Early Crosser"],
  CB: ["Aerial", "Leader", "No-Nonsense", "Ball Player"],
  CM: ["Tempo Setter", "Box-to-Box", "Ball Winner", "Late Runner"],
  WM: ["Tricky", "Crosser", "High Work Rate", "Direct Runner"],
  AM: ["Creator", "Flair", "Set Pieces", "Line Breaker"],
  ST: ["Finisher", "Pressing Forward", "Target Man", "Poacher"],
};

export const formationSlots: Record<FormationName, Position[]> = {
  "4-4-2": ["GK", "RB", "CB", "CB", "LB", "CM", "CM", "WM", "WM", "ST", "ST"],
  "4-2-3-1": ["GK", "RB", "CB", "CB", "LB", "CM", "CM", "WM", "AM", "WM", "ST"],
  "3-5-2": ["GK", "CB", "CB", "CB", "WM", "CM", "CM", "AM", "WM", "ST", "ST"],
  "4-3-3": ["GK", "RB", "CB", "CB", "LB", "CM", "CM", "CM", "WM", "ST", "WM"],
};

export const blankStats = (): LeagueStats => ({
  played: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  goalsFor: 0,
  goalsAgainst: 0,
  points: 0,
  form: [],
});

export function createNewGame(managerClubId: string): GameState {
  const seed = hashSeed(`${managerClubId}-${Date.now()}`);
  const rng = rngFrom(seed);
  const clubs = CLUBS.map((club) => {
    const roster = generateSquad(club.id, club.squadBase, club.youthQuality, rng);
    const wageSpend = roster.reduce((sum, player) => sum + player.wage, 0);
    const runtime: ClubRuntime = {
      ...club,
      budget: club.startingBudget,
      wageSpend,
      roster,
      boardConfidence: 64,
      fanSupport: 66,
      squadHarmony: 68,
      facilities: {
        youth: club.youthQuality,
        scouting: club.scoutingQuality,
        training: club.trainingQuality,
        reputation: club.reputation,
      },
      stats: blankStats(),
    };
    return runtime;
  });
  const managerClub = clubs.find((club) => club.id === managerClubId)!;
  const tactics = defaultTactics(managerClub);
  return {
    version: 2,
    seed,
    season: 1,
    week: 1,
    managerClubId,
    clubs,
    fixtures: generateFixtures(clubs.map((club) => club.id)),
    tactics,
    inbox: [
      {
        id: `welcome-${seed}`,
        templateId: "board-style-review",
        week: 1,
        season: 1,
        resolved: false,
      },
      {
        id: `youth-${seed}`,
        templateId: "youth-intake-whisper",
        week: 1,
        season: 1,
        resolved: false,
      },
    ],
    market: generateMarket(seed + 9, managerClub.reputation, 8),
    transferOffers: [],
    history: [`Season 1 begins at ${managerClub.name}. The board objective: ${managerClub.boardExpectation}`],
    seasonHistory: [],
    flags: {},
    tutorialSeen: false,
  };
}

export function defaultTactics(club: ClubRuntime): TacticsState {
  const formation: FormationName = club.stylePreference === "Defensive" ? "4-4-2" : club.stylePreference === "Possession" ? "4-2-3-1" : "4-3-3";
  const lineup = autoPickLineup(club.roster, formation);
  const bench = club.roster
    .filter((player) => !lineup.includes(player.id))
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 7)
    .map((player) => player.id);
  const captain = club.roster
    .filter((player) => player.age >= 27)
    .sort((a, b) => b.overall + b.morale - (a.overall + a.morale))[0];
  const setPiece = club.roster
    .filter((player) => ["AM", "WM", "CM"].includes(player.primaryPosition))
    .sort((a, b) => b.overall - a.overall)[0];
  return {
    formation,
    identity: club.stylePreference,
    trainingFocus: "Team Cohesion",
    lineup,
    bench,
    captainId: captain?.id,
    setPieceTakerId: setPiece?.id,
  };
}

export function autoPickLineup(roster: Player[], formation: FormationName): string[] {
  const selected = new Set<string>();
  return formationSlots[formation].map((slot) => {
    const player = roster
      .filter((candidate) => !selected.has(candidate.id) && candidate.injuryWeeks <= 0 && candidate.suspensionWeeks <= 0)
      .sort((a, b) => scoreForSlot(b, slot) - scoreForSlot(a, slot))[0];
    if (player) {
      selected.add(player.id);
      return player.id;
    }
    const fallback = roster.filter((candidate) => !selected.has(candidate.id)).sort((a, b) => b.overall - a.overall)[0];
    selected.add(fallback.id);
    return fallback.id;
  });
}

export function scoreForSlot(player: Player, slot: Position): number {
  const positionBonus = player.primaryPosition === slot ? 12 : player.secondaryPosition === slot ? 7 : compatible(player.primaryPosition, slot) ? 2 : -8;
  return player.overall + positionBonus + player.form * 0.15 + player.morale * 0.08 - player.fatigue * 0.12;
}

function compatible(position: Position, slot: Position): boolean {
  const wide = ["RB", "LB", "WM"];
  const central = ["CB", "CM", "AM"];
  return (wide.includes(position) && wide.includes(slot)) || (central.includes(position) && central.includes(slot));
}

function generateSquad(clubId: string, base: number, youth: number, rng: () => number): Player[] {
  return positionPlan.map((position, index) => {
    const age = index > 16 ? 18 + Math.floor(rng() * 8) : 21 + Math.floor(rng() * 14);
    const variance = Math.round((rng() - 0.42) * 10);
    const overall = clamp(Math.round(base + variance + (position === "GK" && index === 0 ? 3 : 0)), 45, 84);
    const potential = clamp(Math.round(overall + rng() * 8 + (age <= 22 ? youth / 12 : 1)), overall, 90);
    const name = uniquePlayerName(rng, clubId, index);
    return {
      id: `${clubId}-${index}-${name.toLowerCase().replace(/\W/g, "")}`,
      name,
      age,
      nationality: pick(nationalities, rng),
      primaryPosition: position,
      secondaryPosition: secondaryFor(position, rng),
      overall,
      potential,
      form: clamp(58 + Math.round(rng() * 22)),
      morale: clamp(56 + Math.round(rng() * 26)),
      fitness: clamp(78 + Math.round(rng() * 18)),
      fatigue: clamp(10 + Math.round(rng() * 16)),
      wage: Math.round((overall * overall * 45 + rng() * 9000) / 1000) * 1000,
      contractYears: 1 + Math.floor(rng() * 4),
      marketValue: Math.round((overall * overall * (age <= 23 ? 1300 : 950) + potential * 12000) / 50000) * 50000,
      traits: [pick(traitsByPosition[position], rng), rng() > 0.72 ? pick(["Big Match", "Fan Favorite", "Inconsistent", "Model Pro", "Hot Head"], rng) : "Reliable"],
      injuryWeeks: rng() > 0.96 ? 1 + Math.floor(rng() * 3) : 0,
      suspensionWeeks: 0,
      appearances: 0,
      goals: 0,
      assists: 0,
      listed: false,
      favorite: rng() > 0.88,
    };
  });
}

function uniquePlayerName(rng: () => number, clubId: string, index: number): string {
  return `${pick(firstNames, rng)} ${pick(lastNames, rng)}${index % 17 === 0 ? ` ${clubId.slice(0, 1).toUpperCase()}` : ""}`.replace("  ", " ");
}

function secondaryFor(position: Position, rng: () => number): Position | undefined {
  if (rng() < 0.34) return undefined;
  const map: Record<Position, Position[]> = {
    GK: [],
    RB: ["LB", "WM", "CB"],
    LB: ["RB", "WM", "CB"],
    CB: ["RB", "LB", "CM"],
    CM: ["AM", "CB", "WM"],
    WM: ["AM", "ST", "CM"],
    AM: ["CM", "WM", "ST"],
    ST: ["AM", "WM"],
  };
  const options = map[position];
  return options.length ? pick(options, rng) : undefined;
}

export function generateMarket(seed: number, reputation: number, count: number): MarketPlayer[] {
  const rng = rngFrom(seed);
  return Array.from({ length: count }, (_, index) => {
    const position = pick(positionPlan.filter((p) => p !== "GK" || rng() > 0.65), rng);
    const age = 18 + Math.floor(rng() * 15);
    const overall = clamp(Math.round(56 + reputation / 5 + (rng() - 0.45) * 14), 50, 83);
    const potential = clamp(Math.round(overall + (age <= 23 ? 4 + rng() * 10 : rng() * 4)), overall, 88);
    const name = `${pick(firstNames, rng)} ${pick(lastNames, rng)}`;
    const player: MarketPlayer = {
      id: `market-${seed}-${index}`,
      name,
      age,
      nationality: pick(nationalities, rng),
      primaryPosition: position,
      secondaryPosition: secondaryFor(position, rng),
      overall,
      potential,
      form: clamp(54 + Math.round(rng() * 30)),
      morale: clamp(48 + Math.round(rng() * 34)),
      fitness: clamp(76 + Math.round(rng() * 20)),
      fatigue: clamp(8 + Math.round(rng() * 18)),
      wage: Math.round((overall * overall * 42 + rng() * 10000) / 1000) * 1000,
      contractYears: 1 + Math.floor(rng() * 4),
      marketValue: Math.round((overall * overall * (age <= 23 ? 1250 : 850) + potential * 10000) / 50000) * 50000,
      traits: [pick(traitsByPosition[position], rng), pick(["Ambitious", "Reliable", "Big Match", "Inconsistent", "Late Bloomer"], rng)],
      injuryWeeks: 0,
      suspensionWeeks: 0,
      appearances: 0,
      goals: 0,
      assists: 0,
      listed: false,
      askingPrice: 0,
      sellingClub: pick(["Kuststad", "Ardennes Athletic", "Vesdre Town", "Kempen Kites", "Schelde Saints"], rng),
      wageDemand: 0,
      temperament: pick(["Calm", "Ambitious", "Moody", "Professional", "Maverick"], rng),
    };
    player.askingPrice = Math.round((player.marketValue * (0.82 + rng() * 0.58)) / 50000) * 50000;
    player.wageDemand = Math.round((player.wage * (0.95 + rng() * 0.3)) / 1000) * 1000;
    return player;
  });
}

function generateFixtures(clubIds: string[]): Fixture[] {
  const teams = [...clubIds];
  const rounds: [string, string][][] = [];
  for (let round = 0; round < teams.length - 1; round += 1) {
    const matches: [string, string][] = [];
    for (let i = 0; i < teams.length / 2; i += 1) {
      const home = teams[i];
      const away = teams[teams.length - 1 - i];
      matches.push(round % 2 === 0 ? [home, away] : [away, home]);
    }
    rounds.push(matches);
    const fixed = teams[0];
    const rotated = [fixed, teams[teams.length - 1], ...teams.slice(1, teams.length - 1)];
    teams.splice(0, teams.length, ...rotated);
  }
  const reverse = rounds.map((round) => round.map(([home, away]) => [away, home] as [string, string]));
  return [...rounds, ...reverse].flatMap((round, roundIndex) =>
    round.map(([homeId, awayId], matchIndex) => ({
      id: `S-fixture-${roundIndex + 1}-${matchIndex + 1}`,
      week: roundIndex + 1,
      homeId,
      awayId,
      played: false,
    })),
  );
}

export function resetSeasonFixtures(state: GameState): Fixture[] {
  return generateFixtures(state.clubs.map((club) => club.id)).map((fixture) => ({
    ...fixture,
    id: `S${state.season + 1}-${fixture.week}-${fixture.homeId}-${fixture.awayId}`,
  }));
}
