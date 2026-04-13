import { EVENT_TEMPLATES } from "../data/events";
import {
  ClubRuntime,
  EventChoice,
  EventInstance,
  EventTemplate,
  Fixture,
  GameState,
  MarketPlayer,
  MatchPreview,
  MatchReport,
  Player,
  TacticalIdentity,
  TrainingFocus,
  TransferOffer,
} from "../types";
import { autoPickLineup, blankStats, formationSlots, generateMarket, resetSeasonFixtures, scoreForSlot } from "./setup";
import { clamp, hashSeed, money, pick, rngFrom, weightedIndex } from "./random";

export const trainingFocuses: TrainingFocus[] = ["Fitness", "Defensive Shape", "Attacking Patterns", "Team Cohesion", "Youth Development", "Recovery"];
export const tacticalIdentities: TacticalIdentity[] = ["Balanced", "Defensive", "Counter Attack", "High Press", "Possession"];

export function clubById(state: GameState, id: string): ClubRuntime {
  return state.clubs.find((club) => club.id === id)!;
}

export function managerClub(state: GameState): ClubRuntime {
  return clubById(state, state.managerClubId);
}

export function currentManagerFixture(state: GameState): Fixture | undefined {
  return state.fixtures.find((fixture) => fixture.week === state.week && (fixture.homeId === state.managerClubId || fixture.awayId === state.managerClubId));
}

export function regularSeasonWeeks(state: GameState): number {
  return state.fixtures.reduce((max, fixture) => Math.max(max, fixture.week), 0);
}

export function table(state: GameState): ClubRuntime[] {
  return [...state.clubs].sort((a, b) => {
    const gdA = a.stats.goalsFor - a.stats.goalsAgainst;
    const gdB = b.stats.goalsFor - b.stats.goalsAgainst;
    return b.stats.points - a.stats.points || gdB - gdA || b.stats.goalsFor - a.stats.goalsFor || b.reputation - a.reputation;
  });
}

export function positionOfClub(state: GameState, clubId: string): number {
  return table(state).findIndex((club) => club.id === clubId) + 1;
}

export function isTransferWindow(state: GameState): boolean {
  return state.week <= 4 || (state.week >= 12 && state.week <= 14);
}

export function unresolvedInbox(state: GameState) {
  return state.inbox.filter((event) => !event.resolved);
}

export function eventTemplate(id: string): EventTemplate {
  return EVENT_TEMPLATES.find((event) => event.id === id) ?? EVENT_TEMPLATES[0];
}

export function eventText(state: GameState, instance: EventInstance): string {
  const template = eventTemplate(instance.templateId);
  const target = instance.targetPlayerId ? managerClub(state).roster.find((player) => player.id === instance.targetPlayerId) : undefined;
  return template.text.replace("{player}", target?.name ?? "one of your players");
}

export function resolveEvent(state: GameState, eventId: string, choiceIndex: number): GameState {
  const next = structuredClone(state) as GameState;
  const instance = next.inbox.find((item) => item.id === eventId);
  if (!instance || instance.resolved) return state;
  const template = eventTemplate(instance.templateId);
  const choice = template.choices[choiceIndex] ?? template.choices[0];
  const club = managerClub(next);
  applyEventChoice(next, club, instance, choice);
  instance.resolved = true;
  instance.resultText = choice.detail;
  next.history.unshift(`Week ${next.week}: ${template.title} - ${choice.label}. ${choice.detail}`);
  if (choice.followUpId) {
    next.inbox.push({
      id: `${choice.followUpId}-${next.season}-${next.week}-${next.inbox.length}`,
      templateId: choice.followUpId,
      week: next.week + 1,
      season: next.season,
      resolved: false,
    });
  }
  return autosave(next);
}

