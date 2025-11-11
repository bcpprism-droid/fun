import React, { useEffect, useMemo, useState } from "react";

/**
 * Team Bid Frontend — Single-file React component
 * ------------------------------------------------
 * What it does
 * - Teams login with a unique code
 * - Shows current points
 * - Pick an option (A/B/C/D) and enter a bid
 * - Submit their choice
 * - See status + a live leaderboard
 *
 * Demo mode
 * - Works fully offline via localStorage (no backend required)
 * - A lightweight Host Tools panel lets you set the correct option per question
 *   so you can simulate rounds and instant scoring
 *
 * Hooking up a backend later
 * - Replace the DEMO handlers with your API endpoints (marked below)
 * - Expected endpoints (suggested):
 *   POST /api/login { teamCode } -> { ok, teamName, points }
 *   GET  /api/me?teamCode=...   -> { teamName, points }
 *   POST /api/submit { teamCode, questionId, choice, bid } -> { ok }
 *   GET  /api/leaderboard       -> [ { teamCode, teamName, points } ]
 */

// ====== Config ======
const DEMO = true; // flip to false when you hook APIs
const HOST_PASS = "host123"; // change this

// ====== Types ======
type Choice = "A" | "B" | "C" | "D";

type Team = {
  teamCode: string;
  teamName: string;
  points: number;
};

type Submission = {
  teamCode: string;
  teamName: string;
  questionId: string;
  choice: Choice;
  bid: number;
  timestamp: number;
  resolved?: boolean;
  correct?: boolean;
};

// ====== Demo Storage Helpers ======
const LS = {
  TEAMS: "tb_teams",
  SUBS: "tb_submissions",
  ANSWERS: "tb_answers", // { [questionId]: Choice }
  CURRENT_Q: "tb_current_q",
};

function seedDemoData() {
  const existing = localStorage.getItem(LS.TEAMS);
  if (existing) return;
  const sample: Team[] = [
    { teamCode: "TEAM001", teamName: "Photon Flyers", points: 1000 },
    { teamCode: "TEAM002", teamName: "Circuit Ninjas", points: 1000 },
    { teamCode: "TEAM003", teamName: "Kernel Kings", points: 1000 },
    { teamCode: "TEAM004", teamName: "Quantum Quokkas", points: 1000 },
  ];
  localStorage.setItem(LS.TEAMS, JSON.stringify(sample));
  localStorage.setItem(LS.SUBS, JSON.stringify([]));
  localStorage.setItem(LS.ANSWERS, JSON.stringify({ Q1: "A" }));
  localStorage.setItem(LS.CURRENT_Q, JSON.stringify("Q1"));
}

function getTeams(): Team[] {
  return JSON.parse(localStorage.getItem(LS.TEAMS) || "[]");
}

function setTeams(teams: Team[]) {
  localStorage.setItem(LS.TEAMS, JSON.stringify(teams));
}

function getSubs(): Submission[] {
  return JSON.parse(localStorage.getItem(LS.SUBS) || "[]");
}

function setSubs(subs: Submission[]) {
  localStorage.setItem(LS.SUBS, JSON.stringify(subs));
}

function getAnswers(): Record<string, Choice> {
  return JSON.parse(localStorage.getItem(LS.ANSWERS) || "{}");
}

function setAnswers(a: Record<string, Choice>) {
  localStorage.setItem(LS.ANSWERS, JSON.stringify(a));
}

function getCurrentQ(): string {
  return JSON.parse(localStorage.getItem(LS.CURRENT_Q) || '"Q1"');
}

function setCurrentQ(q: string) {
  localStorage.setItem(LS.CURRENT_Q, JSON.stringify(q));
}

// ====== UI Bits ======
const Badge = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium text-gray-600">
    {children}
  </span>
);

const Card = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-2xl border shadow-sm bg-white">{children}</div>
);

const CardHeader = ({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) => (
  <div className="flex items-start justify-between border-b p-4">
    <div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
    </div>
    {right}
  </div>
);

const CardBody = ({ children }: { children: React.ReactNode }) => <div className="p-4">{children}</div>;

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="text-xl font-semibold">{value}</span>
    </div>
  );
}

