import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

/**
 * The key Orca knows this copy by: an installed plugin lives in plugins/<publisher>.ai-spend/, a development folder anywhere.
 * @param {string} file
 */
export function pluginKey(file) {
  return /[\\/]plugins[\\/]([a-z0-9-]+\.ai-spend)[\\/]/.exec(file)?.[1] ?? "local.ai-spend";
}

/**
 * Orca has no host method that opens a panel; its command line does. The app carries a copy beside the script that runs
 * this worker; `orca` on the PATH is there only when the person installed it.
 * @param {string[]} argv
 * @returns {[string, string[]]}
 */
export function orcaCommand(argv = process.argv) {
  const bundled = resolve(argv[1] ?? "", "../../cli/index.js");
  return existsSync(bundled) ? [process.execPath, [bundled]] : ["orca", []];
}

export async function openPanel() {
  const [program, args] = orcaCommand();
  const key = pluginKey(fileURLToPath(import.meta.url));
  await promisify(execFile)(program, [...args, "plugin", "open", key, "--panel", "spend"], { timeout: 15_000, windowsHide: true });
}