function applyEventChoice(state: GameState, club: ClubRuntime, instance: EventInstance, choice: EventChoice) {
  const effects = choice.effects;
  club.boardConfidence = clamp(club.boardConfidence + (effects.board ?? 0));
  club.fanSupport = clamp(club.fanSupport + (effects.fans ?? 0));
  club.squadHarmony = clamp(club.squadHarmony + (effects.harmony ?? 0));
  club.budget += effects.budget ?? 0;
  club.facilities.youth = clamp(club.facilities.youth + (effects.youthBoost ?? 0), 25, 95);
  club.facilities.scouting = clamp(club.facilities.scouting + (effects.scouting ?? 0), 25, 95);
  club.facilities.training = clamp(club.facilities.training + (effects.training ?? 0), 25, 95);
  club.facilities.reputation = clamp(club.facilities.reputation + (effects.reputation ?? 0), 20, 95);
  if (effects.stylePressure) state.tactics.identity = effects.stylePressure;
  if (effects.addMarket) {
    state.market = [...generateMarket(hashSeed(`${state.seed}-${state.season}-${state.week}-${choice.label}`), club.reputation, 2), ...state.market].slice(0, 12);
  }
  club.roster = club.roster.map((player) => {
    const isTarget = instance.targetPlayerId === player.id;
    const changed: Player = {
      ...player,
      morale: clamp(player.morale + (effects.allMorale ?? 0) + (isTarget ? effects.targetMorale ?? 0 : 0)),
      form: clamp(player.form + (isTarget ? effects.targetForm ?? 0 : 0)),
      fatigue: clamp(player.fatigue + (effects.fatigue ?? 0)),
      fitness: clamp(player.fitness + (effects.fitness ?? 0)),
      promise: isTarget && effects.promise ? effects.promise : player.promise,
    };
    if (effects.injuryRisk && effects.injuryRisk > 0 && isTarget) changed.injuryWeeks = Math.max(changed.injuryWeeks, 1);
    return changed;
  });
}

export function prepareMatch(state: GameState): MatchPreview | undefined {
  const fixture = currentManagerFixture(state);
  if (!fixture || fixture.played) return undefined;
  const rng = rngFrom(hashSeed(`${state.seed}-${state.season}-${state.week}-${fixture.id}-half`));
  const home = clubById(state, fixture.homeId);
  const away = clubById(state, fixture.awayId);
  const homePower = teamPower(state, home, fixture.homeId === state.managerClubId, true);
  const awayPower = teamPower(state, away, fixture.awayId === state.managerClubId, false);
  const halfHome = halfGoals(homePower, awayPower, rng, 0.48);
  const halfAway = halfGoals(awayPower, homePower, rng, 0.45);
  return {
    fixtureId: fixture.id,
    outlook: outlookText(home, away, homePower, awayPower),
    tacticalNote: tacticalNote(state, fixture),
    halfTimeScore: [halfHome, halfAway],
    firstHalf: commentary(home.name, away.name, halfHome, halfAway, rng, true),
    homePower,
    awayPower,
    seed: hashSeed(`${state.seed}-${state.season}-${state.week}-${fixture.id}-second`),
  };
}

export function resolvePreparedMatch(state: GameState, preview: MatchPreview, halftimeChoice: string): { state: GameState; report: MatchReport } {
  const next = structuredClone(state) as GameState;
  const fixture = next.fixtures.find((item) => item.id === preview.fixtureId)!;
  const home = clubById(next, fixture.homeId);
  const away = clubById(next, fixture.awayId);
  const rng = rngFrom(preview.seed + hashSeed(halftimeChoice));
  const modifier = halftimeModifier(halftimeChoice, fixture.homeId === next.managerClubId);
  const homePower = preview.homePower + (fixture.homeId === next.managerClubId ? modifier : -modifier * 0.35);
  const awayPower = preview.awayPower + (fixture.awayId === next.managerClubId ? modifier : -modifier * 0.35);
  const secondHome = halfGoals(homePower, awayPower, rng, 0.55);
  const secondAway = halfGoals(awayPower, homePower, rng, 0.52);
  const homeGoals = preview.halfTimeScore[0] + secondHome;
  const awayGoals = preview.halfTimeScore[1] + secondAway;
  applyFixtureResult(fixture, home, away, homeGoals, awayGoals);
  const manager = managerClub(next);
  applyMatchConsequences(next, manager, fixture, homeGoals, awayGoals, halftimeChoice, rng);
  simulateAiFixtures(next, next.week);
  const report = buildReport(next, preview, fixture, homeGoals, awayGoals, halftimeChoice, rng);
  next.history.unshift(`Week ${next.week}: ${home.name} ${homeGoals}-${awayGoals} ${away.name}. ${report.summary}`);
  if (manager.boardConfidence <= 0) next.gameOver = "The board has lost confidence and ended your Belgian road to glory early.";
  return { state: autosave(next), report };
}

