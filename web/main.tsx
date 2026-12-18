import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Blocks,
  LayoutDashboard,
  Bot,
  Layers,
  SquarePlay,
  ChartNoAxesCombined,
  History as Clock,
  Plus,
  ChevronRight,
  RefreshCw,
  FlaskConical,
  PanelLeft,
  ShieldCheck,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./style.css";
import {
  Dashboard,
  api,
  preset,
  go,
  type Lab,
  type State,
  type Catalog,
  type Form,
  type History,
} from "./shared.tsx";
import { Configure, Monitor, resolved, invalid } from "./config.tsx";
import { Results, TrialView, HistoryView } from "./results.tsx";
const nav = ["Dashboard", "Agents", "Scenarios", "Execution", "Results", "Execution History"];
const icons = [LayoutDashboard, Bot, Layers, SquarePlay, ChartNoAxesCombined, Clock];
function App() {
  const [route, change] = useState(location.hash),
    [catalog, load] = useState<Catalog>(),
    [history, list] = useState<History>({ batches: [], errors: [] }),
    [form, set] = useState<Form>(),
    [state, update] = useState<State>(),
    [connected, online] = useState(false),
    [revision, bump] = useState(0),
    [error, fail] = useState(""),
    [compact, toggle] = useState(false),
    [sending, send] = useState(false);
  const [name, qs = ""] = route.slice(1).split("?"),
    page = decodeURIComponent(name || "Dashboard");
  const busy = sending || ["running", "cancelling"].includes(state?.status ?? "");
  const refresh = () => bump((i) => i + 1);
  useEffect(() => {
    function hash() {
      change(location.hash);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", hash);
    api<Catalog>("catalog")
      .then((c) => {
        load(c);
        set(preset(c, 0));
      })
      .catch((e) => fail(e.message));
    const stream = new EventSource("/api/events");
    stream.onerror = () => online(false);
    stream.onmessage = (e) => {
      online(true);
      const s: State = JSON.parse(e.data);
      update((old) => (old && old.instance === s.instance && old.sequence >= s.sequence ? old : s));
    };
    return () => {
      stream.close();
      window.removeEventListener("hashchange", hash);
    };
  }, []);
  useEffect(() => {
    refresh();
  }, [state?.status, route, state?.instance]);
  useEffect(() => {
    let stale = false;
    api<History>("history")
      .then((h) => {
        if (!stale) list(h);
      })
      .catch((e) => fail(e.message));
    return () => {
      stale = true;
    };
  }, [revision]);
  async function start(f: Form) {
    if (!catalog || busy) return;
    const problem = invalid(f, catalog);
    if (problem) return fail(problem);
    send(true);
    fail("");
    set(f);
    try {
      await api("start", resolved(f));
      go("Execution?monitor=1");
      refresh();
    } catch (e) {
      fail(String(e));
    } finally {
      send(false);
    }
  }
  const cancel = () => api("cancel", { batchId: state?.batchId }).catch((e) => fail(e.message));
  if (!catalog || !form) return <p role="status">{error || "Opening AML Agent Lab…"}</p>;
  const lab: Lab = { catalog, form, set, history, state, busy, start, cancel, revision, refresh };
  const current = ["Trial", "Effectiveness"].includes(page) ? "Results" : page;
  const monitor = page === "Execution" && state?.batchId && (busy || qs === "monitor=1");
  const title = monitor
    ? "Execution monitor"
    : page === "Effectiveness"
      ? "Verifier effectiveness"
      : page === "Trial"
        ? "Investigation detail"
        : page === "Execution"
          ? "New evaluation"
          : page;
  const desc: Record<string, string> = {
    Dashboard: "Investigation outcomes and verifier performance across your evaluation runs.",
    Agents: "Configure the simulated agent’s behaviour for the next evaluation.",
    Scenarios: "Select fictional cases and inspect evaluator requirements.",
    Execution: "Configure a reproducible batch of simulated investigations.",
    Results: "Inspect agent verdicts and the supporting server evidence.",
    "Execution History": "Browse retained batches, review outcomes and repeat evaluations.",
    Effectiveness: "Measure how well the verifier catches deliberately injected faults.",
    Trial: "Review the submission, assertions and recorded MCP calls.",
  };
  return (
    <div className={compact ? "shell compact" : "shell"}>
      <aside>
        <div className="brand">
          <span>
            <Blocks />
          </span>
          <div>
            AML Agent Lab<small>Evaluation workspace</small>
          </div>
        </div>
        <nav>
          {nav.map((n, i) => {
            const Icon = icons[i];
            return (
              <React.Fragment key={n}>
                {(i === 0 || i === 4) && <small>{i === 0 ? "Workspace" : "Analysis"}</small>}
                <a
                  aria-label={n}
                  title={n}
                  href={"#" + n + (n === "Execution" && busy ? "?monitor=1" : "")}
                  aria-current={current === n ? "page" : undefined}
                >
                  <Icon />
                  <span>{n}</span>
                  {n === "Execution" && busy && <i />}
                </a>
              </React.Fragment>
            );
          })}
        </nav>
        <div className="asidefoot">
          <ShieldCheck />
          <div>
            Local environment<small>Version 0.0.3</small>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <button className="plain" aria-label="Toggle navigation" onClick={() => toggle(!compact)}>
            <PanelLeft />
          </button>
          <span>Workspace</span>
          <ChevronRight />
          <b>{current}</b>
          <div className="space" />
          <span className="connection">
            <i className={connected ? "ok" : ""} />
            {connected ? "Connected" : "Reconnecting…"}
          </span>
          <span className="mode">
            <FlaskConical />
            Simulated
          </span>
        </header>
        <article>
          <div className="row top">
            <div>
              <h1>{title}</h1>
              <p>{monitor ? "Live server activity for the simulated agent." : desc[page]}</p>
            </div>
            <div className="toolbar">
              <button
                className="iconbtn"
                title="Refresh evidence"
                aria-label="Refresh evidence"
                onClick={refresh}
              >
                <RefreshCw />
              </button>
              {(page !== "Execution" || monitor) && (
                <a className="primary btn" href={busy ? "#Execution?monitor=1" : "#Execution"}>
                  <Plus />
                  {busy ? "View execution" : "New evaluation"}
                </a>
              )}
            </div>
          </div>
          {error && (
            <button role="alert" onClick={() => fail("")}>
              {error} ×
            </button>
          )}
          {history.errors.length > 0 && (
            <details className="danger">
              <summary>{history.errors.length} unreadable archive(s)</summary>
              {history.errors.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </details>
          )}
          {page === "Dashboard" ? (
            <Dashboard lab={lab} />
          ) : monitor ? (
            <Monitor lab={lab} />
          ) : page === "Execution History" ? (
            <HistoryView lab={lab} />
          ) : page === "Trial" ? (
            <TrialView key={qs} lab={lab} qs={qs} />
          ) : current === "Results" ? (
            <Results lab={lab} key={page + qs} qs={qs} effectiveness={page === "Effectiveness"} />
          ) : (
            <Configure lab={lab} page={page} />
          )}
        </article>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
