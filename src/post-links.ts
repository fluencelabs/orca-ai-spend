/* Links to X, Facebook and Threads. The site's browser code loads this file; share.ts names API providers and stays out. */

export const SHARE_TARGETS = ["x", "facebook", "threads"] as const;
export type ShareTarget = (typeof SHARE_TARGETS)[number];

/** Post windows read "+" literally in places, so a space is %20. */
const query = (params: Record<string, string>) => new URLSearchParams(params).toString().replaceAll("+", "%20");

/** The page that saves a card and goes on to a network's post window with the short link. */
export function shareHref(origin: string, payload: string, target: ShareTarget): string {
  return `${origin}/s/new?${query({ to: target, card: payload })}`;
}

/** A network's post window. */
export function postHref(target: ShareTarget, link: string, text: string): string {
  if (target === "x") return `https://x.com/intent/post?${query({ text, url: link })}`;
  if (target === "facebook") return `https://www.facebook.com/sharer/sharer.php?${query({ u: link })}`;
  return `https://www.threads.com/intent/post?${query({ text, url: link })}`;
}
