import { useState, type CSSProperties, type ReactNode } from "react";
import { CLUBS, PLAYABLE_CLUB_IDS } from "./data/clubs";
import {
  advanceWeek,
  autoLineup,
  buyMarketPlayer,
  clubById,
  currentManagerFixture,
  endSeasonAndContinue,
  eventTemplate,
  eventText,
  handleTransferOffer,
  isTransferWindow,
  managerClub,
  positionOfClub,
  prepareMatch,
  regularSeasonWeeks,
  resolveEvent,
  resolvePreparedMatch,
  table,
  tacticalIdentities,
  toggleListed,
  trainingFocuses,
  unresolvedInbox,
  updateTactics,
} from "./game/simulation";
import { createNewGame, formationSlots } from "./game/setup";
import { clearSaves, loadAutoSave, loadManualSave, manualSave } from "./game/storage";
import { money } from "./game/random";
import { ClubRuntime, FormationName, GameState, MatchPreview, MatchReport, Player } from "./types";

type Screen = "dashboard" | "inbox" | "squad" | "tactics" | "transfers" | "league" | "club" | "matchday" | "review" | "save";

const screens: { id: Screen; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "inbox", label: "Inbox" },
  { id: "squad", label: "Squad" },
  { id: "tactics", label: "Tactics" },
  { id: "transfers", label: "Transfers" },
  { id: "league", label: "League" },
  { id: "club", label: "Club" },
  { id: "matchday", label: "Matchday" },
  { id: "review", label: "Review" },
  { id: "save", label: "Save" },
];