function buildReport(state: GameState, preview: MatchPreview, fixture: Fixture, homeGoals: number, awayGoals: number, halftimeChoice: string, rng: () => number): MatchReport {
  const home = clubById(state, fixture.homeId);
  const away = clubById(state, fixture.awayId);
  const manager = managerClub(state);
  const managerGoals = fixture.homeId === state.managerClubId ? homeGoals : awayGoals;
  const opponentGoals = fixture.homeId === state.managerClubId ? awayGoals : homeGoals;
  const resultWord = managerGoals > opponentGoals ? "win" : managerGoals < opponentGoals ? "defeat" : "draw";
  const secondHalf = commentary(home.name, away.name, homeGoals - preview.halfTimeScore[0], awayGoals - preview.halfTimeScore[1], rng, false);
  const ratings = state.tactics.lineup.map((playerId) => {
    const player = manager.roster.find((item) => item.id === playerId)!;
    const base = 6.1 + (player.form - 60) / 35 + (managerGoals - opponentGoals) * 0.25 + (rng() - 0.45);
    return {
      playerId,
      rating: Number(clamp(base, 4.5, 9.4).toFixed(1)),
      note: pick(["kept it tidy", "pressed with purpose", "won key duels", "had a nervy spell", "carried the ball well", "made the simple pass count"], rng),
    };
  });
  return {
    fixtureId: fixture.id,
    score: [homeGoals, awayGoals],
    firstHalf: preview.firstHalf,
    secondHalf,
    summary:
      resultWord === "win"
        ? `A ${halftimeChoice.toLowerCase()} halftime message helped turn pressure into points.`
        : resultWord === "draw"
          ? "The match never fully settled, and your halftime call left mixed lessons."
          : "The response after halftime was not enough, and the pressure meters will notice.",
    ratings,
    consequences: [`Board confidence ${manager.boardConfidence}/100`, `Fan support ${manager.fanSupport}/100`, `Dressing room ${manager.squadHarmony}/100`],
  };
}

function applyFixtureResult(fixture: Fixture, home: ClubRuntime, away: ClubRuntime, homeGoals: number, awayGoals: number) {
  fixture.played = true;
  fixture.homeGoals = homeGoals;
  fixture.awayGoals = awayGoals;
  fixture.headline = `${home.name} ${homeGoals}-${awayGoals} ${away.name}`;
  updateStats(home, homeGoals, awayGoals);
  updateStats(away, awayGoals, homeGoals);
}

function updateStats(club: ClubRuntime, goalsFor: number, goalsAgainst: number) {
  club.stats.played += 1;
  club.stats.goalsFor += goalsFor;
  club.stats.goalsAgainst += goalsAgainst;
  if (goalsFor > goalsAgainst) {
    club.stats.wins += 1;
    club.stats.points += 3;
    club.stats.form.unshift("W");
  } else if (goalsFor === goalsAgainst) {
    club.stats.draws += 1;
    club.stats.points += 1;
    club.stats.form.unshift("D");
  } else {
    club.stats.losses += 1;
    club.stats.form.unshift("L");
  }
  club.stats.form = club.stats.form.slice(0, 5);
}

function simulateAiFixtures(state: GameState, week: number) {
  state.fixtures
    .filter((fixture) => fixture.week === week && !fixture.played)
    .forEach((fixture) => {
      const rng = rngFrom(hashSeed(`${state.seed}-${state.season}-${fixture.id}-ai`));
      const home = clubById(state, fixture.homeId);
      const away = clubById(state, fixture.awayId);
      const homePower = teamPower(state, home, false, true);
      const awayPower = teamPower(state, away, false, false);
      const homeGoals = halfGoals(homePower, awayPower, rng, 0.95) + halfGoals(homePower, awayPower, rng, 0.32);
      const awayGoals = halfGoals(awayPower, homePower, rng, 0.86) + halfGoals(awayPower, homePower, rng, 0.3);
      applyFixtureResult(fixture, home, away, homeGoals, awayGoals);
    });
}