function CTA({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={
        "rounded-xl px-3 py-2 text-sm font-medium border shadow-sm hover:shadow transition disabled:opacity-60 disabled:cursor-not-allowed " +
        (props.className || "")
      }
    >
      {children}
    </button>
  );
}

function ChoicePill({ label, selected, onClick }: { label: Choice; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl px-4 py-2 border text-sm font-medium transition ${
        selected ? "bg-black text-white border-black" : "bg-white hover:bg-gray-50"
      }`}
    >
      {label}
    </button>
  );
}

// ====== Main Component ======
export default function TeamBidApp() {
  const [ready, setReady] = useState(false);
  const [teamCode, setTeamCode] = useState("");
  const [me, setMe] = useState<Team | null>(null);
  const [questionId, setQuestionId] = useState<string>("Q1");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [bid, setBid] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showHost, setShowHost] = useState(false);
  const [hostUnlocked, setHostUnlocked] = useState(false);
  const [hostPass, setHostPass] = useState("");

  // Hydrate demo data
  useEffect(() => {
    if (DEMO) seedDemoData();
    setQuestionId(getCurrentQ());
    setReady(true);
  }, []);

  const leaderboard = useMemo(() => {
    const t = DEMO ? getTeams() : [];
    return [...t].sort((a, b) => b.points - a.points);
  }, [me, ready]);

  const myLastSub = useMemo(() => {
    if (!me) return undefined;
    const subs = getSubs().filter((s) => s.teamCode === me.teamCode && s.questionId === questionId);
    return subs.sort((a, b) => b.timestamp - a.timestamp)[0];
  }, [me, questionId, ready]);

  // ====== Actions ======
  async function login() {
    setBusy(true);
    try {
      if (DEMO) {
        const t = getTeams().find((t) => t.teamCode === teamCode.trim().toUpperCase());
        if (!t) throw new Error("Invalid team code");
        setMe(t);
        setToast(`Welcome, ${t.teamName}!`);
      } else {
        // Example API call
        // const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teamCode }) });
        // const data = await res.json();
        // if (!data.ok) throw new Error("Login failed");
        // setMe({ teamCode, teamName: data.teamName, points: data.points });
      }
    } catch (e: any) {
      setToast(e.message || "Login failed");
    } finally {
      setBusy(false);
    }
  }

  async function submitChoice() {
    if (!me) return;
    if (!choice) return setToast("Pick an option first.");
    if (bid <= 0) return setToast("Enter a positive bid.");
    if (bid > me.points) return setToast("Bid cannot exceed your points.");

    setBusy(true);
    try {
      const sub: Submission = {
        teamCode: me.teamCode,
        teamName: me.teamName,
        questionId,
        choice,
        bid,
        timestamp: Date.now(),
      };

      if (DEMO) {
        const subs = getSubs();
        subs.push(sub);
        setSubs(subs);

        // Instant scoring if host already set answer for this question
        const ans = getAnswers()[questionId];
        if (ans) {
          const correct = ans === choice;
          applyScore(me.teamCode, correct, bid);
          sub.resolved = true;
          sub.correct = correct;
          setSubs(subs);
          const t = getTeams().find((x) => x.teamCode === me.teamCode)!;
          setMe({ ...t });
          setToast(correct ? `✅ Correct! +${bid}` : `❌ Wrong. -${bid}`);
        } else {
          setToast("Submitted! Awaiting result...");
        }
      } else {
        // await fetch("/api/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
        // setToast("Submitted!");
      }

      setChoice(null);
      setBid(0);
    } catch (e: any) {
      setToast(e.message || "Submit failed");
    } finally {
      setBusy(false);
    }
  }

  function applyScore(teamCode: string, correct: boolean, bid: number) {
    const teams = getTeams();
    const t = teams.find((x) => x.teamCode === teamCode);
    if (!t) return;
    t.points = Math.max(0, t.points + (correct ? bid : -bid));
    setTeams(teams);
  }

  // Host resolves current question for everyone (demo)
  function resolveAll(qid: string, correctChoice: Choice) {
    const answers = getAnswers();
    answers[qid] = correctChoice;
    setAnswers(answers);

    const subs = getSubs();
    const affected = subs.filter((s) => s.questionId === qid && !s.resolved);
    const teams = getTeams();

    for (const s of affected) {
      const correct = s.choice === correctChoice;
      s.resolved = true;
      s.correct = correct;
      const t = teams.find((x) => x.teamCode === s.teamCode);
      if (t) t.points = Math.max(0, t.points + (correct ? s.bid : -s.bid));
    }

    setSubs(subs);
    setTeams(teams);
    if (me) {
      const t = teams.find((x) => x.teamCode === me.teamCode)!;
      setMe({ ...t });
    }
    setToast(`Resolved ${affected.length} submission(s) for ${qid}.`);
  }

  function resetDemo() {
    localStorage.removeItem(LS.TEAMS);
    localStorage.removeItem(LS.SUBS);
    localStorage.removeItem(LS.ANSWERS);
    localStorage.removeItem(LS.CURRENT_Q);
    seedDemoData();
    setQuestionId(getCurrentQ());
    setMe(null);
    setChoice(null);
    setBid(0);
    setToast("Demo reset.");
  }

  // ====== Render ======
  if (!ready) return null;

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-gray-50 to-white text-gray-900">
      <div className="mx-auto max-w-6xl p-4 md:p-6 lg:p-8">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Team Bid Console</h1>
              <p className="text-sm text-gray-500">Pick A/B/C/D, bid your points, and climb the board.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge>{DEMO ? "Demo mode (local)" : "Connected"}</Badge>
            <CTA onClick={() => setShowHost((v) => !v)} className="hidden md:inline-block">Host Tools</CTA>
          </div>
        </header>

        {/* Login / Profile */}
        {!me ? (
          <Card>
            <CardHeader title="Sign in" subtitle="Enter your team's unique code to continue." />
            <CardBody>
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <input
                  placeholder="TEAM001"
                  className="w-full md:w-64 rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-black"
                  value={teamCode}
                  onChange={(e) => setTeamCode(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && login()}
                />
                <CTA onClick={login} disabled={busy || !teamCode.trim()}>
                  {busy ? "Checking..." : "Continue"}
                </CTA>
                {DEMO && (
                  <CTA onClick={resetDemo} className="md:ml-auto">Reset demo</CTA>
                )}
              </div>
            </CardBody>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="col-span-1">
                <CardHeader
                  title={me.teamName}
                  subtitle={`Code: ${me.teamCode}`}
                  right={<Badge>Points live</Badge>}
                />
                <CardBody>
                  <div className="grid grid-cols-3 gap-4">
                    <Stat label="Points" value={me.points} />
                    <Stat label="Question" value={questionId} />
                    <Stat label="Last bid" value={myLastSub ? myLastSub.bid : "—"} />
                  </div>
                </CardBody>
              </Card>

              <Card className="col-span-1 lg:col-span-2">
                <CardHeader title="Make your move" subtitle="Choose an option and set your bid." />
                <CardBody>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-sm text-gray-600">Question ID</label>
                    <input
                      value={questionId}
                      onChange={(e) => {
                        setQuestionId(e.target.value.trim());
                        if (DEMO) setCurrentQ(e.target.value.trim());
                      }}
                      className="w-28 rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-black"
                    />
                    <div className="h-6 w-px bg-gray-200 mx-2" />
                    <div className="flex items-center gap-2">
                      {(["A", "B", "C", "D"] as Choice[]).map((c) => (
                        <ChoicePill key={c} label={c} selected={choice === c} onClick={() => setChoice(c)} />
                      ))}
                    </div>
                    <div className="flex items-center gap-2 ml-auto">
                      <input
                        type="number"
                        placeholder="Bid"
                        value={bid}
                        onChange={(e) => setBid(parseInt(e.target.value || "0", 10))}
                        min={0}
                        max={me.points}
                        className="w-28 rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-black"
                      />
                      <CTA onClick={submitChoice} disabled={busy}>
                        {busy ? "Submitting..." : "Submit"}
                      </CTA>
                    </div>
                  </div>

                  {/* Status */}
                  <div className="mt-4 text-sm text-gray-600">
                    {myLastSub ? (
                      <div className="flex items-center gap-2">
                        <span>Last:</span>
                        <Badge>
                          {myLastSub.questionId} · {myLastSub.choice} · {myLastSub.bid} pts · {myLastSub.resolved ? (myLastSub.correct ? "✅" : "❌") : "⏳"}
                        </Badge>
                      </div>
                    ) : (
                      <span>No submissions yet.</span>
                    )}
                  </div>
                </CardBody>
              </Card>
            </div>

            {/* Leaderboard */}
            <div className="mt-6">
              <Card>
                <CardHeader title="Leaderboard" subtitle="Updates in real time (demo)." />
                <CardBody>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-gray-500 border-b">
                          <th className="py-2 pr-2">#</th>
                          <th className="py-2 pr-2">Team</th>
                          <th className="py-2 pr-2">Code</th>
                          <th className="py-2 pr-2">Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaderboard.map((t, i) => (
                          <tr key={t.teamCode} className="border-b last:border-0">
                            <td className="py-2 pr-2">{i + 1}</td>
                            <td className="py-2 pr-2">{t.teamName}</td>
                            <td className="py-2 pr-2 text-gray-500">{t.teamCode}</td>
                            <td className="py-2 pr-2 font-semibold">{t.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardBody>
              </Card>
            </div>
          </>
        )}

        {/* Host Tools (demo) */}
        {showHost && (
          <div className="mt-6">
            <Card>
              <CardHeader
                title="Host Tools"
                subtitle={hostUnlocked ? "Set the correct option and resolve scores for the current question." : "Enter host password to unlock."}
                right={<Badge>For demo/local use</Badge>}
              />
              <CardBody>
                {!hostUnlocked ? (
                  <div className="flex flex-col md:flex-row gap-3 md:items-center">
                    <input
                      type="password"
                      placeholder="Password"
                      value={hostPass}
                      onChange={(e) => setHostPass(e.target.value)}
                      className="w-full md:w-64 rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-black"
                    />
                    <CTA onClick={() => setHostUnlocked(hostPass === HOST_PASS)}>Unlock</CTA>
                    <div className="text-sm text-gray-500">(Default: {HOST_PASS})</div>
                    {DEMO && <CTA onClick={resetDemo} className="md:ml-auto">Reset demo</CTA>}
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <Stat label="Current Question" value={questionId} />
                      <div className="h-6 w-px bg-gray-200" />
                      <span className="text-sm text-gray-600">Set correct option:</span>
                      {(["A", "B", "C", "D"] as Choice[]).map((c) => (
                        <ChoicePill key={c} label={c} selected={false} onClick={() => resolveAll(questionId, c)} />
                      ))}
                      <div className="h-6 w-px bg-gray-200" />
                      <CTA onClick={() => setCurrentQ(questionId)}>Save current Q</CTA>
                    </div>

                    <div>
                      <h4 className="font-semibold mb-2">Pending submissions</h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-gray-500 border-b">
                              <th className="py-2 pr-2">Team</th>
                              <th className="py-2 pr-2">QID</th>
                              <th className="py-2 pr-2">Choice</th>
                              <th className="py-2 pr-2">Bid</th>
                              <th className="py-2 pr-2">When</th>
                            </tr>
                          </thead>
                          <tbody>
                            {getSubs()
                              .filter((s) => !s.resolved)
                              .sort((a, b) => b.timestamp - a.timestamp)
                              .map((s) => (
                                <tr key={`${s.teamCode}-${s.timestamp}`} className="border-b last:border-0">
                                  <td className="py-2 pr-2">{s.teamName}</td>
                                  <td className="py-2 pr-2">{s.questionId}</td>
                                  <td className="py-2 pr-2">{s.choice}</td>
                                  <td className="py-2 pr-2">{s.bid}</td>
                                  <td className="py-2 pr-2 text-gray-500">{new Date(s.timestamp).toLocaleTimeString()}</td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div
            className="fixed bottom-4 left-1/2 -translate-x-1/2 rounded-xl border bg-white shadow-lg px-4 py-2 text-sm"
            role="status"
            onAnimationEnd={() => setToast(null)}
          >
            {toast}
          </div>
        )}

        <footer className="mt-10 text-center text-xs text-gray-500">
          Built for quick tournaments. Frontend-only, ready to wire to your APIs.
        </footer>
      </div>
    </div>
  );
}

function Logo() {
  return (
    <div className="h-10 w-10 rounded-2xl bg-black text-white grid place-items-center font-bold">TB</div>
  );
}