export default function App() {
  const [game, setGame] = useState<GameState | undefined>(() => loadAutoSave());
  const [screen, setScreen] = useState<Screen>("dashboard");
  const [preview, setPreview] = useState<MatchPreview | undefined>();
  const [report, setReport] = useState<MatchReport | undefined>();
  const autosave = loadAutoSave();

  if (!game) {
    return <StartScreen autosave={autosave} onContinue={() => autosave && setGame(autosave)} onNew={(clubId) => setGame(createNewGame(clubId))} />;
  }

  const club = managerClub(game);
  const fixture = currentManagerFixture(game);
  const seasonDone = game.week >= regularSeasonWeeks(game) && Boolean(fixture?.played);

  const commit = (next: GameState) => {
    setGame(next);
    setPreview(undefined);
  };

  return (
    <div className="football-grain min-h-screen">
      <header className="match-strip sticky top-0 z-20 border-b border-emerald-900/10 bg-pitch text-white shadow-panel">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Crest club={club} size="lg" />
            <div>
              <p className="text-sm uppercase tracking-wide text-emerald-100">Football Manager Lite</p>
              <h1 className="text-2xl font-black leading-tight">{club.name}</h1>
              <p className="text-sm text-emerald-50">Season {game.season}, Week {game.week} · Position {positionOfClub(game, club.id)} · {club.nickname}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Metric label="Board" value={club.boardConfidence} />
            <Metric label="Fans" value={club.fanSupport} />
            <Metric label="Room" value={club.squadHarmony} />
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-6 pb-3">
          {screens.map((item) => (
            <button
              key={item.id}
              onClick={() => setScreen(item.id)}
              className={`rounded-md px-4 py-2 text-sm font-bold transition ${screen === item.id ? "bg-white text-ink" : "bg-white/12 text-white hover:bg-white/20"}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6">
        {game.gameOver && <Panel tone="danger"><b>Sacked:</b> {game.gameOver}</Panel>}
        {screen === "dashboard" && <Dashboard game={game} setScreen={setScreen} onAdvance={() => commit(advanceWeek(game))} />}
        {screen === "inbox" && <Inbox game={game} onChoose={(id, choice) => commit(resolveEvent(game, id, choice))} />}
        {screen === "squad" && <Squad game={game} onToggleListed={(id) => commit(toggleListed(game, id))} />}
        {screen === "tactics" && <Tactics game={game} onPatch={(patch) => commit(updateTactics(game, patch))} onAuto={() => commit(autoLineup(game))} />}
        {screen === "transfers" && <Transfers game={game} onBuy={(id, negotiate) => commit(buyMarketPlayer(game, id, negotiate))} onOffer={(id, action) => commit(handleTransferOffer(game, id, action))} />}
        {screen === "league" && <League game={game} />}
        {screen === "club" && <Club game={game} />}
        {screen === "matchday" && (
          <Matchday
            game={game}
            preview={preview}
            report={report}
            onPreview={() => {
              setReport(undefined);
              setPreview(prepareMatch(game));
            }}
            onResolve={(choice) => {
              if (!preview) return;
              const resolved = resolvePreparedMatch(game, preview, choice);
              setReport(resolved.report);
              setGame(resolved.state);
              setPreview(undefined);
            }}
            onAdvance={() => {
              setReport(undefined);
              commit(advanceWeek(game));
            }}
          />
        )}
        {screen === "review" && <SeasonReview game={game} seasonDone={seasonDone} onContinue={(upgrade) => commit(endSeasonAndContinue(game, upgrade))} />}
        {screen === "save" && <SaveLoad game={game} onSave={() => setGame(manualSave(game))} onLoad={(save) => save && setGame(save)} onClear={() => { clearSaves(); setGame(undefined); }} />}
      </main>
    </div>
  );
}

function StartScreen({ autosave, onContinue, onNew }: { autosave?: GameState; onContinue: () => void; onNew: (clubId: string) => void }) {
  const playable = CLUBS.filter((club) => PLAYABLE_CLUB_IDS.includes(club.id));
  return (
    <div className="football-grain min-h-screen px-8 py-8">
      <div className="mx-auto max-w-7xl">
        <section className="match-strip rounded-lg bg-pitch p-8 text-white shadow-panel">
          <p className="text-sm font-bold uppercase text-emerald-100">Belgian Road to Glory</p>
          <h1 className="mt-2 max-w-4xl text-5xl font-black leading-tight">Football Manager Lite</h1>
          <p className="mt-4 max-w-3xl text-xl text-emerald-50">Choose a fictional Belgian-inspired club, handle the dressing room, survive the boardroom, and chase a title through fast weekly decisions.</p>
          <div className="mt-6 flex gap-3">
            {autosave && <button className="rounded-md bg-white px-5 py-3 font-black text-ink" onClick={onContinue}>Continue Autosave</button>}
            <a className="rounded-md bg-white/15 px-5 py-3 font-black text-white" href="#clubs">Choose Club</a>
          </div>
        </section>

        <h2 id="clubs" className="mt-8 text-2xl font-black">Choose your club</h2>
        <div className="mt-4 grid grid-cols-3 gap-4">
          {playable.map((club) => (
            <button key={club.id} onClick={() => onNew(club.id)} className="rounded-lg border border-emerald-900/10 bg-white p-5 text-left shadow-panel transition hover:-translate-y-0.5 hover:border-emerald-600">
              <div className="flex items-center gap-4">
                <Crest club={club} />
                <div>
                  <h3 className="text-xl font-black">{club.name}</h3>
                  <p className="text-sm font-bold text-emerald-700">{club.difficulty} · Target {ordinal(club.targetRank)}</p>
                </div>
              </div>
              <p className="mt-4 text-base leading-relaxed text-zinc-700">{club.identity}</p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <Stat label="Budget" value={money(club.startingBudget)} />
                <Stat label="Youth" value={club.youthQuality} />
                <Stat label="Scouting" value={club.scoutingQuality} />
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Crest({ club, size = "md" }: { club: Pick<ClubRuntime, "name" | "primaryColor" | "secondaryColor">; size?: "md" | "lg" }) {
  const initials = club.name.split(" ").map((part) => part[0]).slice(0, 2).join("");
  const dimension = size === "lg" ? "h-16 w-16 text-xl" : "h-14 w-14 text-lg";
  return (
    <div className={`${dimension} flex shrink-0 items-center justify-center rounded-md border-2 border-white/70 font-black shadow`} style={{ background: `linear-gradient(135deg, ${club.primaryColor}, ${club.secondaryColor})`, color: "#fff" }}>
      {initials}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-md bg-white/12 px-3 py-2"><span className="block text-xs text-emerald-100">{label}</span><b>{value}</b></div>;
}

function Panel({ children, tone = "normal" }: { children: ReactNode; tone?: "normal" | "danger" | "good" }) {
  const style = tone === "danger" ? "border-red-200 bg-red-50" : tone === "good" ? "border-emerald-200 bg-emerald-50" : "border-emerald-900/10 bg-white";
  return <section className={`mb-5 rounded-lg border ${style} p-5 shadow-panel`}>{children}</section>;
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="rounded-md bg-chalk p-3"><p className="text-xs font-bold uppercase text-zinc-500">{label}</p><p className="mt-1 text-lg font-black text-ink">{value}</p></div>;
}

function Meter({ label, value }: { label: string; value: number }) {
  return <div><div className="mb-1 flex justify-between text-sm font-bold"><span>{label}</span><span>{value}/100</span></div><div className="meter h-3 rounded-md" style={{ "--value": `${value}%` } as CSSProperties} /></div>;
}

function ordinal(n: number) {
  return `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
}

function Dashboard({ game, setScreen, onAdvance }: { game: GameState; setScreen: (screen: Screen) => void; onAdvance: () => void }) {
  const club = managerClub(game);
  const fixture = currentManagerFixture(game);
  const opponent = fixture ? clubById(game, fixture.homeId === club.id ? fixture.awayId : fixture.homeId) : undefined;
  const alerts = club.roster.filter((player) => player.injuryWeeks > 0 || player.suspensionWeeks > 0).slice(0, 4);
  const unresolved = unresolvedInbox(game);
  const canAdvance = !fixture || fixture.played;
  return (
    <div className="grid grid-cols-[1.35fr_0.85fr] gap-6">
      <Panel>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase text-emerald-700">This week</p>
            <h2 className="mt-1 text-3xl font-black">{fixture ? `${club.name} ${fixture.homeId === club.id ? "vs" : "at"} ${opponent?.name}` : "No match scheduled"}</h2>
            <p className="mt-2 max-w-2xl text-zinc-700">{club.boardExpectation}</p>
          </div>
          <Crest club={opponent ?? club} />
        </div>
        <div className="mt-6 grid grid-cols-4 gap-3">
          <Stat label="Budget" value={money(club.budget)} />
          <Stat label="League" value={ordinal(positionOfClub(game, club.id))} />
          <Stat label="Form" value={club.stats.form.join(" ") || "Fresh"} />
          <Stat label="Window" value={isTransferWindow(game) ? "Open" : "Closed"} />
        </div>
        <div className="mt-6 grid grid-cols-3 gap-4">
          <button className="rounded-md bg-pitch px-5 py-4 text-left font-black text-white" onClick={() => setScreen("inbox")}>Handle inbox ({unresolved.length})</button>
          <button className="rounded-md bg-canal px-5 py-4 text-left font-black text-white" onClick={() => setScreen("tactics")}>Set lineup</button>
          <button className="rounded-md bg-ember px-5 py-4 text-left font-black text-white" onClick={() => setScreen("matchday")}>Go to matchday</button>
        </div>
      </Panel>
      <div>
        <Panel>
          <h3 className="text-xl font-black">Pressure</h3>
          <div className="mt-4 space-y-4">
            <Meter label="Board Confidence" value={club.boardConfidence} />
            <Meter label="Fan Support" value={club.fanSupport} />
            <Meter label="Dressing Room" value={club.squadHarmony} />
          </div>
        </Panel>
        <Panel>
          <h3 className="text-xl font-black">Alerts</h3>
          <div className="mt-3 space-y-2">
            {alerts.length ? alerts.map((player) => <p key={player.id} className="rounded-md bg-red-50 p-3 text-sm font-bold text-red-800">{player.name}: {player.injuryWeeks ? `${player.injuryWeeks} weeks injured` : `${player.suspensionWeeks} week suspended`}</p>) : <p className="text-zinc-600">No injuries or suspensions. Enjoy it while football allows it.</p>}
          </div>
        </Panel>
        <button disabled={!canAdvance} onClick={onAdvance} className={`w-full rounded-md px-5 py-4 font-black ${canAdvance ? "bg-ink text-white" : "bg-zinc-300 text-zinc-600"}`}>
          {canAdvance ? "Advance to next week" : "Play your match first"}
        </button>
      </div>
    </div>
  );
}

function Inbox({ game, onChoose }: { game: GameState; onChoose: (id: string, choice: number) => void }) {
  const events = game.inbox.slice().reverse();
  return (
    <div>
      <Panel>
        <h2 className="text-3xl font-black">Inbox & Events</h2>
        <p className="mt-2 text-zinc-700">Resolve what matters, or carry the noise into matchday. Choices are clear, consequences are not always perfectly polite.</p>
      </Panel>
      <div className="grid grid-cols-2 gap-5">
        {events.map((event) => {
          const template = eventTemplate(event.templateId);
          return (
            <section key={event.id} className={`rounded-lg border p-5 shadow-panel ${event.resolved ? "border-zinc-200 bg-zinc-50 opacity-75" : "border-emerald-900/10 bg-white"}`}>
              <p className="text-xs font-black uppercase text-emerald-700">{template.category} · Week {event.week}</p>
              <h3 className="mt-1 text-xl font-black">{template.title}</h3>
              <p className="mt-3 leading-relaxed text-zinc-700">{eventText(game, event)}</p>
              {event.resolved ? (
                <p className="mt-4 rounded-md bg-chalk p-3 font-bold">{event.resultText}</p>
              ) : (
                <div className="mt-4 space-y-2">
                  {template.choices.map((choice, index) => (
                    <button key={choice.label} onClick={() => onChoose(event.id, index)} className="w-full rounded-md border border-emerald-900/10 bg-chalk p-3 text-left hover:border-emerald-600">
                      <b>{choice.label}</b>
                      <span className="block text-sm text-zinc-600">{choice.detail}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Squad({ game, onToggleListed }: { game: GameState; onToggleListed: (id: string) => void }) {
  const club = managerClub(game);
  const sorted = [...club.roster].sort((a, b) => b.overall - a.overall);
  return (
    <div>
      <Panel>
        <h2 className="text-3xl font-black">Squad Review</h2>
        <p className="mt-2 text-zinc-700">Readable cards over a spreadsheet wall. Fitness, fatigue, morale, contracts, and listing status all feed into results.</p>
      </Panel>
      <div className="grid grid-cols-3 gap-4">
        {sorted.map((player) => <PlayerCard key={player.id} player={player} onToggleListed={() => onToggleListed(player.id)} />)}
      </div>
    </div>
  );
}

function PlayerCard({ player, onToggleListed }: { player: Player; onToggleListed?: () => void }) {
  return (
    <article className="rounded-lg border border-emerald-900/10 bg-white p-4 shadow-panel">
      <div className="flex justify-between gap-3">
        <div>
          <h3 className="text-lg font-black">{player.name}</h3>
          <p className="text-sm font-bold text-emerald-700">{player.primaryPosition}{player.secondaryPosition ? ` / ${player.secondaryPosition}` : ""} · {player.age} · {player.nationality}</p>
        </div>
        <div className="rounded-md bg-ink px-3 py-2 text-center text-white"><span className="block text-xs">OVR</span><b>{player.overall}</b></div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <Stat label="Pot" value={player.potential} />
        <Stat label="Form" value={player.form} />
        <Stat label="Morale" value={player.morale} />
        <Stat label="Fit" value={player.fitness} />
        <Stat label="Fatigue" value={player.fatigue} />
        <Stat label="Value" value={money(player.marketValue)} />
      </div>
      <p className="mt-3 text-sm text-zinc-600">{player.traits.join(" · ")} · {player.contractYears} yrs · {money(player.wage)}/wk</p>
      {(player.injuryWeeks > 0 || player.suspensionWeeks > 0) && <p className="mt-2 rounded-md bg-red-50 p-2 text-sm font-bold text-red-800">{player.injuryWeeks ? `${player.injuryWeeks} weeks injured` : `${player.suspensionWeeks} week suspended`}</p>}
      {onToggleListed && <button onClick={onToggleListed} className={`mt-3 w-full rounded-md px-3 py-2 font-bold ${player.listed ? "bg-ember text-white" : "bg-chalk text-ink"}`}>{player.listed ? "Listed for transfer" : "List for transfer"}</button>}
    </article>
  );
}

function Tactics({ game, onPatch, onAuto }: { game: GameState; onPatch: (patch: Partial<GameState["tactics"]>) => void; onAuto: () => void }) {
  const club = managerClub(game);
  const healthy = club.roster.filter((player) => player.injuryWeeks <= 0 && player.suspensionWeeks <= 0);
  const formations = Object.keys(formationSlots) as FormationName[];
  const setLineup = (index: number, playerId: string) => {
    const next = [...game.tactics.lineup];
    next[index] = playerId;
    onPatch({ lineup: next });
  };
  return (
    <div className="grid grid-cols-[0.8fr_1.2fr] gap-6">
      <Panel>
        <h2 className="text-3xl font-black">Tactics</h2>
        <div className="mt-5 space-y-4">
          <label className="block font-bold">Formation<select value={game.tactics.formation} onChange={(e) => onPatch({ formation: e.target.value as FormationName })} className="mt-1 w-full rounded-md border p-3">{formations.map((f) => <option key={f}>{f}</option>)}</select></label>
          <label className="block font-bold">Tactical identity<select value={game.tactics.identity} onChange={(e) => onPatch({ identity: e.target.value as GameState["tactics"]["identity"] })} className="mt-1 w-full rounded-md border p-3">{tacticalIdentities.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="block font-bold">Training focus<select value={game.tactics.trainingFocus} onChange={(e) => onPatch({ trainingFocus: e.target.value as GameState["tactics"]["trainingFocus"] })} className="mt-1 w-full rounded-md border p-3">{trainingFocuses.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="block font-bold">Captain<select value={game.tactics.captainId} onChange={(e) => onPatch({ captainId: e.target.value })} className="mt-1 w-full rounded-md border p-3">{healthy.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
          <label className="block font-bold">Set-piece taker<select value={game.tactics.setPieceTakerId} onChange={(e) => onPatch({ setPieceTakerId: e.target.value })} className="mt-1 w-full rounded-md border p-3">{healthy.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
          <button onClick={onAuto} className="w-full rounded-md bg-pitch px-4 py-3 font-black text-white">Auto-pick best XI</button>
        </div>
      </Panel>
      <Panel>
        <h3 className="text-2xl font-black">Starting XI</h3>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {formationSlots[game.tactics.formation].map((slot, index) => (
            <label key={`${slot}-${index}`} className="rounded-md bg-chalk p-3 font-bold">
              {slot} {index + 1}
              <select value={game.tactics.lineup[index] ?? ""} onChange={(e) => setLineup(index, e.target.value)} className="mt-1 w-full rounded-md border bg-white p-2">
                {club.roster.map((player) => <option value={player.id} key={player.id} disabled={(player.injuryWeeks > 0 || player.suspensionWeeks > 0) && game.tactics.lineup[index] !== player.id}>{player.name} · {player.primaryPosition} · {player.overall}{player.injuryWeeks ? " · INJ" : player.suspensionWeeks ? " · SUS" : ""}</option>)}
              </select>
            </label>
          ))}
        </div>
        <h3 className="mt-6 text-xl font-black">Bench</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {game.tactics.bench.map((id) => {
            const player = club.roster.find((item) => item.id === id);
            return player ? <span key={id} className="rounded-md bg-white px-3 py-2 text-sm font-bold shadow">{player.name} · {player.primaryPosition}</span> : null;
          })}
        </div>
      </Panel>
    </div>
  );
}

function Transfers({ game, onBuy, onOffer }: { game: GameState; onBuy: (id: string, negotiate: boolean) => void; onOffer: (id: string, action: "accept" | "reject" | "ask") => void }) {
  const club = managerClub(game);
  return (
    <div>
      <Panel>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-black">Transfers</h2>
            <p className="mt-2 text-zinc-700">{isTransferWindow(game) ? "Window open. Buy carefully, sell bravely, and watch the dressing room." : "Window closed. You can still list players and review the market."}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Budget" value={money(club.budget)} />
            <Stat label="Wages" value={`${money(club.wageSpend)}/${money(club.wageBudget)}`} />
          </div>
        </div>
      </Panel>
      <div className="grid grid-cols-[1fr_0.9fr] gap-6">
        <Panel>
          <h3 className="text-2xl font-black">Shortlist</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {game.market.map((player) => (
              <article key={player.id} className="rounded-lg border border-emerald-900/10 bg-chalk p-4">
                <h4 className="text-lg font-black">{player.name}</h4>
                <p className="text-sm font-bold text-emerald-700">{player.primaryPosition} · {player.age} · {player.temperament}</p>
                <div className="mt-3 grid grid-cols-3 gap-2"><Stat label="OVR" value={player.overall} /><Stat label="POT" value={player.potential} /><Stat label="Fee" value={money(player.askingPrice)} /></div>
                <p className="mt-2 text-sm text-zinc-600">{player.sellingClub} · wage {money(player.wageDemand)}/wk · {player.traits.join(", ")}</p>
                <div className="mt-3 flex gap-2">
                  <button disabled={!isTransferWindow(game) || club.budget < player.askingPrice} onClick={() => onBuy(player.id, false)} className="rounded-md bg-pitch px-3 py-2 font-bold text-white disabled:bg-zinc-300">Buy</button>
                  <button disabled={!isTransferWindow(game) || club.budget < player.askingPrice * 0.92} onClick={() => onBuy(player.id, true)} className="rounded-md bg-canal px-3 py-2 font-bold text-white disabled:bg-zinc-300">Negotiate</button>
                </div>
              </article>
            ))}
          </div>
        </Panel>
        <Panel>
          <h3 className="text-2xl font-black">Outgoing Offers</h3>
          <div className="mt-4 space-y-3">
            {game.transferOffers.length ? game.transferOffers.map((offer) => {
              const player = club.roster.find((item) => item.id === offer.playerId);
              return (
                <article key={offer.id} className="rounded-md bg-chalk p-4">
                  <h4 className="font-black">{offer.fromClub} bid {money(offer.fee)}</h4>
                  <p className="text-sm text-zinc-700">For {player?.name}. {offer.note}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => onOffer(offer.id, "accept")} className="rounded-md bg-pitch px-3 py-2 font-bold text-white">Accept</button>
                    <button onClick={() => onOffer(offer.id, "ask")} className="rounded-md bg-brass px-3 py-2 font-bold text-ink">Ask more</button>
                    <button onClick={() => onOffer(offer.id, "reject")} className="rounded-md bg-ember px-3 py-2 font-bold text-white">Reject</button>
                  </div>
                </article>
              );
            }) : <p className="text-zinc-600">No bids on the fax machine. The fax machine is decorative, but still.</p>}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function League({ game }: { game: GameState }) {
  const rows = table(game);
  const weekFixtures = game.fixtures.filter((fixture) => fixture.week === game.week);
  return (
    <div className="grid grid-cols-[1fr_0.8fr] gap-6">
      <Panel>
        <h2 className="text-3xl font-black">League Table</h2>
        <div className="mt-4 overflow-hidden rounded-lg border border-emerald-900/10">
          <div className="grid grid-cols-[48px_1fr_60px_60px_80px] bg-ink px-4 py-3 text-sm font-black text-white">
            <span>#</span><span>Club</span><span>Pts</span><span>GD</span><span>Form</span>
          </div>
          {rows.map((club, index) => (
            <div key={club.id} className={`grid grid-cols-[48px_1fr_60px_60px_80px] items-center px-4 py-3 ${club.id === game.managerClubId ? "bg-emerald-50 font-black" : "bg-white"} border-t border-emerald-900/10`}>
              <span>{index + 1}</span>
              <span className="flex items-center gap-3"><Crest club={club} /> {club.name}</span>
              <span>{club.stats.points}</span>
              <span>{club.stats.goalsFor - club.stats.goalsAgainst}</span>
              <span>{club.stats.form.join("") || "-"}</span>
            </div>
          ))}
        </div>
      </Panel>
      <Panel>
        <h3 className="text-2xl font-black">Week {game.week} Fixtures</h3>
        <div className="mt-4 space-y-3">
          {weekFixtures.map((fixture) => {
            const home = clubById(game, fixture.homeId);
            const away = clubById(game, fixture.awayId);
            return <p key={fixture.id} className="rounded-md bg-chalk p-3 font-bold">{home.name} {fixture.played ? `${fixture.homeGoals}-${fixture.awayGoals}` : "vs"} {away.name}</p>;
          })}
        </div>
      </Panel>
    </div>
  );
}

function Club({ game }: { game: GameState }) {
  const club = managerClub(game);
  return (
    <div className="grid grid-cols-[0.9fr_1.1fr] gap-6">
      <Panel>
        <div className="flex items-center gap-4"><Crest club={club} size="lg" /><div><h2 className="text-3xl font-black">{club.name}</h2><p className="font-bold text-emerald-700">{club.city} · {club.nickname}</p></div></div>
        <p className="mt-5 leading-relaxed text-zinc-700">{club.identity}</p>
        <div className="mt-5 space-y-4">
          <Meter label="Board Confidence" value={club.boardConfidence} />
          <Meter label="Fan Support" value={club.fanSupport} />
          <Meter label="Dressing Room" value={club.squadHarmony} />
        </div>
      </Panel>
      <Panel>
        <h3 className="text-2xl font-black">Club Progression</h3>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat label="Youth Academy" value={club.facilities.youth} />
          <Stat label="Scouting" value={club.facilities.scouting} />
          <Stat label="Training" value={club.facilities.training} />
          <Stat label="Reputation" value={club.facilities.reputation} />
          <Stat label="Budget" value={money(club.budget)} />
          <Stat label="Wage Budget" value={money(club.wageBudget)} />
        </div>
        <h3 className="mt-6 text-xl font-black">Board brief</h3>
        <p className="mt-2 rounded-md bg-chalk p-4 text-zinc-700">{club.boardExpectation}</p>
        <h3 className="mt-4 text-xl font-black">Fan mood</h3>
        <p className="mt-2 rounded-md bg-chalk p-4 text-zinc-700">{club.fanExpectation}</p>
      </Panel>
      <Panel>
        <h3 className="text-2xl font-black">Recent History</h3>
        <div className="mt-4 space-y-2">
          {game.history.slice(0, 8).map((line, index) => <p key={index} className="rounded-md bg-chalk p-3 text-sm font-bold">{line}</p>)}
        </div>
      </Panel>
      <Panel>
        <h3 className="text-2xl font-black">Season Records</h3>
        <div className="mt-4 space-y-2">
          {game.seasonHistory.length ? game.seasonHistory.map((record) => <p key={record.season} className="rounded-md bg-chalk p-3 font-bold">Season {record.season}: {ordinal(record.finish)}, {record.points} pts. Champion: {record.champion}. {record.headline}</p>) : <p className="text-zinc-600">No completed seasons yet.</p>}
        </div>
      </Panel>
    </div>
  );
}

function Matchday({ game, preview, report, onPreview, onResolve, onAdvance }: { game: GameState; preview?: MatchPreview; report?: MatchReport; onPreview: () => void; onResolve: (choice: string) => void; onAdvance: () => void }) {
  const fixture = currentManagerFixture(game);
  const club = managerClub(game);
  if (!fixture) return <Panel><h2 className="text-3xl font-black">No Match This Week</h2></Panel>;
  const home = clubById(game, fixture.homeId);
  const away = clubById(game, fixture.awayId);
  const opponent = fixture.homeId === club.id ? away : home;
  if (fixture.played && !report) {
    return (
      <Panel tone="good">
        <h2 className="text-3xl font-black">Match already played</h2>
        <p className="mt-2 text-zinc-700">{home.name} {fixture.homeGoals}-{fixture.awayGoals} {away.name}</p>
        {game.week < regularSeasonWeeks(game) ? <button onClick={onAdvance} className="mt-5 rounded-md bg-ink px-5 py-3 font-black text-white">Advance to next week</button> : <p className="mt-4 font-bold">Season complete. Open Season Review.</p>}
      </Panel>
    );
  }
  return (
    <div className="grid grid-cols-[0.75fr_1.25fr] gap-6">
      <Panel>
        <p className="text-sm font-black uppercase text-emerald-700">Matchday {game.week}</p>
        <h2 className="mt-1 text-3xl font-black">{home.name} vs {away.name}</h2>
        <p className="mt-3 text-zinc-700">Opponent: {opponent.identity}</p>
        <div className="mt-5 grid grid-cols-2 gap-3"><Stat label="Your tactic" value={game.tactics.identity} /><Stat label="Training" value={game.tactics.trainingFocus} /></div>
        {!preview && !report && <button onClick={onPreview} className="mt-5 w-full rounded-md bg-pitch px-5 py-4 font-black text-white">Start match</button>}
      </Panel>
      <Panel>
        {!preview && !report && <p className="text-zinc-700">Start the match to see the pre-match outlook, first-half commentary, then choose your halftime intervention.</p>}
        {preview && (
          <div>
            <h3 className="text-2xl font-black">Half-time: {home.name} {preview.halfTimeScore[0]}-{preview.halfTimeScore[1]} {away.name}</h3>
            <p className="mt-3 rounded-md bg-chalk p-4">{preview.outlook}</p>
            <p className="mt-3 rounded-md bg-chalk p-4">{preview.tacticalNote}</p>
            <Timeline lines={preview.firstHalf} />
            <h4 className="mt-5 text-xl font-black">Halftime choice</h4>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {["Stay calm", "Demand more", "Go more defensive", "Go more attacking", "Make a key substitution"].map((choice) => <button key={choice} onClick={() => onResolve(choice)} className="rounded-md bg-ink px-4 py-3 font-black text-white">{choice}</button>)}
            </div>
          </div>
        )}
        {report && (
          <div>
            <h3 className="text-2xl font-black">Full time: {home.name} {report.score[0]}-{report.score[1]} {away.name}</h3>
            <p className="mt-3 rounded-md bg-chalk p-4 font-bold">{report.summary}</p>
            <Timeline lines={[...report.firstHalf, ...report.secondHalf]} />
            <h4 className="mt-5 text-xl font-black">Player ratings</h4>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {report.ratings.slice(0, 8).map((rating) => {
                const player = club.roster.find((item) => item.id === rating.playerId);
                return <p key={rating.playerId} className="rounded-md bg-chalk p-3 font-bold">{player?.name}: {rating.rating} · {rating.note}</p>;
              })}
            </div>
            <div className="mt-4 flex gap-2">{report.consequences.map((line) => <span key={line} className="rounded-md bg-emerald-50 px-3 py-2 font-bold text-emerald-900">{line}</span>)}</div>
            {game.week < regularSeasonWeeks(game) ? <button onClick={onAdvance} className="mt-5 rounded-md bg-pitch px-5 py-3 font-black text-white">Advance to next week</button> : <p className="mt-5 font-black">Season complete. Open Season Review.</p>}
          </div>
        )}
      </Panel>
    </div>
  );
}

function Timeline({ lines }: { lines: string[] }) {
  return <div className="mt-4 space-y-2">{lines.map((line, index) => <p key={`${line}-${index}`} className="rounded-md border border-emerald-900/10 bg-white p-3 font-bold">{line}</p>)}</div>;
}

function SeasonReview({ game, seasonDone, onContinue }: { game: GameState; seasonDone: boolean; onContinue: (upgrade: "scouting" | "training" | "youth" | "wages" | "reputation") => void }) {
  const club = managerClub(game);
  const standings = table(game);
  const finish = positionOfClub(game, club.id);
  if (!seasonDone) {
    return (
      <Panel>
        <h2 className="text-3xl font-black">Season Review</h2>
        <p className="mt-2 text-zinc-700">Complete the {regularSeasonWeeks(game)}-match regular season to unlock the board review, upgrades, youth intake, and next season rollover.</p>
      </Panel>
    );
  }
  const upgrades: { id: "scouting" | "training" | "youth" | "wages" | "reputation"; title: string; text: string }[] = [
    { id: "scouting", title: "Upgrade Scouting", text: "Better reports and stronger transfer shortlists." },
    { id: "training", title: "Upgrade Training", text: "Improved development and slightly safer workloads." },
    { id: "youth", title: "Upgrade Youth Academy", text: "Better youth intakes and faster young-player growth." },
    { id: "wages", title: "Increase Wage Budget", text: "More room to keep stars and sign useful players." },
    { id: "reputation", title: "Boost Reputation", text: "Slightly stronger transfer pull and board patience." },
  ];
  return (
    <div>
      <Panel tone={finish <= club.targetRank ? "good" : "danger"}>
        <h2 className="text-3xl font-black">Season {game.season} Review</h2>
        <p className="mt-2 text-xl font-bold">{club.name} finished {ordinal(finish)} with {club.stats.points} points. Champion: {standings[0].name}.</p>
        <p className="mt-2 text-zinc-700">{finish <= club.targetRank ? "Objective met. The board room has actual biscuits again." : "Objective missed. The biscuits were plain."}</p>
      </Panel>
      <div className="grid grid-cols-5 gap-3">
        {upgrades.map((upgrade) => (
          <button key={upgrade.id} onClick={() => onContinue(upgrade.id)} className="rounded-lg border border-emerald-900/10 bg-white p-4 text-left shadow-panel hover:border-emerald-600">
            <h3 className="text-lg font-black">{upgrade.title}</h3>
            <p className="mt-2 text-sm text-zinc-700">{upgrade.text}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function SaveLoad({ game, onSave, onLoad, onClear }: { game: GameState; onSave: () => void; onLoad: (save?: GameState) => void; onClear: () => void }) {
  const manual = loadManualSave();
  const auto = loadAutoSave();
  return (
    <div className="grid grid-cols-2 gap-6">
      <Panel>
        <h2 className="text-3xl font-black">Save / Load</h2>
        <p className="mt-2 text-zinc-700">Autosave runs after major actions. Manual save gives you a separate slot.</p>
        <div className="mt-5 flex gap-3">
          <button onClick={onSave} className="rounded-md bg-pitch px-5 py-3 font-black text-white">Manual save</button>
          <button onClick={() => onLoad(manual)} disabled={!manual} className="rounded-md bg-canal px-5 py-3 font-black text-white disabled:bg-zinc-300">Load manual</button>
          <button onClick={() => onLoad(auto)} disabled={!auto} className="rounded-md bg-ink px-5 py-3 font-black text-white disabled:bg-zinc-300">Load autosave</button>
        </div>
        <button onClick={onClear} className="mt-5 rounded-md bg-ember px-5 py-3 font-black text-white">Clear saves and return to title</button>
      </Panel>
      <Panel>
        <h3 className="text-2xl font-black">Current slot</h3>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat label="Club" value={managerClub(game).name} />
          <Stat label="Season" value={game.season} />
          <Stat label="Week" value={game.week} />
          <Stat label="Last saved" value={game.lastSavedAt ? new Date(game.lastSavedAt).toLocaleString() : "Now"} />
        </div>
      </Panel>
    </div>
  );
}