function applyMatchConsequences(state: GameState, club: ClubRuntime, fixture: Fixture, homeGoals: number, awayGoals: number, halftimeChoice: string, rng: () => number) {
  const managerHome = fixture.homeId === state.managerClubId;
  const goalsFor = managerHome ? homeGoals : awayGoals;
  const goalsAgainst = managerHome ? awayGoals : homeGoals;
  const result = goalsFor > goalsAgainst ? "W" : goalsFor === goalsAgainst ? "D" : "L";
  const position = positionOfClub(state, club.id);
  const expectationDelta = club.targetRank - position;
  club.boardConfidence = clamp(club.boardConfidence + (result === "W" ? 4 : result === "D" ? 0 : -5) + Math.sign(expectationDelta));
  club.fanSupport = clamp(club.fanSupport + (result === "W" ? 5 : result === "D" ? 0 : -4) + (goalsFor >= 3 ? 2 : 0) - (goalsAgainst >= 3 ? 3 : 0));
  club.squadHarmony = clamp(club.squadHarmony + (result === "W" ? 3 : result === "L" ? -3 : 1) + (halftimeChoice === "Stay calm" ? 1 : 0));
  const lineup = new Set(state.tactics.lineup);
  club.roster = club.roster.map((player) => {
    const played = lineup.has(player.id);
    const chance = Math.max(0, (player.fatigue - 55) / 100 + (state.tactics.trainingFocus === "Fitness" ? 0.02 : 0) - club.facilities.training / 1800);
    const injured = played && rng() < chance ? 1 + Math.floor(rng() * 4) : player.injuryWeeks;
    return {
      ...player,
      appearances: played ? player.appearances + 1 : player.appearances,
      form: clamp(player.form + (played ? (result === "W" ? 4 : result === "L" ? -3 : 1) : -1)),
      morale: clamp(player.morale + (played ? (result === "W" ? 4 : result === "L" ? -3 : 1) : -2)),
      fatigue: clamp(player.fatigue + (played ? 9 : -2)),
      fitness: clamp(player.fitness + (played ? -4 : 2)),
      injuryWeeks: injured,
      suspensionWeeks: player.suspensionWeeks > 0 ? player.suspensionWeeks : played && rng() < 0.015 ? 1 : 0,
    };
  });
}

function halftimeModifier(choice: string, isHomeManager: boolean): number {
  const map: Record<string, number> = {
    "Stay calm": 1.5,
    "Demand more": 3.5,
    "Go more defensive": -0.5,
    "Go more attacking": 4,
    "Make a key substitution": 2.5,
  };
  return (map[choice] ?? 0) + (isHomeManager ? 0.4 : 0);
}

function halfGoals(attackPower: number, defensePower: number, rng: () => number, tempo: number): number {
  const xg = clamp(0.62 + (attackPower - defensePower) / 34 + tempo * 0.42 + (rng() - 0.5) * 0.9, 0.05, 3.1);
  let goals = 0;
  if (rng() < xg / 2.6) goals += 1;
  if (rng() < Math.max(0, (xg - 0.9) / 2.6)) goals += 1;
  if (rng() < Math.max(0, (xg - 1.8) / 3.2)) goals += 1;
  return goals;
}

function teamPower(state: GameState, club: ClubRuntime, isManager: boolean, home: boolean): number {
  const lineup = isManager
    ? state.tactics.lineup.map((id) => club.roster.find((player) => player.id === id)).filter((player): player is Player => Boolean(player))
    : [...club.roster].filter((player) => player.injuryWeeks <= 0 && player.suspensionWeeks <= 0).sort((a, b) => b.overall - a.overall).slice(0, 11);
  const avg =
    lineup.reduce((sum, player) => {
      const slotPenalty = isManager ? slotFitness(state, player) : 0;
      return sum + player.overall + player.form * 0.12 + player.morale * 0.08 + player.fitness * 0.05 - player.fatigue * 0.12 + slotPenalty;
    }, 0) / Math.max(1, lineup.length);
  const tactic = isManager ? tacticBonus(state.tactics.identity, state.tactics.trainingFocus) : club.reputation / 30;
  return avg + club.squadHarmony * 0.08 + tactic + (home ? 2.2 : 0) + club.reputation * 0.025;
}

function slotFitness(state: GameState, player: Player): number {
  const index = state.tactics.lineup.indexOf(player.id);
  const slot = formationSlots[state.tactics.formation][index];
  return slot ? scoreForSlot(player, slot) - player.overall - 4 : 0;
}

function tacticBonus(identity: TacticalIdentity, focus: TrainingFocus): number {
  const base: Record<TacticalIdentity, number> = { Balanced: 1, Defensive: 0.7, "Counter Attack": 1.2, "High Press": 1.7, Possession: 1.4 };
  const focusBonus: Record<TrainingFocus, number> = {
    Fitness: 0.4,
    "Defensive Shape": identity === "Defensive" ? 1.6 : 0.6,
    "Attacking Patterns": identity === "High Press" || identity === "Possession" ? 1.5 : 0.8,
    "Team Cohesion": 1.1,
    "Youth Development": 0.2,
    Recovery: -0.2,
  };
  return base[identity] + focusBonus[focus];
}

