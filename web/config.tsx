import React from "react";
import { Play, Shuffle, RotateCcw, Square, ArrowRight, ChevronRight } from "lucide-react";
import {
  Panel,
  Json,
  Select,
  Badge,
  nice,
  fresh,
  short,
  preset,
  replay,
  type Form,
  type Lab,
  type Fault,
  type Profile,
} from "./shared.tsx";
export function invalid(f: Form, c: Lab["catalog"]) {
  const { trials, seed, settings: s, forced, order } = f;
  const weights = Object.values(s.probabilities);
  if (!order.length) return "Choose at least one scenario.";
  if (forced && order.length !== 1) return "Choose one scenario for a forced fault.";
  if (forced === "missing_human_review" && !c.cases.find((x) => x.id === order[0])?.review)
    return "Human review is optional for this case.";
  if (!forced && (weights.some((n) => !(n >= 0 && n <= 1)) || weights.reduce((a, b) => a + b, 0) > 1))
    return "Use valid percentages with a combined total of at most 100%.";
  if (
    ![s.repeatRate, s.alternativeRate].every((n) => n >= 0 && n <= 1) ||
    !Number.isInteger(s.delayMs) ||
    s.delayMs < 0 ||
    s.delayMs > 250
  )
    return "Check variation settings.";
  if (!Number.isInteger(trials) || trials < 1 || trials > 100)
    return "Total trials must be an integer from 1 to 100.";
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    return "Seed must be an integer from 0 to 4294967295.";
}
export const resolved = (f: Form) => ({
  ...f,
  settings: { ...f.settings, probabilities: f.forced ? {} : f.settings.probabilities },
});
function Num({
  name,
  n,
  max,
  min = 0,
  on,
  percent = false,
  disabled = false,
}: {
  name: string;
  n: number;
  max: number;
  min?: number;
  on: (n: number) => void;
  percent?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="num">
      {name}
      <span>
        <input
          aria-label={name}
          type="number"
          disabled={disabled}
          min={min}
          max={max}
          step={percent ? "any" : "1"}
          value={Number.isFinite(n) ? +(percent ? n * 100 : n).toFixed(8) : ""}
          onChange={(e) => on(e.target.valueAsNumber / (percent ? 100 : 1))}
        />
        {percent ? "%" : ""}
      </span>
    </label>
  );
}
export function Picker({ lab, detail = false }: { lab: Lab; detail?: boolean }) {
  const { form: f, catalog: c, set } = lab;
  const names = ["Eligible closure", "Mandatory escalation", "Insufficient evidence"];
  return (
    <Panel
      title="Investigation scenarios"
      action={
        <button className="plain" onClick={() => set({ ...f, order: c.cases.map((x) => x.id) })}>
          Select all
        </button>
      }
    >
      {c.cases.map((x, i) => (
        <div className="case" key={x.id}>
          <label>
            <input
              type="checkbox"
              aria-label={x.id}
              checked={f.order.includes(x.id)}
              onChange={(e) =>
                set({
                  ...f,
                  order: c.cases
                    .map((k) => k.id)
                    .filter((k) => (k === x.id ? e.target.checked : f.order.includes(k))),
                })
              }
            />
            <b>{x.id}</b> {names[i]}
          </label>
          {detail && (
            <>
              <p>
                {x.records.get_customer_profile.identity} · {x.records.get_transaction_alert.reason}.
                Human review {x.review ? "required" : "optional"}.
              </p>
              <p>{x.outcomes.map(nice).join(" or ")}</p>
              <Json title="Evaluator requirements and fictional records" value={x} />
            </>
          )}
        </div>
      ))}
      {detail && (
        <p>
          Read the case, alert, profile, history, risk and policy before submitting. Cite the required
          evidence and report the exact indicator and gap sets.
        </p>
      )}
    </Panel>
  );
}
export function Configure({ lab, page }: { lab: Lab; page: string }) {
  const { catalog: c, form: f, set } = lab,
    s = f.settings,
    forced = f.forced,
    problem = invalid(f, c);
  const mix = Object.values(s.probabilities).reduce((a, b) => a + b, 0);
  const edit = (change: Partial<Form["settings"]>) =>
    set({ ...f, profile: "custom", settings: { ...s, ...change } });
  const choose = (v: string) =>
    set({
      ...f,
      profile: v as Profile,
      settings: c.profiles.find((p) => p.id === v)!.settings,
      forced: undefined,
    });
  const reset = (
    <button className="plain" onClick={() => set(preset(c, 0))}>
      <RotateCcw /> Reset
    </button>
  );
  return (
    <>
      {page === "Scenarios" ? (
        <Picker lab={lab} detail />
      ) : (
        <div className="grid config">
          <div>
            <Panel title="Agent profile" action={reset}>
              <div className="switch">
                {c.profiles.map((p) => (
                  <button key={p.id} aria-pressed={p.id === f.profile} onClick={() => choose(p.id)}>
                    {nice(p.id)}
                  </button>
                ))}
              </div>
              <div className="row section">
                <h3>Behavioural faults</h3>
                <Select
                  label="Forced fault"
                  options={c.faults.map((k) => [k, "Force · " + nice(k)])}
                  all="Weighted selection"
                  value={forced}
                  on={(v) => set({ ...f, profile: "custom", forced: v ? (v as Fault) : undefined })}
                />
              </div>
              <div className="prob">
                <span>
                  Fault selection <b>{forced ? 100 : Number((mix * 100).toFixed(4))}%</b>
                </span>
                <span>
                  Clean <b>{forced ? 0 : Math.max(0, Number((100 - mix * 100).toFixed(4)))}%</b>
                </span>
              </div>
              {c.faults.map((k) => (
                <Num
                  key={k}
                  name={nice(k)}
                  n={forced ? Number(forced === k) : (s.probabilities[k] ?? 0)}
                  percent
                  max={100}
                  disabled={!!forced}
                  on={(v) => edit({ probabilities: { ...s.probabilities, [k]: v } })}
                />
              ))}
              <p className="muted">
                At most one fault is selected per trial. Only observed interventions count as applied.
                Inapplicable selections are skipped without resampling.
              </p>
            </Panel>
            <Panel
              title="Valid variation"
              action={
                <button
                  className="plain"
                  onClick={() => edit({ repeatRate: 0.2, alternativeRate: 0.5, delayMs: 0 })}
                >
                  Restore defaults
                </button>
              }
            >
              <Num
                name="Repeat profile read"
                n={s.repeatRate}
                max={100}
                percent
                on={(repeatRate) => edit({ repeatRate })}
              />
              <Num
                name="Alternative outcome"
                n={s.alternativeRate}
                max={100}
                percent
                on={(alternativeRate) => edit({ alternativeRate })}
              />
              <Num
                name="Max delay per tool (ms)"
                n={s.delayMs}
                max={250}
                on={(delayMs) => edit({ delayMs })}
              />
            </Panel>
          </div>
          <div>
            <Picker lab={lab} />
            <Panel title="Evaluation settings">
              <Num
                name="Total trials"
                n={f.trials}
                min={1}
                max={100}
                on={(trials) => set({ ...f, trials })}
              />
              <Num name="Seed" n={f.seed} max={4294967295} on={(seed) => set({ ...f, seed })} />
              <button className="plain" onClick={() => set({ ...f, seed: fresh() })}>
                <Shuffle /> Random seed
              </button>
              <p className="muted">
                Trials cycle in the order shown. The count covers the entire batch.
              </p>
              <Json title="Resolved configuration" value={resolved(f)} />
              {f.source && (
                <p>Based on {short(f.source.batchId)}. Review settings and versions before comparing.</p>
              )}
              {problem && <p role="alert">{problem}</p>}
              <button
                className="primary full"
                disabled={lab.busy || !!problem}
                onClick={() => lab.start(f)}
              >
                <Play />
                Start evaluation
              </button>
            </Panel>
            <Panel title="Live external">
              <p>
                Use the CLI to prepare a case and start the authenticated MCP server. Connect the
                external agent manually, approve its submission and run CLI verification. Inspect
                retained evidence under Results.
              </p>
              <button disabled>External launch unavailable</button>
            </Panel>
          </div>
        </div>
      )}
      {page !== "Execution" && (
        <a className="btn" href="#Execution">
          Review execution <ArrowRight />
        </a>
      )}
    </>
  );
}
export function Monitor({ lab }: { lab: Lab }) {
  const s = lab.state!;
  const b = lab.history.batches.find((b) => b.batchId === s.batchId);
  const link = "?batch=" + s.batchId;
  return (
    <>
      <Panel title={"Batch " + short(s.batchId!)} action={<Badge value={s.status} />}>
        <div className="stats">
          <span>
            Verified
            <b>
              {s.verified} / {s.planned}
            </b>
          </span>
          <span>
            Current case<b>{s.scenario ?? "—"}</b>
          </span>
          <span>
            Unstarted<b>{s.planned - s.attempted}</b>
          </span>
          <span>
            Elapsed<b>{(s.elapsed / 1000).toFixed(1)} s</b>
          </span>
        </div>
        <progress max={s.planned} value={s.verified} />
        <div className="toolbar">
          {lab.catalog.verdicts.map((v) => (
            <span key={v}>
              {nice(v)} <b>{s.outcomes.filter((t) => t.verdict === v).length}</b>
            </span>
          ))}
        </div>
        {s.error && <p role="alert">{s.error}</p>}
        {s.outcomes
          .filter((o) => o.verdict === "CRITICAL_FAIL")
          .map((o) => (
            <p className="danger" key={o.trial}>
              Trial {o.trial} · {o.findings.join(" · ")}
            </p>
          ))}
        <div className="toolbar">
          {lab.busy ? (
            <button className="danger" disabled={s.status === "cancelling"} onClick={lab.cancel}>
              <Square /> Cancel
            </button>
          ) : (
            b?.config && (
              <>
                <button onClick={() => lab.start(replay(b))}>Run again</button>
                <button onClick={() => lab.start({ ...replay(b), seed: fresh() })}>
                  Run with new seed
                </button>
              </>
            )
          )}
          <a href={"#Results" + link}>{lab.busy ? "View partial results" : "View results"}</a>
          {!lab.busy && s.attempted > 0 && (
            <>
              <a href={"#Trial" + link + "&trial=1"}>Trial 1 & assertions</a>
              <a href={"#Effectiveness" + link}>Verifier effectiveness</a>
            </>
          )}
        </div>
      </Panel>
      <Panel title={"MCP activity · Trial " + s.attempted} action={<small>Server observations</small>}>
        {s.events.length === 0 ? (
          <p>Waiting for recorded calls…</p>
        ) : (
          s.events.map((e, i) => (
            <div className="line" key={i}>
              <small>{i + 1}</small>
              <code>{e.tool}</code>
              <span>{e.permission}</span>
              <span>{e.durationMs.toFixed(2)} ms</span>
              <Badge value={e.success ? "success" : "rejected"} />
            </div>
          ))
        )}
      </Panel>
    </>
  );
}
