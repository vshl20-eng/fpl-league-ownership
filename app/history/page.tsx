"use client";

import { FormEvent, useState } from "react";

type Player = { id: number; name: string; points: number; position: number; multiplier: number };
type Transfer = { incoming: string; outgoing: string; incomingPoints: number; outgoingPoints: number; difference: number };
type TeamRow = {
  teamId: number; teamName: string; managerName: string; rank: number;
  actualPoints: number; totalPoints: number; captain: string; captainActual: number;
  captainMultiplied: number; captainMultiplier: number; captainDifference: number;
  highestSquad: Player | null; highestXI: Player | null; hypotheticalPoints: number;
  pointsOnBench: number; transfers: Transfer[]; transferDifference: number;
  transferCost: number; activeChip: string | null;
};
type HistoryResult = { leagueName: string; gameweek: number; gameweekName: string; finished: boolean; teams: TeamRow[] };

export default function HistoryPage() {
  const [leagueId, setLeagueId] = useState("");
  const [gw, setGw] = useState("1");
  const [data, setData] = useState<HistoryResult | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadHistory(e?: FormEvent) {
    e?.preventDefault();
    setError(""); setData(null); setSelected(null); setLoading(true);
    try {
      const response = await fetch(`/api/history?leagueId=${encodeURIComponent(leagueId.trim())}&gw=${encodeURIComponent(gw)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load gameweek history.");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally { setLoading(false); }
  }

  const chosen = data?.teams.find(team => team.teamId === selected) ?? null;

  const highlightLeaders = (() => {
    const teams = data?.teams ?? [];
    const bestBy = (field: string, eligible: (team: any) => boolean = () => true) =>
      teams.filter(eligible).reduce<any>((best, team: any) =>
        !best || Number(team[field] ?? 0) > Number(best[field] ?? 0) ? team : best, null);
    const worstBy = (field: string, eligible: (team: any) => boolean = () => true) =>
      teams.filter(eligible).reduce<any>((worst, team: any) =>
        !worst || Number(team[field] ?? 0) < Number(worst[field] ?? 0) ? team : worst, null);
    const hasTransfers = (team: any) =>
      Number(team.transferCount ?? team.transfersMade ?? team.transferInCount ?? 0) > 0 ||
      (Array.isArray(team.transfers) && team.transfers.length > 0);
    const teamLabel = (team: any) => team
      ? `${team.teamName ?? team.name ?? team.entryName ?? `Team ${team.teamId}`}${team.managerName ? ` · ${team.managerName}` : team.playerName ? ` · ${team.playerName}` : ""}`
      : "—";
    return {
      actual: bestBy("actualPoints"),
      hypothetical: bestBy("hypotheticalPoints"),
      bestTransfer: bestBy("transferDifference", hasTransfers),
      worstTransfer: worstBy("transferDifference", (team: any) => hasTransfers(team) && Number(team.transferDifference ?? 0) < 0),
      bench: bestBy("pointsOnBench"),
      teamLabel,
    };
  })();


  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/"><span className="brand-mark">FPL</span><span>League Ownership</span></a>
        <a className="history-nav" href="/">← Ownership analysis</a>
      </header>
      <section className="hero history-hero">
        <div className="eyebrow"><span className="eyebrow-dot" /> MINI-LEAGUE PERFORMANCE</div>
        <h1>Gameweek<br /><em>history.</em></h1>
        <p className="intro">Review every team's gameweek score, captain choice, top scorers and transfer decisions.</p>
      </section>

      <section className="input-card">
        <div className="card-heading"><div><span className="step">01</span><h2>Choose a league and gameweek</h2></div><span className="api-note">FPL DATA</span></div>
        <form onSubmit={loadHistory} className="history-form">
          <label className="field"><span>CLASSIC LEAGUE ID</span><input inputMode="numeric" pattern="[0-9]*" min="1" required placeholder="e.g. 987654" value={leagueId} onChange={e => setLeagueId(e.target.value)} /></label>
          <label className="field"><span>GAMEWEEK</span><select value={gw} onChange={e => setGw(e.target.value)}>{Array.from({length: 38}, (_, i) => <option key={i + 1} value={i + 1}>Gameweek {i + 1}</option>)}</select></label>
          <button className="submit" type="submit" disabled={loading}>{loading ? "Loading history…" : "Show gameweek history →"}</button>
        </form>
        {error && <div className="error" role="alert"><b>Unable to load history</b><span>{error}</span></div>}
        <p className="footnote">History is available for gameweeks in the current FPL season where the API has published picks and scores.</p>
      </section>

      {data && <>
        <section className="results history-results">
          <div className="results-head"><div><div className="eyebrow"><span className="eyebrow-dot" /> {data.gameweekName.toUpperCase()} · {data.finished ? "FINISHED" : "LIVE / IN PROGRESS"}</div><h2>{data.leagueName}</h2><p className="team-subtitle">Select a team below to inspect its captain, scorers and transfers</p></div><div className="league-total"><strong>{data.teams.length}</strong><span>TEAMS</span></div></div>
          <section className="league-highlights">
            <div className="highlights-title">
              <div><h3>League Gameweek Highlights</h3><p>Top performances and transfer outcomes for this gameweek</p></div>
            </div>
            <div className="highlights-grid">
              <div className="highlight-card"><span className="highlight-label">Most actual points</span><strong>{highlightLeaders.actual?.actualPoints ?? "—"} pts</strong><span className="highlight-team">{highlightLeaders.teamLabel(highlightLeaders.actual)}</span></div>
              <div className="highlight-card"><span className="highlight-label">Most hypothetical points</span><strong>{highlightLeaders.hypothetical?.hypotheticalPoints ?? "—"} pts</strong><span className="highlight-team">{highlightLeaders.teamLabel(highlightLeaders.hypothetical)}</span></div>
              <div className="highlight-card"><span className="highlight-label">Best transfers</span><strong>{highlightLeaders.bestTransfer ? `${Number(highlightLeaders.bestTransfer.transferDifference) > 0 ? "+" : ""}${highlightLeaders.bestTransfer.transferDifference} pts` : "—"}</strong><span className="highlight-team">{highlightLeaders.teamLabel(highlightLeaders.bestTransfer)}</span></div>
              <div className="highlight-card highlight-negative"><span className="highlight-label">Worst transfers</span><strong>{highlightLeaders.worstTransfer ? `${highlightLeaders.worstTransfer.transferDifference} pts` : "No negative impact"}</strong><span className="highlight-team">{highlightLeaders.worstTransfer ? highlightLeaders.teamLabel(highlightLeaders.worstTransfer) : "All teams with transfers broke even or gained points"}</span></div>
              <div className="highlight-card"><span className="highlight-label">Most points on bench</span><strong>{highlightLeaders.bench?.pointsOnBench ?? "—"} pts</strong><span className="highlight-team">{highlightLeaders.teamLabel(highlightLeaders.bench)}</span></div>
            </div>
          </section>

          <div className="table-heading"><div><h3>League gameweek table</h3><p>Sorted by cumulative league points</p></div></div>
          <div className="history-table-wrap"><table className="history-table"><thead><tr><th>TEAM</th><th>GW PTS</th><th>TOTAL</th><th>CAPTAIN</th><th>TOP XI</th><th>IF TOP XI CAPTAIN</th></tr></thead>
            <tbody>{data.teams.map(team => <tr key={team.teamId} className={selected === team.teamId ? "selected-history-row" : ""} onClick={() => setSelected(selected === team.teamId ? null : team.teamId)}>
              <td><strong>{team.teamName}</strong><small>{team.managerName}</small></td>
              <td>{team.actualPoints}</td><td>{team.totalPoints.toLocaleString("en-IN")}</td>
              <td>{team.captain}<small>{team.captainMultiplied} ({team.captainActual} actual)</small></td>
              <td>{team.highestXI ? `${team.highestXI.name} · ${team.highestXI.points}` : "—"}</td>
              <td><strong>{team.hypotheticalPoints}</strong></td>
            </tr>)}</tbody></table></div>
        </section>

        {chosen && <section className="input-card team-detail">
          <div className="results-head"><div><div className="eyebrow">TEAM BREAKDOWN</div><h2>{chosen.teamName}</h2><p className="team-subtitle">{chosen.managerName} · League rank #{chosen.rank}</p></div><div className="league-total"><strong>{chosen.actualPoints}</strong><span>GAMEWEEK PTS</span></div></div>
          <div className="history-metrics">
            <div><span>CAPTAIN</span><strong>{chosen.captain}</strong><small>{chosen.captainMultiplied} points ({chosen.captainActual} actual){chosen.captainMultiplier === 3 ? " · Triple Captain" : chosen.captainMultiplier === 2 ? " · Captain" : ""}</small></div>
            <div><span>CAPTAIN DIFFERENCE</span><strong>{chosen.captainDifference > 0 ? "+" : ""}{chosen.captainDifference}</strong><small>Highest XI scorer minus captain, actual points</small></div>
            <div><span>HIGHEST SCORER · SQUAD</span><strong>{chosen.highestSquad?.name ?? "—"} · {chosen.highestSquad?.points ?? 0}</strong><small>{chosen.highestSquad && chosen.highestSquad.position > 11 ? "BENCH" : "Playing XI"}</small></div>
            <div><span>HIGHEST SCORER · XI</span><strong>{chosen.highestXI?.name ?? "—"} · {chosen.highestXI?.points ?? 0}</strong><small>Actual player points, before captain multiplier</small></div>
            <div><span>IF HIGHEST XI SCORER WAS CAPTAIN</span><strong>{chosen.hypotheticalPoints}</strong><small>Actual GW points adjusted for captain choice</small></div>
            <div><span>BENCH / TRANSFER HIT</span><strong>{chosen.pointsOnBench} / -{chosen.transferCost}</strong><small>Bench points · transfer cost</small></div>
          </div>
          <div className="table-heading"><div><h3>Transfers in this gameweek</h3><p>Incoming player's GW points minus outgoing player's GW points</p></div></div>
          {chosen.transfers.length ? <div className="history-table-wrap"><table className="history-table"><thead><tr><th>OUT</th><th>OUT PTS</th><th>IN</th><th>IN PTS</th><th>DIFFERENCE</th></tr></thead><tbody>{chosen.transfers.map((transfer, i) => <tr key={`${transfer.incoming}-${transfer.outgoing}-${i}`}><td>{transfer.outgoing}</td><td>{transfer.outgoingPoints}</td><td>{transfer.incoming}</td><td>{transfer.incomingPoints}</td><td className={transfer.difference >= 0 ? "positive" : "negative"}>{transfer.difference > 0 ? "+" : ""}{transfer.difference}</td></tr>)}</tbody></table></div> : <p className="empty-state">No transfers recorded for this team in this gameweek.</p>}
          <p className="footnote">Net transfer points difference: {chosen.transferDifference > 0 ? "+" : ""}{chosen.transferDifference}. This compares the players' gameweek points; it is not added to the team's official score. Transfer hit: {chosen.transferCost} points.</p>
        </section>}
      </>}
      <footer><div className="footer-rule" /><div><span>FPL LEAGUE OWNERSHIP</span><span>Independent fan-made tool · Not affiliated with the Premier League</span></div></footer>
    </main>
  );
}