function outlookText(home: ClubRuntime, away: ClubRuntime, homePower: number, awayPower: number): string {
  const diff = homePower - awayPower;
  if (Math.abs(diff) < 2) return `${home.name} and ${away.name} look tightly matched. One mistake may swing it.`;
  return diff > 0 ? `${home.name} carry the stronger pre-match numbers, especially with home support.` : `${away.name} look capable of spoiling the home crowd's afternoon.`;
}

function tacticalNote(state: GameState, fixture: Fixture): string {
  const club = managerClub(state);
  const opponent = clubById(state, fixture.homeId === state.managerClubId ? fixture.awayId : fixture.homeId);
  const lines: Record<TacticalIdentity, string> = {
    Balanced: "Balanced instructions keep the squad stable, but you may need a sharper halftime push.",
    Defensive: `Defensive shape can frustrate ${opponent.name}, though fans may get restless if chances dry up.`,
    "Counter Attack": `${opponent.name} leave spaces if they chase the match. Quick wide players matter today.`,
    "High Press": "High pressing can rattle the back line, but tired legs will invite late drama.",
    Possession: "Possession can control the mood, provided your midfield avoids sleepy sideways passing.",
  };
  return `${club.name}: ${lines[state.tactics.identity]}`;
}

function commentary(home: string, away: string, homeGoals: number, awayGoals: number, rng: () => number, firstHalf: boolean): string[] {
  const moments = [
    `${firstHalf ? "12" : "54"}' ${home} force a scramble and the crowd rises before the shot is blocked.`,
    `${firstHalf ? "23" : "63"}' ${away} break quickly; a full-back recovers with a tackle that will look better on replay.`,
    `${firstHalf ? "35" : "72"}' A midfielder waves for calm, which works for almost eight seconds.`,
    `${firstHalf ? "41" : "81"}' The referee ignores a hopeful penalty shout. The bench performs synchronized disbelief.`,
    `${firstHalf ? "45" : "88"}' A set piece drops loose and the stadium inhales as one.`,
  ];
  const chosen = Array.from({ length: 2 + Math.floor(rng() * 3) }, () => pick(moments, rng));
  for (let i = 0; i < homeGoals; i += 1) chosen.push(`${firstHalf ? 18 + Math.floor(rng() * 26) : 50 + Math.floor(rng() * 40)}' GOAL ${home}! A clean finish after pressure finally tells.`);
  for (let i = 0; i < awayGoals; i += 1) chosen.push(`${firstHalf ? 18 + Math.floor(rng() * 26) : 50 + Math.floor(rng() * 40)}' GOAL ${away}! The away end erupts after a ruthless break.`);
  return [...new Set(chosen)].sort((a, b) => Number.parseInt(a) - Number.parseInt(b)).slice(0, 5);
}

export function advanceWeek(state: GameState): GameState {
  const fixture = currentManagerFixture(state);
  if (fixture && !fixture.played && state.week <= regularSeasonWeeks(state)) return state;
  const next = structuredClone(state) as GameState;
  const club = managerClub(next);
  if (next.week >= regularSeasonWeeks(next)) return autosave(next);
  next.week += 1;
  weeklyRecovery(next, club);
  next.inbox.push(...generateWeeklyEvents(next));
  if (isTransferWindow(next)) {
    next.market = [...next.market, ...generateMarket(hashSeed(`${next.seed}-${next.season}-${next.week}-market`), club.reputation, 2)].slice(0, 12);
    next.transferOffers.push(...generateTransferOffers(next));
  }
  return autosave(next);
}

