import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { openUrl, request, useRealtime, whenBlocked } from "./orca-sdk";
import Widget from "./widget.mjs";
import "./panel.css";

/** The optional Fluence API key, kept in Orca's secrets. The worker never sends it back here. */
function KeyRow() {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [failed, setFailed] = useState(false);
  const [keyring, setKeyring] = useState(true);
  const [refused, setRefused] = useState(false);
  const load = useCallback(() => {
    request<{ saved: boolean; refused: boolean }>("hasKey").then((answer) => {
      setSaved(answer.saved);
      setRefused(answer.saved && answer.refused);
    }, () => setSaved((known) => known ?? false));
  }, []);
  useEffect(load, [load]);
  useRealtime("spend-updated", load);
  if (saved === null) return null;

  const store = (next: string | null) => request<{ saved: boolean; keyring?: false }>("setKey", { key: next }).then((answer) => {
    setKeyring(answer.keyring !== false);
    setSaved(answer.saved);
    setRefused(false);
    setOpen(false);
    setKey("");
    setFailed(false);
  }, () => setFailed(true));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (key.trim()) void store(key.trim());
  };

  if (!keyring) return <div className="key-row"><span>Fluence API key: no system keyring</span></div>;
  if (!open) {
    return (
      <div className="key-row">
        <span>{refused ? "Fluence API key refused" : "Fluence API key"}</span>
        <button type="button" onClick={() => (saved ? void store(null) : setOpen(true))}>{failed ? "Try again" : saved ? "Remove" : "Add"}</button>
      </div>
    );
  }
  return (
    <form className="key-row" onSubmit={submit}>
      <input type="password" autoFocus autoComplete="off" spellCheck={false} aria-label="Fluence API key" placeholder="Fluence API key" value={key} onChange={(event) => setKey(event.target.value)} />
      <button type="submit">{failed ? "Try again" : "Save"}</button>
      <button type="button" onClick={() => setOpen(false)}>Cancel</button>
    </form>
  );
}

/** A page that did not open: one more click, or its address to copy where Orca runs in a browser. */
function UnopenedPage({ url, onOpen }: { url: string; onOpen: () => void }) {
  if (!window.orca.shell) {
    return <div className="key-row"><input readOnly aria-label="Address" value={url} onFocus={(event) => event.target.select()} /></div>;
  }
  return <button type="button" className="open-page" onClick={onOpen}>Open {new URL(url).hostname}</button>;
}

/** Toggle whether today's usage appears in Orca's bottom status bar. */
function StatusBarRow() {
  const [visible, setVisible] = useState<boolean | null>(null);
  const load = useCallback(() => {
    request<{ statusBar: boolean }>("getWidgets").then(
      (answer) => setVisible(answer.statusBar !== false),
      () => setVisible((known) => known ?? true),
    );
  }, []);
  useEffect(load, [load]);
  useRealtime("widgets-updated", load);
  if (visible === null) return null;
  const toggle = () => {
    const next = !visible;
    setVisible(next);
    void request<{ statusBar: boolean }>("setWidgets", { statusBar: next }).then(
      (answer) => setVisible(answer.statusBar !== false),
      () => setVisible(!next),
    );
  };
  return (
    <div className="key-row">
      <span>Status bar</span>
      <button type="button" aria-pressed={visible} onClick={toggle}>
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function Panel() {
  const [blocked, setBlocked] = useState<string | null>(null);
  useEffect(() => whenBlocked(setBlocked), []);
  return (
    <>
      <Widget />
      {blocked ? (
        <UnopenedPage url={blocked} onOpen={() => {
          openUrl(blocked);
          setBlocked(null);
        }} />
      ) : null}
      <StatusBarRow />
      <KeyRow />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Panel />);
