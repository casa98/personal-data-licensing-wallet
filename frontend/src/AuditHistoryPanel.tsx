import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { AccountAddress } from "./AccountAddress";
import { AuditRangeError, readAuditHistory } from "./blockchain/auditHistory";
import type { AuditEvent, AuditRangeFields } from "./blockchain/auditHistory";
import { dataLicensingDeploymentBlock, explorerTransactionUrl, licensePurposes, requestStatus } from "./blockchain/config";
import { formatLicenseTimestamp } from "./licenseStatus";

type AuditReadState =
  | { status: "loading" }
  | { status: "ready"; history: Awaited<ReturnType<typeof readAuditHistory>> }
  | { status: "invalid"; error: AuditRangeError }
  | { status: "error" };

type EventFields = [string, ReactNode][];

function describeEvent(event: AuditEvent): { title: string; entities: EventFields; details?: EventFields } {
  const { args, eventName } = event;
  switch (eventName) {
    case "DataAssetRegistered":
      return { title: "Data asset registered", entities: [["Data asset", `#${args.id}`]], details: [
        ["Owner", <AccountAddress address={args.owner} display="full" />],
        ["Category", args.category], ["Data hash", <code>{args.dataHash}</code>],
      ] };
    case "LicenseRequested":
      return { title: "License requested", entities: [
        ["Request", `#${args.requestId}`], ["Data asset", `#${args.dataAssetId}`],
      ], details: [
        ["Requester", <AccountAddress address={args.requester} display="full" />],
        ["Purpose", licensePurposes[args.purpose] ?? `Code ${args.purpose}`],
        ["Requested duration", `${args.requestedDuration} seconds`],
      ] };
    case "LicenseRequestReviewed": {
      const titles: Partial<Record<number, string>> = {
        [requestStatus.approved]: "Request approved",
        [requestStatus.rejected]: "Request rejected",
      };
      return { title: titles[args.status] ?? `Request reviewed (status ${args.status})`, entities: [
        ["Request", `#${args.requestId}`],
      ] };
    }
    case "LicenseGranted":
      return { title: "License granted", entities: [
        ["License", `#${args.licenseId}`], ["Request", `#${args.requestId}`],
        ["Data asset", `#${args.dataAssetId}`],
      ], details: [
        ["Recipient", <AccountAddress address={args.recipient} display="full" />],
        ["Purpose", licensePurposes[args.purpose] ?? `Code ${args.purpose}`],
        ["Expires at", formatLicenseTimestamp(args.expiresAt)],
      ] };
    case "LicenseAccepted":
      return { title: "License accepted", entities: [["License", `#${args.licenseId}`]], details: [
        ["Recipient", <AccountAddress address={args.recipient} display="full" />],
      ] };
    case "LicenseRevoked":
      return { title: "License revoked", entities: [["License", `#${args.licenseId}`]], details: [
        ["Owner", <AccountAddress address={args.owner} display="full" />],
      ] };
  }
}

function AuditEventRow({ event }: { event: AuditEvent }) {
  const { title, entities, details } = describeEvent(event);
  return (
    <li className="asset-card">
      <div className="audit-event-heading">
        <h3>{title}</h3>
        <span className="subtle">Block {event.blockNumber.toString()}</span>
      </div>
      <dl className="card-facts">
        {entities.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <a href={`${explorerTransactionUrl}${event.transactionHash}`} target="_blank" rel="noopener noreferrer">
        View transaction on Etherscan<span className="sr-only"> for {title.toLowerCase()} in block {event.blockNumber.toString()}</span> ↗
      </a>
      {details && <details className="card-details">
        <summary>Details</summary>
        <dl className="asset-details">
          {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </details>}
    </li>
  );
}

export function AuditHistoryPanel() {
  const [draft, setDraft] = useState<AuditRangeFields>({ fromBlock: "", toBlock: "" });
  const [query, setQuery] = useState<{ fields?: AuditRangeFields }>({});
  const [read, setRead] = useState<AuditReadState>({ status: "loading" });
  const submitted = query.fields;
  const inputError = read.status === "invalid" &&
    submitted?.fromBlock === draft.fromBlock && submitted.toBlock === draft.toBlock
    ? read.error : undefined;

  useEffect(() => {
    let active = true;
    void readAuditHistory(query.fields).then(
      (history) => { if (active) setRead({ status: "ready", history }); },
      (error: unknown) => {
        if (active) setRead(error instanceof AuditRangeError ? { status: "invalid", error } : { status: "error" });
      },
    );
    return () => { active = false; };
  }, [query]);

  function load(fields?: AuditRangeFields) {
    setRead({ status: "loading" });
    setQuery({ fields });
  }

  function loadRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load(draft);
  }

  return (
    <section className="panel audit-panel" aria-labelledby="audit-history">
      <div className="asset-heading">
        <h2 id="audit-history">Audit History</h2>
        <button className="button-secondary" type="button" onClick={() => load(query.fields)} disabled={read.status !== "ready"}>
          Refresh history
        </button>
      </div>
      <p className="subtle" id="audit-range-help">
        View public Sepolia events from the latest 1,000 blocks or choose an older range.
        Each range can include up to 1,000 blocks, including both ends, starting at block {dataLicensingDeploymentBlock.toString()} or later.
      </p>
      <form className="registration-form audit-range-form" onSubmit={loadRange}>
        {([["fromBlock", "From block"], ["toBlock", "To block"]] as const).map(([field, label]) => (
          <label key={field}>
            {label}
            <input name={field} inputMode="numeric" value={draft[field]}
              aria-invalid={inputError?.field === field || undefined}
              aria-describedby={inputError?.field === field ? "audit-range-help audit-range-error" : "audit-range-help"}
              onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />
          </label>
        ))}
        <div className="wallet-actions">
          <button type="submit">Load range</button>
          {query.fields && <button type="button" className="button-secondary" onClick={() => load()}>Recent activity</button>}
        </div>
      </form>
      {inputError && <p className="error feedback" id="audit-range-error" role="alert">{inputError.message}</p>}
      {read.status === "error" && <div className="audit-read-error">
        <p className="error" role="alert">Could not load audit history. The Sepolia RPC request failed or returned invalid event data.</p>
        <button type="button" className="button-secondary" onClick={() => load(query.fields)}>Retry history</button>
      </div>}
      <div role="status" className="audit-coverage subtle">
        {read.status === "loading" && "Loading audit history…"}
        {read.status === "ready" && <>
          <p>Retrieved blocks {read.history.fromBlock.toString()}–{read.history.toBlock.toString()} (inclusive).</p>
          {read.history.events.length === 0 && <p>No contract events were found in this block range.</p>}
        </>}
      </div>
      {read.status === "ready" && read.history.events.length > 0 && (
        <ol className="audit-events" role="list">
          {read.history.events.map((event) => <AuditEventRow key={`${event.transactionHash}:${event.logIndex}`} event={event} />)}
        </ol>
      )}
    </section>
  );
}