function weeklyRecovery(state: GameState, club: ClubRuntime) {
  const focus = state.tactics.trainingFocus;
  const rng = rngFrom(hashSeed(`${state.seed}-${state.season}-${state.week}-growth`));
  club.roster = club.roster.map((player) => {
    const development = focus === "Youth Development" && player.age <= 23 ? 0.25 + club.facilities.youth / 500 : club.facilities.training / 900;
    return {
      ...player,
      injuryWeeks: Math.max(0, player.injuryWeeks - 1),
      suspensionWeeks: Math.max(0, player.suspensionWeeks - 1),
      fatigue: clamp(player.fatigue + (focus === "Recovery" ? -12 : focus === "Fitness" ? 2 : -5)),
      fitness: clamp(player.fitness + (focus === "Fitness" ? 5 : focus === "Recovery" ? 4 : 2)),
      morale: clamp(player.morale + (focus === "Team Cohesion" ? 2 : 0) + (player.promise ? -1 : 0)),
      overall: player.overall < player.potential && rng() < development ? player.overall + 1 : player.overall,
    };
  });
  club.squadHarmony = clamp(club.squadHarmony + (focus === "Team Cohesion" ? 2 : focus === "Recovery" ? 1 : 0));
}

function generateWeeklyEvents(state: GameState): EventInstance[] {
  const rng = rngFrom(hashSeed(`${state.seed}-${state.season}-${state.week}-events`));
  const triggers = currentTriggers(state);
  const unresolvedIds = new Set(unresolvedInbox(state).map((event) => event.templateId));
  const candidates = EVENT_TEMPLATES.filter((event) => event.trigger.some((trigger) => triggers.includes(trigger)) && !unresolvedIds.has(event.id));
  const count = 1 + (rng() > 0.58 ? 1 : 0);
  const picked: EventInstance[] = [];
  for (let i = 0; i < count && candidates.length; i += 1) {
    const index = Math.floor(rng() * candidates.length);
    const template = candidates.splice(index, 1)[0];
    picked.push({
      id: `${template.id}-${state.season}-${state.week}-${i}`,
      templateId: template.id,
      week: state.week,
      season: state.season,
      targetPlayerId: pickTargetPlayer(managerClub(state), template, rng)?.id,
      resolved: false,
    });
  }
  return picked;
}

function currentTriggers(state: GameState) {
  const club = managerClub(state);
  const triggers = ["matchweek"];
  if (isTransferWindow(state)) triggers.push("transfer");
  if (state.week <= 2) triggers.push("preseason");
  if ([7, 15].includes(state.week)) triggers.push("international");
  const form = club.stats.form.slice(0, 4).join("");
  if ((form.match(/L/g) ?? []).length >= 2) triggers.push("badForm");
  if ((form.match(/W/g) ?? []).length >= 2) triggers.push("goodForm");
  const fixture = currentManagerFixture(state);
  if (fixture) {
    const opponentId = fixture.homeId === state.managerClubId ? fixture.awayId : fixture.homeId;
    if (club.derbyRivals.includes(opponentId)) triggers.push("derby");
  }
  const position = positionOfClub(state, state.managerClubId);
  if (state.week >= 14 && position <= 3) triggers.push("titleRace");
  if (state.week >= 10 && position >= 9) triggers.push("relegation");
  if (club.roster.filter((player) => player.injuryWeeks > 0).length >= 3) triggers.push("injuryCrisis");
  return triggers;
}

function pickTargetPlayer(club: ClubRuntime, template: EventTemplate, rng: () => number): Player | undefined {
  const fit = club.roster.filter((player) => player.injuryWeeks <= 0);
  if (template.target === "keeper") return fit.find((player) => player.primaryPosition === "GK");
  if (template.target === "youngster") return fit.filter((player) => player.age <= 22).sort((a, b) => b.potential - a.potential)[0];
  if (template.target === "veteran") return fit.filter((player) => player.age >= 29).sort((a, b) => b.overall - a.overall)[0] ?? fit[0];
  if (template.target === "lowMorale") return fit.sort((a, b) => a.morale - b.morale)[0];
  if (template.target === "listed") return fit.find((player) => player.listed);
  if (template.target === "star") return fit.sort((a, b) => b.overall - a.overall)[weightedIndex([8, 5, 3, 1], rng)] ?? fit[0];
  return fit[Math.floor(rng() * fit.length)];
}

function generateTransferOffers(state: GameState): TransferOffer[] {
  const rng = rngFrom(hashSeed(`${state.seed}-${state.season}-${state.week}-offers`));
  const club = managerClub(state);
  const possible = club.roster.filter((player) => player.listed || rng() > 0.94).sort((a, b) => Number(b.listed) - Number(a.listed));
  return possible.slice(0, rng() > 0.45 ? 1 : 0).map((player) => ({
    id: `offer-${player.id}-${state.week}-${Math.round(rng() * 999)}`,
    playerId: player.id,
    fromClub: pick(["Kuststad", "Vesdre Town", "Ardennes Athletic", "Schelde Saints", "Kempen Kites"], rng),
    fee: Math.round((player.marketValue * (player.listed ? 0.78 + rng() * 0.28 : 1 + rng() * 0.38)) / 50000) * 50000,
    status: "new",
    note: player.listed ? "They know he is available and start a little low." : "A surprise approach for a player the fans know well.",
  }));
}

