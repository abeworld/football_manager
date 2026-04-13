export type Position = "GK" | "RB" | "LB" | "CB" | "CM" | "WM" | "AM" | "ST";
export type TacticalIdentity = "Balanced" | "Defensive" | "Counter Attack" | "High Press" | "Possession";
export type TrainingFocus =
  | "Fitness"
  | "Defensive Shape"
  | "Attacking Patterns"
  | "Team Cohesion"
  | "Youth Development"
  | "Recovery";
export type Difficulty = "Easy" | "Medium" | "Hard";

export interface ClubTemplate {
  id: string;
  name: string;
  city: string;
  nickname: string;
  identity: string;
  difficulty: Difficulty;
  primaryColor: string;
  secondaryColor: string;
  startingBudget: number;
  wageBudget: number;
  boardExpectation: string;
  fanExpectation: string;
  targetRank: number;
  youthQuality: number;
  scoutingQuality: number;
  trainingQuality: number;
  reputation: number;
  squadBase: number;
  volatility: number;
  stylePreference: TacticalIdentity;
  derbyRivals: string[];
}

export interface Player {
  id: string;
  name: string;
  age: number;
  nationality: string;
  primaryPosition: Position;
  secondaryPosition?: Position;
  overall: number;
  potential: number;
  form: number;
  morale: number;
  fitness: number;
  fatigue: number;
  wage: number;
  contractYears: number;
  marketValue: number;
  traits: string[];
  injuryWeeks: number;
  suspensionWeeks: number;
  appearances: number;
  goals: number;
  assists: number;
  listed: boolean;
  favorite?: boolean;
  promise?: string;
}

export interface ClubRuntime extends ClubTemplate {
  budget: number;
  wageSpend: number;
  roster: Player[];
  boardConfidence: number;
  fanSupport: number;
  squadHarmony: number;
  facilities: {
    youth: number;
    scouting: number;
    training: number;
    reputation: number;
  };
  stats: LeagueStats;
}

export interface LeagueStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: string[];
}

export interface Fixture {
  id: string;
  week: number;
  homeId: string;
  awayId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
  headline?: string;
}

export interface TacticsState {
  formation: FormationName;
  identity: TacticalIdentity;
  trainingFocus: TrainingFocus;
  lineup: string[];
  bench: string[];
  captainId?: string;
  setPieceTakerId?: string;
}

export type FormationName = "4-4-2" | "4-2-3-1" | "3-5-2" | "4-3-3";

export interface MarketPlayer extends Player {
  askingPrice: number;
  sellingClub: string;
  wageDemand: number;
  temperament: "Calm" | "Ambitious" | "Moody" | "Professional" | "Maverick";
}

export interface TransferOffer {
  id: string;
  playerId: string;
  fromClub: string;
  fee: number;
  status: "new" | "negotiated";
  note: string;
}

export interface EventChoice {
  label: string;
  detail: string;
  effects: EventEffect;
  followUpId?: string;
}

export interface EventEffect {
  board?: number;
  fans?: number;
  harmony?: number;
  budget?: number;
  allMorale?: number;
  targetMorale?: number;
  targetForm?: number;
  fatigue?: number;
  fitness?: number;
  injuryRisk?: number;
  youthBoost?: number;
  scouting?: number;
  training?: number;
  reputation?: number;
  addMarket?: boolean;
  stylePressure?: TacticalIdentity;
  promise?: string;
}

export interface EventTemplate {
  id: string;
  category: string;
  title: string;
  text: string;
  trigger: EventTrigger[];
  target?: "star" | "veteran" | "youngster" | "keeper" | "lowMorale" | "listed";
  choices: EventChoice[];
}

export type EventTrigger =
  | "preseason"
  | "transfer"
  | "matchweek"
  | "badForm"
  | "goodForm"
  | "titleRace"
  | "relegation"
  | "injuryCrisis"
  | "derby"
  | "international";

export interface EventInstance {
  id: string;
  templateId: string;
  week: number;
  season: number;
  targetPlayerId?: string;
  resolved: boolean;
  resultText?: string;
}

export interface MatchPreview {
  fixtureId: string;
  outlook: string;
  tacticalNote: string;
  halfTimeScore: [number, number];
  firstHalf: string[];
  homePower: number;
  awayPower: number;
  seed: number;
}

export interface MatchReport {
  fixtureId: string;
  score: [number, number];
  firstHalf: string[];
  secondHalf: string[];
  summary: string;
  ratings: { playerId: string; rating: number; note: string }[];
  consequences: string[];
}

export interface SeasonRecord {
  season: number;
  clubName: string;
  finish: number;
  points: number;
  champion: string;
  boardConfidence: number;
  fanSupport: number;
  headline: string;
}

export interface GameState {
  version: 2;
  seed: number;
  season: number;
  week: number;
  managerClubId: string;
  clubs: ClubRuntime[];
  fixtures: Fixture[];
  tactics: TacticsState;
  inbox: EventInstance[];
  market: MarketPlayer[];
  transferOffers: TransferOffer[];
  history: string[];
  seasonHistory: SeasonRecord[];
  flags: Record<string, string | number | boolean>;
  tutorialSeen: boolean;
  gameOver?: string;
  lastSavedAt?: string;
}
