import { useEffect, useRef, type AnchorHTMLAttributes, type ComponentType, type MouseEvent, type ReactNode } from "react";

/*
  The widget is written for BB. The build puts this module in place of BB's plugin SDK, so the same widget runs in Orca:
  its calls go to the plugin's worker, its links to the browser through Orca.
*/

interface OrcaFrame {
  plugin: {
    request(name: string, input: unknown, options?: { timeoutMs?: number }): Promise<unknown>;
    on(name: string, handler: (payload: unknown) => void): { dispose(): void };
  };
  /** Absent in a browser client. */
  shell?: { openExternal(url: string): Promise<unknown> };
}
declare global {
  interface Window { orca: OrcaFrame }
}

export function request<T>(name: string, input: unknown = null): Promise<T> {
  return window.orca.plugin.request(name, input, { timeoutMs: 120_000 }) as Promise<T>;
}

/** Orca in a browser gives a panel no way to open a page. */
const canOpen = () => Boolean(window.orca.shell);
const RANKING_PAGE = "https://inference.fluence.cloud/top";

const rpc = {
  async call(name: string, input: unknown): Promise<unknown> {
    // Joining is finished on a page opened from here. Where none opens, nothing is sent.
    if (name === "joinRanking" && !canOpen()) return { url: RANKING_PAGE };
    for (;;) {
      const answer = await request(name, input);
      // The first index of large logs outlives one request: the worker answers "pending" and is asked again.
      if (!(answer && typeof answer === "object" && "pending" in answer)) return answer;
    }
  },
};
export const useRpc = () => rpc;

export function useRealtime(channel: string, handler: (payload: unknown) => void): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const subscription = window.orca.plugin.on(channel, (payload) => latest.current(payload));
    return () => subscription.dispose();
  }, [channel]);
}
export const useRealtimeConnectionState = () => "connected";

/** Set by the panel: shows the page Orca did not open, as a button, or as an address in a browser client. */
let onBlocked: (url: string) => void = () => {};
export const whenBlocked = (handler: (url: string) => void) => {
  onBlocked = handler;
};

/** Orca opens a page only shortly after a click. Creating a link can take longer, and then the person clicks once more. */
export function openUrl(url: string): void {
  if (!window.orca.shell) return onBlocked(url);
  window.orca.shell.openExternal(url).catch((error: { code?: string }) => {
    if (error.code === "not_permitted") onBlocked(url);
  });
}
const navigation = { openUrl };
export const useBbNavigate = () => navigation;

export function UrlLink({ href, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault();
    openUrl(href);
  };
  if (canOpen()) return <a {...props} href={href} onClick={open} />;
  // A browser client's frame drops a click on <a href> before the panel sees it.
  return (
    <a {...props} role="link" tabIndex={0} onClick={open} onKeyDown={(event) => {
      if (event.key === "Enter") event.currentTarget.click();
    }} />
  );
}

/** Plugin frames have no clipboard API. */
export async function experimental_copyToClipboard({ text }: { text: string }): Promise<boolean> {
  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  return copied;
}

/** The widget registers a panel, a home section and more; Orca draws the panel. */
export function definePluginApp(register: (app: { slots: Record<string, (slot: { component: ComponentType }) => void> }) => void): ComponentType {
  let panel: ComponentType = () => null;
  const ignore = () => {};
  register({
    slots: {
      navPanel: ({ component }) => {
        panel = component;
      },
      homepageSection: ignore,
      settingsSection: ignore,
      experimental_threadInfoSection: ignore,
    },
  });
  return panel;
}
export const experimental_THREAD_INFO_SECTION_GROUPS = { related: "related" };
export const experimental_InfoSection = ({ children }: { children: ReactNode }) => children;
