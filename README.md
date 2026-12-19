# AI Spend for Orca

![AI Spend](images/cover.png)

- **Cost on Fluence**: what the same metered API calls would cost on [Fluence](https://inference.fluence.cloud/r/6xvt5mm99b). This link, and the Fluence links in the card, are Fluence's own referral address.
- **Every tool in one card**: Claude Code, Codex, Antigravity, Gemini CLI, Grok, Copilot, OpenCode, Pi, Cline and Roo Code, with subscriptions and metered APIs side by side.
- **Top 100 AI builders**: the place your tokens would take, and a click to join.

All time, 30 days, 7 days and today, with a year of daily activity by model family. Today's tokens stay in the status bar; a click opens the card.

## Install

```sh
orca plugin install fluencelabs/orca-ai-spend
```

Run it in an Orca terminal. It lists what the plugin can access and prints the `--approve` command that installs it. Or use Settings → Plugins in Orca.

## What leaves your computer

Your coding tools' logs are read on your computer. Prompts, answers, code, file names and repository names are never sent, and there are no analytics.

| When | Where | What |
| --- | --- | --- |
| At start, then every five minutes and when the card is opened | `api.fluence.cloud` | A request for the public price list |
| With the same refresh | `inference.fluence.cloud` | A request for the public Top 100 thresholds, with nothing about you |
| Only if a Fluence API key is found | `api.fluence.cloud` | The key and your time zone, to read that account's own usage, plan and funds |
| Only when you click **You'd be #N** | `inference.fluence.cloud` | A random machine ID, the system and app name (such as "Mac · Orca"), 30-day tokens and 24 activity squares. You finish joining in the browser; until then, for up to 15 minutes, the plugin asks every three seconds whether you have |
| Only after you joined | `inference.fluence.cloud` | Daily totals: tool, plan, model, API provider, tokens, API cost and the estimated saving on Fluence, with this machine's token |
| Only when you click a **Share** button | `inference.fluence.cloud` | The figures and colours of the card, saved behind a public link. After you joined, also this machine's token, so the card shows your name and place |

`AI Spend: Leave the Top 100` in the command palette removes the machine and deletes what it sent.

The Fluence API key is optional. It is looked up in this order: the key you add in the card (kept in Orca's encrypted secrets), the macOS Keychain entries `fluence-ai-api-key` and `codex-fluence-api-key`, `~/.config/opencode/opencode.json`, `~/.pi/agent/models.json` or `auth.json`.

On your computer the plugin writes an index of log files to `~/.cache/ai-spend` and, when you join, the machine ID to `~/.fluence/usage-source.json`; until you confirm in the browser, the join waits in `~/.fluence/usage-join.json`.

## Remove

Run `AI Spend: Leave the Top 100` first if you joined, uninstall the plugin, then delete `~/.fluence/usage-source.json` and `~/.cache/ai-spend`.

## Full access

The plugin runs a Node.js worker, because Orca's panels cannot read files or use the network. The worker reads the usage logs, the plan names in the sign-in files of Claude Code and Codex, and starts only `security` (macOS Keychain), `sqlite3` (when Node cannot read a database) and Orca's own command line, to open the panel.

## Source

`dist/panel.html` is built from `src/panel.tsx`, not minified:

```sh
npm install
npm run build
```

`src/core/` counts usage and prices. `src/app.tsx` and `src/card.tsx` draw the card; they are shared with AI Spend for BB, and `src/orca-sdk.tsx` connects them to Orca.

[MIT](LICENSE)