export function buyMarketPlayer(state: GameState, playerId: string, negotiate = false): GameState {
  if (!isTransferWindow(state)) return state;
  const next = structuredClone(state) as GameState;
  const club = managerClub(next);
  const target = next.market.find((player) => player.id === playerId);
  if (!target) return state;
  const fee = negotiate ? Math.round(target.askingPrice * 0.92) : target.askingPrice;
  if (club.budget < fee) return state;
  const signed: Player = { ...target, id: `${club.id}-signed-${target.id}`, wage: target.wageDemand, listed: false };
  club.roster.push(signed);
  club.budget -= fee;
  club.wageSpend += signed.wage;
  club.squadHarmony = clamp(club.squadHarmony + (target.temperament === "Maverick" || target.temperament === "Moody" ? -3 : 2));
  club.fanSupport = clamp(club.fanSupport + (target.overall >= averageRating(club.roster) ? 3 : 1));
  next.market = next.market.filter((player) => player.id !== playerId);
  next.history.unshift(`Transfer: signed ${target.name} from ${target.sellingClub} for ${money(fee)}.`);
  return autosave(next);
}

export function toggleListed(state: GameState, playerId: string): GameState {
  const next = structuredClone(state) as GameState;
  const club = managerClub(next);
  club.roster = club.roster.map((player) => (player.id === playerId ? { ...player, listed: !player.listed, morale: clamp(player.morale + (player.listed ? 3 : -4)) } : player));
  return autosave(next);
}

export function handleTransferOffer(state: GameState, offerId: string, action: "accept" | "reject" | "ask"): GameState {
  const next = structuredClone(state) as GameState;
  const club = managerClub(next);
  const offer = next.transferOffers.find((item) => item.id === offerId);
  if (!offer) return state;
  const player = club.roster.find((item) => item.id === offer.playerId);
  if (!player) return state;
  if (action === "accept") {
    club.roster = club.roster.filter((item) => item.id !== offer.playerId);
    club.budget += offer.fee;
    club.wageSpend -= player.wage;
    club.fanSupport = clamp(club.fanSupport - (player.favorite || player.overall > averageRating(club.roster) ? 7 : 2));
    club.squadHarmony = clamp(club.squadHarmony - 2);
    next.tactics.lineup = next.tactics.lineup.filter((id) => id !== player.id);
    next.transferOffers = next.transferOffers.filter((item) => item.id !== offerId);
    next.history.unshift(`Transfer: sold ${player.name} to ${offer.fromClub} for ${money(offer.fee)}.`);
  } else if (action === "ask" && offer.status === "new") {
    offer.status = "negotiated";
    offer.fee = Math.round((offer.fee * 1.16) / 50000) * 50000;
    offer.note = "They improved the fee, but may walk away next week.";
  } else {
    next.transferOffers = next.transferOffers.filter((item) => item.id !== offerId);
    player.morale = clamp(player.morale + (action === "reject" ? 2 : 0));
  }
  return autosave(next);
}

export function updateTactics(state: GameState, patch: Partial<GameState["tactics"]>): GameState {
  const next = structuredClone(state) as GameState;
  next.tactics = { ...next.tactics, ...patch };
  const club = managerClub(next);
  if (patch.formation) {
    next.tactics.lineup = autoPickLineup(club.roster, patch.formation);
    next.tactics.bench = club.roster.filter((player) => !next.tactics.lineup.includes(player.id)).sort((a, b) => b.overall - a.overall).slice(0, 7).map((player) => player.id);
  }
  return autosave(next);
}

export function autoLineup(state: GameState): GameState {
  const next = structuredClone(state) as GameState;
  const club = managerClub(next);
  next.tactics.lineup = autoPickLineup(club.roster, next.tactics.formation);
  next.tactics.bench = club.roster.filter((player) => !next.tactics.lineup.includes(player.id)).sort((a, b) => b.overall - a.overall).slice(0, 7).map((player) => player.id);
  return autosave(next);
}

