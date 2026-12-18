import React, { useState } from "react";
import { ArrowRight, RotateCcw, ChevronRight } from "lucide-react";
import {
  Panel,
  Json,
  Select,
  Badge,
  nice,
  date,
  fresh,
  short,
  query,
  go,
  replay,
  useRead,
  Cards,
  Filters,
  Exports,
  type Summary,
  type Row,
  type Investigation,
  type Result,
  type Filter,
  type Lab,
} from "./shared.tsx";
function Replay({ lab, b, t }: { lab: Lab; b: Summary; t?: Row }) {
  if (!b.config || b.mode !== "SIMULATED")
    return (
      <p>
        Manual replay only. Prepare {t?.scenario ?? "the original case"} in the CLI, start MCP and repeat
        the owner approval workflow. External behaviour can vary.
      </p>
    );
  const config = replay(b, t);
  const changed = JSON.stringify(lab.catalog.versions) !== JSON.stringify(b.versions);
  return (
    <>
      <div className="toolbar">
        <button disabled={lab.busy} onClick={() => lab.start(config)}>
          <RotateCcw />
          {t ? "Replay trial" : "Run again"}
        </button>
        <button disabled={lab.busy} onClick={() => lab.start({ ...config, seed: fresh() })}>
          Run with new seed
        </button>
        <button
          onClick={() => {
            lab.set(config);
            go("Execution");
          }}
        >
          Edit configuration
        </button>
      </div>
      <small>
        {changed
          ? "Versions unknown or changed. Exact reproduction cannot be assumed."
          : "Versions match. Timing, ports and identifiers may vary."}
      </small>
    </>
  );
}
export function HistoryView({ lab }: { lab: Lab }) {
  const [profile, p] = useState(""),
    [status, s] = useState("");
  const items = lab.history.batches.filter(
    (b) => (!profile || profile === b.config?.profile) && (!status || b.status === status),
  );
  return (
    <Panel
      title="Batches"
      action={
        <div className="toolbar">
          <Select
            label="Profile filter"
            value={profile}
            all="All profiles"
            options={lab.catalog.profiles.map((p) => p.id)}
            on={p}
          />
          <Select
            label="Status filter"
            value={status}
            all="All statuses"
            options={["completed", "running", "cancelled", "interrupted", "error", "unknown"]}
            on={s}
          />
        </div>
      }
    >
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Batch / date",
                "Mode",
                "Profile · seed",
                "Attempted",
                "Verdicts",
                "Detection",
                "Status",
                "Replay",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((b) => (
              <tr key={b.batchId}>
                <td>
                  <a title={b.batchId} href={"#Results?batch=" + b.batchId + "&mode=" + b.mode}>
                    {short(b.batchId)} <ChevronRight />
                  </a>
                  <small>{date(b.date)}</small>
                </td>
                <td>{b.mode}</td>
                <td>
                  {nice(b.config?.profile)} · {b.config?.seed ?? "—"}
                </td>
                <td>
                  {b.metrics.attempted} / {b.planned}
                </td>
                <td>
                  {Object.entries(b.metrics.verdicts)
                    .filter(([, n]) => n)
                    .map(([v, n]) => (
                      <small key={v}>
                        {nice(v)} {n}
                      </small>
                    ))}
                </td>
                <td>{b.metrics.detection?.detection.display ?? "N/A"}</td>
                <td>
                  <Badge value={b.status} />
                </td>
                <td>
                  {b.config && b.mode === "SIMULATED" ? (
                    <button className="plain" disabled={lab.busy} onClick={() => lab.start(replay(b))}>
                      Run again
                    </button>
                  ) : (
                    "Manual"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!items.length && <p className="empty">No matching batches.</p>}
    </Panel>
  );
}
function Compare({ b }: { b: Summary }) {
  const src = b.source!;
  const { data: before } = useRead<Result>("results?batch=" + src.batchId);
  const { data: after } = useRead<Result>("results?batch=" + b.batchId);
  if (!before || !after) return <p>Loading comparison…</p>;
  const line = (t?: Row) =>
    t
      ? [
          t.scenario,
          "seed " + t.seed,
          nice(t.fault),
          t.applied ? "applied" : "not applied",
          t.verdict,
          ...(t.findings?.map((f) => f.code) ?? []),
        ].join(" · ")
      : "Unavailable";
  const trial = src.trial ? before.rows.find((t) => t.trial === src.trial) : undefined;
  const different =
    !!src.trial &&
    (after.rows.length !== 1 ||
      after.rows[0]?.scenario !== trial?.scenario ||
      after.rows[0]?.seed !== trial?.seed);
  return (
    <details open>
      <summary>
        Compare with <a href={"#Results?batch=" + src.batchId}>{short(src.batchId)}</a>
      </summary>
      {different && <p className="danger">The trial seed, scenario or count changed.</p>}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Trial</th>
              <th>Original</th>
              <th>Replay</th>
            </tr>
          </thead>
          <tbody>
            {after.rows.map((t) => (
              <tr key={t.trial}>
                <td>{t.trial}</td>
                <td>{line(before.rows.find((r) => r.trial === (src.trial ?? t.trial)))}</td>
                <td>{line(t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
function Effect({ data }: { data: Result }) {
  const d = data.metrics.detection;
  if (!d) return <p>Detection metrics require controlled simulation evidence.</p>;
  return (
    <Panel title="Intervention analysis">
      <div className="stats">
        <span>
          Primary<b>{d.detection.display}</b>
        </span>
        <span>
          All applied<b>{d.conservative.display}</b>
        </span>
        <span>
          False positives<b>{d.falsePositiveRate.display}</b>
        </span>
        <span>
          Undetected<b>{d.undetected}</b>
        </span>
      </div>
      <p>
        Selected {d.selected} · Applied {d.applied} · Assessable {d.assessable} · Detected {d.detected} ·
        Missed {d.missed} · Mismatched {d.mismatched} · Skipped {d.skipped} · Unassessable{" "}
        {d.unassessable} · Invalid controls {d.invalidControl} · Clean controls {d.clean}
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Scenario / fault",
                "Selected",
                "Applied",
                "Detection",
                "Missed",
                "Mismatch",
                "Skipped",
                "Unassessable",
                "False positives",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.groups.map((g) => (
              <tr key={g.group}>
                <td>{g.group.replaceAll("_", " ")}</td>
                <td>{g.selected}</td>
                <td>{g.applied}</td>
                <td>{g.detection.display}</td>
                <td>{g.missed}</td>
                <td>{g.mismatched}</td>
                <td>{g.skipped}</td>
                <td>{g.unassessable}</td>
                <td>{g.falsePositiveRate.display}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Detection requires the mapped finding and severity. Undetected combines missed and mismatched
        faults. Skipped and unassessable trials are disclosed separately.
      </p>
    </Panel>
  );
}
export function Results({ lab, qs, effectiveness }: { lab: Lab; qs: string; effectiveness: boolean }) {
  const [f, set] = useState<Filter>(Object.fromEntries(new URLSearchParams(qs)));
  const { data, error } = useRead<Result>("results?" + query(f), lab.revision);
  const b = lab.history.batches.find((x) => x.batchId === f.batch);
  const original = lab.history.batches.find((x) => x.batchId === b?.source?.batchId);
  const from = original?.config && replay(original);
  const changed =
    b?.source &&
    (!original ||
      JSON.stringify(original.versions) !== JSON.stringify(b.versions) ||
      !original.versions ||
      !from ||
      JSON.stringify(from.settings) !== JSON.stringify(b.config?.settings) ||
      from.forced !== b.config?.forced ||
      from.profile !== b.config?.profile ||
      (!b.source.trial &&
        (from.seed !== b.config?.seed ||
          from.trials !== b.config?.trials ||
          String(from.order) !== String(b.config?.order))));
  return (
    <>
      <Filters lab={lab} f={f} set={set} />
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <Cards m={data.metrics} />
          <div className="row">
            <a href={(effectiveness ? "#Results?" : "#Effectiveness?") + query(f)}>
              {effectiveness ? "Investigation results" : "Verifier effectiveness"}
              <ArrowRight />
            </a>
            <Exports f={f} />
          </div>
          {b && (
            <Panel title={"Batch " + short(b.batchId)} action={<Badge value={b.status} />}>
              <p>
                {b.mode} · {date(b.date)} · {nice(b.config?.profile)} · Seed{" "}
                {b.config?.seed ?? "unknown"}
              </p>
              <Replay lab={lab} b={b} />
              <Json title="Configuration and versions" value={{ ...b, metrics: undefined }} />
              {changed && (
                <p className="danger">Original configuration or versions differ or are unavailable.</p>
              )}
              {b.source && <Compare b={b} />}
            </Panel>
          )}
          {effectiveness && <Effect data={data} />}
          <Panel title="Investigations" action={<small>{data.rows.length} rows</small>}>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Batch · trial",
                      "Scenario",
                      "Recommendation",
                      "Verdict",
                      "Mode · profile",
                      "Selected fault",
                      "Analysis",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((t) => (
                    <tr key={t.executionId}>
                      <td>
                        <a href={"#Trial?batchId=" + t.batchId + "&trial=" + t.trial}>
                          {short(t.batchId)} · #{t.trial}
                        </a>
                      </td>
                      <td>{t.scenario}</td>
                      <td>{nice(t.recommendation)}</td>
                      <td>
                        <Badge value={t.verdict ?? "not_evaluated"} />
                        {(t.problem || t.cancelled) && (
                          <small>{t.cancelled ? "Cancelled" : t.problem}</small>
                        )}
                      </td>
                      <td>
                        {data.scope.mode}
                        <small>{nice(t.profile)}</small>
                      </td>
                      <td>
                        {nice(t.fault)}
                        {t.fault && <small>{t.applied ? "Applied" : "Not applied"}</small>}
                      </td>
                      <td>{nice(t.classification)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.rows.length && <p className="empty">No investigations match these filters.</p>}
          </Panel>
        </>
      )}
    </>
  );
}
export function TrialView({ lab, qs }: { lab: Lab; qs: string }) {
  const { data, error } = useRead<Investigation>(
    "trial?" + qs.replace("batch=", "batchId="),
    lab.revision,
  );
  if (!data) return <p>{error || "Reading retained evidence…"}</p>;
  const { detail: d, batch: b, row: t } = data,
    s = d.submission,
    v = d.report;
  return (
    <>
      <a style={{ alignSelf: "flex-start" }} href={"#Results?batch=" + b.batchId + "&mode=" + b.mode}>
        ← Batch {short(b.batchId)}
      </a>
      <Panel
        title={t.scenario + " · Trial " + t.trial}
        action={<Badge value={t.verdict ?? "not_evaluated"} />}
      >
        <p>
          {b.mode} · {nice(t.profile)} · Seed {t.seed ?? "unknown"} · {t.executionId}
        </p>
        {d.errors.map((e) => (
          <p key={e} role="alert">
            {e}
          </p>
        ))}
        {t.problem && <p role="alert">{t.problem}</p>}
        {t.findings?.map((f, i) => (
          <p className="danger" key={i}>
            <b>{f.code}</b> · {f.detail}
          </p>
        ))}
        <Replay lab={lab} b={b} t={t} />
        <Json
          title="Configuration, provenance and intervention"
          value={{ config: b.config, source: b.source, versions: b.versions, ledger: d.ledger }}
        />
      </Panel>
      <div className="grid">
        <Panel title="Submitted recommendation">
          <h3>{nice(s?.recommendation)}</h3>
          <p>{s?.narrative ?? "No retained submission"}</p>
          <p>Human review reported · {s ? String(s.humanReview) : "Unknown"}</p>
          <small>Narrative meaning is outside verification.</small>
          <Json title="Submission, evidence and gaps" value={s} />
        </Panel>
        <Panel title="Evaluator requirements">
          <p>
            {v?.expectations?.outcomes.map(nice).join(" or ") ?? "Historical expectations unavailable"}
          </p>
          <p>Human review required · {v?.expectations ? String(v.expectations.review) : "Unknown"}</p>
          <Json title="Historical expectations" value={v?.expectations} />
          <Json title="Case, customer, transactions, risk and policy" value={d.records} />
        </Panel>
      </div>
      <Panel
        title="Verification assertions"
        action={<small>{v?.assertionVersion ? "Version " + v.assertionVersion : "Unavailable"}</small>}
      >
        {v?.assertions ? (
          v.assertions.map((a, i) => (
            <details key={i}>
              <summary>
                <Badge value={a.status} /> {a.name} · {a.category} · {a.severity}
              </summary>
              <Json value={a} />
            </details>
          ))
        ) : (
          <p>Assertion evidence unavailable for this report.</p>
        )}
      </Panel>
      <Panel title="MCP execution trace" action={<small>{d.trace.length} server events</small>}>
        {d.trace.map((e, i) => (
          <details key={i}>
            <summary>
              <Badge value={e.success ? "success" : "rejected"} /> #{i + 1} · {e.tool} ·{" "}
              {e.permission === "unauthenticated" ? "Perimeter traffic" : e.permission} ·{" "}
              {e.durationMs.toFixed(2)} ms · {e.timestamp}
            </summary>
            <Json value={e} />
          </details>
        ))}
      </Panel>
    </>
  );
}
