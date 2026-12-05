import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const API = "https://fantasy.premierleague.com/api/";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; FPLLeagueOwnership/1.0)",
  Accept: "application/json",
};

async function getJson(path: string) {
  const response = await fetch(`${API}${path}`, {
    headers: HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    const error = new Error(`FPL API returned ${response.status} for ${path}`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return response.json();
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const output = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (true) {
        const index = next++;
        if (index >= items.length) return;
        output[index] = await worker(items[index]);
      }
    }),
  );
  return output;
}

export async function GET(request: NextRequest) {
  try {
    const leagueId = (request.nextUrl.searchParams.get("leagueId") ?? "").trim();
    const gameweek = Number(request.nextUrl.searchParams.get("gw"));
    if (!/^[1-9]\d{0,11}$/.test(leagueId)) {
      return NextResponse.json({ error: "Enter a valid numeric Classic League ID." }, { status: 400 });
    }
    if (!Number.isInteger(gameweek) || gameweek < 1 || gameweek > 50) {
      return NextResponse.json({ error: "Choose a valid gameweek." }, { status: 400 });
    }

    const [bootstrap, firstPage, live] = await Promise.all([
      getJson("bootstrap-static/"),
      getJson(`leagues-classic/${leagueId}/standings/`),
      getJson(`event/${gameweek}/live/`).catch(() => ({ elements: [] })),
    ]);

    const event = (bootstrap.events ?? []).find((item: any) => Number(item.id) === gameweek);
    if (!event) {
      return NextResponse.json({ error: `Gameweek ${gameweek} is not available in the current season.` }, { status: 404 });
    }

    const members: any[] = [...(firstPage.standings?.results ?? [])];
    let page = 2;
    let hasNext = Boolean(firstPage.standings?.has_next);
    while (hasNext) {
      if (page > 200) throw new Error("This league has an unexpectedly large number of pages.");
      const pageData = await getJson(`leagues-classic/${leagueId}/standings/?page_standings=${page}`);
      members.push(...(pageData.standings?.results ?? []));
      hasNext = Boolean(pageData.standings?.has_next);
      page += 1;
    }
    const uniqueMembers = Array.from(new Map(members.map((member: any) => [member.entry, member])).values());
    if (!uniqueMembers.length) throw new Error("No teams were found in this Classic League.");

    const livePoints = new Map<number, number>(
      (live.elements ?? []).map((item: any) => [Number(item.id), Number(item.stats?.total_points ?? 0)]),
    );
    const players = new Map<number, any>(
      (bootstrap.elements ?? []).map((player: any) => [Number(player.id), player]),
    );

    const teamRows = await mapWithConcurrency(uniqueMembers, 5, async (member: any) => {
      const [picksResult, historyResult, transfersResult] = await Promise.all([
        getJson(`entry/${member.entry}/event/${gameweek}/picks/`),
        getJson(`entry/${member.entry}/history/`),
        getJson(`entry/${member.entry}/transfers/`),
      ]);

      const picks: any[] = picksResult.picks ?? [];
      const gwHistory = (historyResult.current ?? []).find((item: any) => Number(item.event) === gameweek);
      const captainPick = picks.find((pick: any) => pick.is_captain);
      const captainPlayer = captainPick ? players.get(Number(captainPick.element)) : null;
      const captainActual = captainPick ? (livePoints.get(Number(captainPick.element)) ?? 0) : 0;
      const captainMultiplier = Number(captainPick?.multiplier ?? 1);

      const enriched = picks.map((pick: any) => {
        const player = players.get(Number(pick.element));
        return {
          id: Number(pick.element),
          name: player?.web_name ?? `Player ${pick.element}`,
          points: livePoints.get(Number(pick.element)) ?? 0,
          position: Number(pick.position),
          multiplier: Number(pick.multiplier ?? 0),
          isCaptain: Boolean(pick.is_captain),
          isViceCaptain: Boolean(pick.is_vice_captain),
        };
      });

      const highestSquad = [...enriched].sort((a, b) => b.points - a.points)[0] ?? null;
      const playing = enriched.filter((pick) => pick.position <= 11);
      const highestXI = [...playing].sort((a, b) => b.points - a.points)[0] ?? null;
      const actualPoints = Number(gwHistory?.points ?? picksResult.entry_history?.points ?? 0);
      const captainBonus = Math.max(0, captainMultiplier - 1) * captainActual;
      const hypotheticalPoints = highestXI
        ? actualPoints - captainBonus + Math.max(0, captainMultiplier - 1) * highestXI.points
        : actualPoints;

      const transfers = (transfersResult ?? [])
        .filter((transfer: any) => Number(transfer.event) === gameweek)
        .map((transfer: any) => {
          const incoming = players.get(Number(transfer.element_in));
          const outgoing = players.get(Number(transfer.element_out));
          const incomingPoints = livePoints.get(Number(transfer.element_in)) ?? 0;
          const outgoingPoints = livePoints.get(Number(transfer.element_out)) ?? 0;
          return {
            incoming: incoming?.web_name ?? `Player ${transfer.element_in}`,
            outgoing: outgoing?.web_name ?? `Player ${transfer.element_out}`,
            incomingPoints,
            outgoingPoints,
            difference: incomingPoints - outgoingPoints,
          };
        });

      return {
        teamId: Number(member.entry),
        teamName: member.entry_name,
        managerName: member.player_name,
        rank: Number(member.rank ?? 0),
        actualPoints,
        totalPoints: Number(gwHistory?.total_points ?? member.total ?? 0),
        captain: captainPlayer?.web_name ?? "—",
        captainActual,
        captainMultiplied: captainActual * captainMultiplier,
        captainMultiplier,
        captainDifference: highestXI ? highestXI.points - captainActual : 0,
        highestSquad,
        highestXI,
        hypotheticalPoints,
        pointsOnBench: Number(gwHistory?.points_on_bench ?? 0),
        transfers,
        transferDifference: transfers.reduce((sum: number, item: any) => sum + item.difference, 0),
        transferCost: Number(gwHistory?.event_transfers_cost ?? 0),
        activeChip: picksResult.active_chip ?? null,
      };
    });

    teamRows.sort((a, b) => b.totalPoints - a.totalPoints || b.actualPoints - a.actualPoints);
    return NextResponse.json({
      leagueName: firstPage.league?.name || `League ${leagueId}`,
      leagueId,
      gameweek,
      gameweekName: event.name ?? `Gameweek ${gameweek}`,
      finished: Boolean(event.finished),
      teams: teamRows,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("FPL history error:", error);
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = (error as Error & { status?: number }).status;
    if (status === 404) return NextResponse.json({ error: "FPL does not have picks or history for this gameweek yet. Try again after the deadline." }, { status: 404 });
    if (status === 429 || status === 403) return NextResponse.json({ error: "FPL is temporarily limiting requests. Please wait a minute and try again." }, { status: 503 });
    if (message.includes("timed out") || message.includes("aborted") || message.includes("fetch failed")) return NextResponse.json({ error: "FPL did not respond in time. Please try again shortly." }, { status: 504 });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