export function endSeasonAndContinue(state: GameState, upgrade: "scouting" | "training" | "youth" | "wages" | "reputation"): GameState {
  const next = structuredClone(state) as GameState;
  const standings = table(next);
  const club = managerClub(next);
  const finish = standings.findIndex((item) => item.id === club.id) + 1;
  next.seasonHistory.unshift({
    season: next.season,
    clubName: club.name,
    finish,
    points: club.stats.points,
    champion: standings[0].name,
    boardConfidence: club.boardConfidence,
    fanSupport: club.fanSupport,
    headline: finish <= club.targetRank ? "Objective met. The board room has actual biscuits again." : "Objective missed. The biscuits were plain.",
  });
  club.budget += Math.max(750000, (13 - finish) * 420000);
  if (upgrade === "scouting") club.facilities.scouting = clamp(club.facilities.scouting + 6, 25, 95);
  if (upgrade === "training") club.facilities.training = clamp(club.facilities.training + 6, 25, 95);
  if (upgrade === "youth") club.facilities.youth = clamp(club.facilities.youth + 6, 25, 95);
  if (upgrade === "wages") club.wageBudget += 65000;
  if (upgrade === "reputation") club.facilities.reputation = clamp(club.facilities.reputation + 5, 25, 95);
  next.season += 1;
  next.week = 1;
  next.clubs = next.clubs.map((team) => ({
    ...team,
    stats: blankStats(),
    boardConfidence: team.id === club.id ? clamp(team.boardConfidence + (finish <= team.targetRank ? 8 : -8)) : team.boardConfidence,
    fanSupport: team.id === club.id ? clamp(team.fanSupport + (finish <= team.targetRank ? 6 : -6)) : team.fanSupport,
    roster: ageSquad(team),
  }));
  const refreshedClub = managerClub(next);
  refreshedClub.roster.push(...youthIntake(next, refreshedClub));
  refreshedClub.wageSpend = refreshedClub.roster.reduce((sum, player) => sum + player.wage, 0);
  next.fixtures = resetSeasonFixtures(next);
  next.market = generateMarket(hashSeed(`${next.seed}-${next.season}-market`), refreshedClub.reputation, 8);
  next.transferOffers = [];
  next.inbox = [
    { id: `season-${next.season}-board`, templateId: "board-style-review", week: 1, season: next.season, resolved: false },
    { id: `season-${next.season}-scout`, templateId: "scout-abroad-trip", week: 1, season: next.season, resolved: false },
  ];
  next.history.unshift(`Season ${next.season} begins. Upgrade chosen: ${upgrade}.`);
  const lined = autoLineup(next);
  next.tactics = lined.tactics;
  return autosave(next);
}

function ageSquad(club: ClubRuntime): Player[] {
  return club.roster.map((player) => ({
    ...player,
    age: player.age + 1,
    contractYears: Math.max(0, player.contractYears - 1),
    overall: clamp(player.overall + (player.age <= 23 && player.overall < player.potential ? 1 : player.age >= 33 ? -1 : 0), 40, 90),
    fitness: clamp(player.fitness + (player.age >= 33 ? -4 : 2)),
    fatigue: clamp(player.fatigue - 18),
    morale: clamp(player.morale + 3),
    appearances: 0,
    goals: 0,
    assists: 0,
    injuryWeeks: 0,
    suspensionWeeks: 0,
  }));
}

function youthIntake(state: GameState, club: ClubRuntime): Player[] {
  return generateMarket(hashSeed(`${state.seed}-${state.season}-${club.id}-youth`), club.facilities.youth, 2).map((player, index) => {
    const { askingPrice: _askingPrice, wageDemand: _wageDemand, sellingClub: _sellingClub, temperament: _temperament, ...rest } = player;
    return {
      ...rest,
      id: `${club.id}-academy-${state.season}-${index}`,
      age: 18 + index,
      wage: 12000 + index * 3000,
      marketValue: 250000 + index * 150000,
      listed: false,
    };
  });
}

function averageRating(roster: Player[]): number {
  return roster.reduce((sum, player) => sum + player.overall, 0) / Math.max(1, roster.length);
}

export function autosave(state: GameState): GameState {
  const saved = { ...state, lastSavedAt: new Date().toISOString() };
  localStorage.setItem("fmlite_autosave", JSON.stringify(saved));
  return saved;
}
