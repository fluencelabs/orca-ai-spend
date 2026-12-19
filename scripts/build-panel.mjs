import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/*
  Bundles the panel into dist/panel.html, scripts and styles inline: a browser client of Orca loads a panel as one
  document. Not minified, so the published file can be read.
*/

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @param {string} [root] the package, or its staged copy
 * @param {string} [modules] where React is when the root has no node_modules of its own
 */
export async function buildPanel(root = ROOT, modules) {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ["src/panel.tsx"],
    outdir: "dist",
    write: false,
    bundle: true,
    format: "iife",
    target: "chrome130",
    jsx: "automatic",
    charset: "utf8",
    legalComments: "inline",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@get-bb/plugin-sdk/app": join(root, "src/orca-sdk.tsx") },
    ...(modules ? { nodePaths: [modules] } : {}),
    logLevel: "warning",
  });
  /** @param {string} extension */
  const text = (extension) => result.outputFiles.find((file) => file.path.endsWith(extension))?.text ?? "";
  // esbuild names each module by its path; the folder it was built in stays out of the published file.
  const script = text(".js").replace(/(\/\/ |")[^"\n]*\/node_modules\//g, "$1node_modules/").replaceAll("</script", "<\\/script");
  const html = [
    "<title>AI Spend</title>",
    `<style>\n${text(".css")}</style>`,
    '<div id="root"></div>',
    `<script>\n${script}</script>`,
    "",
  ].join("\n");
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(join(root, "dist/panel.html"), html);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildPanel();
