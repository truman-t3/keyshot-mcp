import fs from "node:fs";
import { validateReleaseReadiness } from "./release-changelog.mjs";

const expected =
  process.argv.slice(2).find((argument) => !argument.startsWith("--")) ||
  process.env.RELEASE_VERSION;
const pkg = readJson("../package.json");
const server = readJson("../server.json");
const glama = readJson("../glama.json");
const lobe = readJson("../lhm.plugin.json");
const plugin = readJson("../.claude-plugin/plugin.json");
const marketplace = readJson("../.claude-plugin/marketplace.json");
const versionSource = readText("../src/version.ts");
const readmeSource = readText("../README.md");
const skillSource = readText("../skills/keyshot-mcp/SKILL.md");
const changelogSource = readText("../CHANGELOG.md");
const supportSource = readText("../SUPPORT.md");
const conductSource = readText("../CODE_OF_CONDUCT.md");
const toolsDocSource = readText("../docs/TOOLS.md");
const resultSource = readText("../src/result.ts");
const previewSource = readText("../src/preview.ts");
const logoSource = fs.readFileSync(
  new URL("../assets/logo-lockup.png", import.meta.url),
);
const { TOOL_CATALOG } = await import("../dist/tools/catalog.js");
const { VERSION: builtVersion } = await import("../dist/version.js");

const runtimeVersion = versionSource.match(
  /VERSION\s*=\s*["']([^"']+)["']/,
)?.[1];
const skillVersion = skillSource.match(/^version:\s*([^\s]+)$/m)?.[1];
const versions = [
  pkg.version,
  server.version,
  server.packages?.[0]?.version,
  runtimeVersion,
  builtVersion,
  skillVersion,
  lobe.version,
  plugin.version,
  marketplace.metadata?.version,
  marketplace.plugins?.[0]?.version,
];

if (expected && versions.some((version) => version !== expected)) {
  throw new Error(
    `Release version mismatch. Expected ${expected}; found ${versions.join(", ")}.`,
  );
}
if (new Set(versions).size !== 1)
  throw new Error(`Version fields do not match: ${versions.join(", ")}.`);
if (pkg.mcpName !== server.name)
  throw new Error("package.json mcpName must match server.json name.");
if (server.packages?.[0]?.identifier !== pkg.name)
  throw new Error("server.json npm identifier must match package.json name.");
if (
  glama.$schema !== "https://glama.ai/mcp/schemas/server.json" ||
  !glama.maintainers?.includes("truman-t3")
) {
  throw new Error("glama.json must identify truman-t3 as a maintainer.");
}
if (
  lobe.identifier !== "truman-t3-keyshot-mcp" ||
  lobe.tools?.length !== TOOL_CATALOG.length ||
  lobe.resources?.length !== 1 ||
  lobe.prompts?.length !== 2
) {
  throw new Error(
    "lhm.plugin.json must describe the claimed listing and all public capabilities.",
  );
}
if (plugin.mcpServers?.keyshot?.args?.at(-1) !== `keyshot-mcp@${pkg.version}`)
  throw new Error("The Claude plugin must use the matching npm version.");
for (const required of [
  ".claude-plugin",
  "skills",
  "docs",
  "glama.json",
  "lhm.plugin.json",
  "CHANGELOG.md",
  "SUPPORT.md",
  "CODE_OF_CONDUCT.md",
  "scripts/keyshot-material-smoke.mjs",
  "scripts/keyshot-output-smoke.mjs",
]) {
  if (!pkg.files?.includes(required))
    throw new Error(`The npm package must include ${required}.`);
}
for (const relativePath of [
  "../examples/demo/unsupported-wavefront.mtl",
  "../docs/RELEASE-READINESS.md",
]) {
  if (!fs.existsSync(new URL(relativePath, import.meta.url)))
    throw new Error(
      `Required release validation asset is missing: ${relativePath}.`,
    );
}
for (const requiredCommunityFile of [
  "../.github/CODEOWNERS",
  "../.github/dependabot.yml",
  "../.github/pull_request_template.md",
  "../.github/ISSUE_TEMPLATE/bug-report.yml",
  "../.github/ISSUE_TEMPLATE/feature-request.yml",
  "../.github/ISSUE_TEMPLATE/config.yml",
  "../.github/workflows/codeql.yml",
]) {
  if (!fs.existsSync(new URL(requiredCommunityFile, import.meta.url))) {
    throw new Error(
      `Required community file is missing: ${requiredCommunityFile}.`,
    );
  }
}
if (
  !supportSource.includes("security/advisories/new") ||
  !conductSource.includes("Community Code of Conduct")
) {
  throw new Error(
    "Support and community conduct guidance must remain available.",
  );
}
for (const [name, source] of [
  ["README.md", readmeSource],
  ["SECURITY.md", readText("../SECURITY.md")],
]) {
  if (source.includes("\uFFFD") || source.includes("���"))
    throw new Error(`${name} contains Unicode replacement characters.`);
}
validateReleaseReadiness(
  readmeSource,
  changelogSource,
  pkg.version,
  process.argv.includes("--ready"),
);
if (
  TOOL_CATALOG.length !== 28 ||
  new Set(TOOL_CATALOG.map((tool) => tool.name)).size !== TOOL_CATALOG.length
) {
  throw new Error("The release must contain 28 unique MCP tools.");
}
if (!TOOL_CATALOG.some((tool) => tool.name === "keyshot_preview_render")) {
  throw new Error("keyshot_preview_render is missing from the tool catalog.");
}
if (!TOOL_CATALOG.some((tool) => tool.name === "keyshot_sync_saved_scene")) {
  throw new Error("keyshot_sync_saved_scene is missing from the tool catalog.");
}
for (const tool of TOOL_CATALOG) {
  if (
    !tool.title ||
    !tool.description ||
    !tool.inputSchema ||
    !tool.outputSchema ||
    !tool.annotations
  ) {
    throw new Error(`Incomplete public metadata for ${tool.name}.`);
  }
  if (!toolsDocSource.includes(`### \`${tool.name}\``))
    throw new Error(`docs/TOOLS.md is missing ${tool.name}.`);
}
if (
  !resultSource.includes("structuredContent") ||
  !resultSource.includes('type: "image"')
) {
  throw new Error(
    "MCP responses must preserve structured content and support image content.",
  );
}
for (const marker of [
  "MAX_PREVIEW_BYTES",
  "PNG_SIGNATURE",
  ".keyshot-mcp-preview",
]) {
  if (!previewSource.includes(marker))
    throw new Error(`Preview safety marker ${marker} is missing.`);
}
if (
  logoSource.length < 8 ||
  !logoSource
    .subarray(0, 8)
    .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
  !readmeSource.includes('src="assets/logo-lockup.png"')
) {
  throw new Error(
    "The release must include and display the KeyShot MCP project logo.",
  );
}
console.log(
  `Release metadata is consistent for ${pkg.name}@${pkg.version} with ${TOOL_CATALOG.length} tools.`,
);

function readText(relativePath) {
  return fs.readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

function readJson(relativePath) {
  return JSON.parse(readText(relativePath));
}
