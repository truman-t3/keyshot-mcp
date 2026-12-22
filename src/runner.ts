import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { ServerConfig } from "./config.js";
import { localFailure, withErrorGuidance } from "./result.js";
import { assertOutputFilesSafe, normalizeOutputPaths } from "./output-paths.js";
import { allocateAutomaticProductOutputs } from "./output-collisions.js";
import {
  hasSolidBackground,
  rememberSolidBackground,
} from "./scene-background.js";
import type { KeyShotRequest, KeyShotResult } from "./types.js";

let queue: Promise<unknown> = Promise.resolve();

export function runKeyShotSerialized(
  config: ServerConfig,
  request: KeyShotRequest,
): Promise<KeyShotResult> {
  const run = queue
    .then(() => runKeyShot(config, request))
    .catch((error) => localFailure(errorMessage(error)));
  queue = run.catch(() => undefined);
  return run;
}

async function runKeyShot(
  config: ServerConfig,
  request: KeyShotRequest,
): Promise<KeyShotResult> {
  if (
    isPathLike(config.keyshotHeadlessExe) &&
    !(await exists(config.keyshotHeadlessExe))
  ) {
    return localFailure(
      `KeyShot headless executable not found: ${config.keyshotHeadlessExe}`,
    );
  }

  const bridgeExists = await exists(config.bridgeScriptPath);
  if (!bridgeExists) {
    return localFailure(
      `KeyShot bridge script not found: ${config.bridgeScriptPath}`,
    );
  }

  if (request.scenePath && !(await exists(request.scenePath))) {
    return localFailure(`Scene file not found: ${request.scenePath}`);
  }

  await fs.mkdir(config.tmpDir, { recursive: true, mode: 0o700 });
  await fs.mkdir(config.keyshotOutputDir, { recursive: true });

  let normalizedRequest: KeyShotRequest;
  try {
    normalizedRequest = await normalizeOutputPaths(config, request);
    if (normalizedRequest.operation === "product_render") {
      normalizedRequest =
        await allocateAutomaticProductOutputs(normalizedRequest);
    }
    normalizedRequest._protectedInputPaths = [
      ...(Array.isArray(request._protectedInputPaths)
        ? request._protectedInputPaths
        : []),
      config.bridgeScriptPath,
      config.materialPresetsPath,
      config.cameraPresetsPath,
    ];
    await assertOutputFilesSafe(normalizedRequest);
  } catch (error) {
    return localFailure(errorMessage(error));
  }

  if (normalizedRequest.operation === "product_render") {
    for (const field of ["modelPath", "baseScenePath"] as const) {
      const value = normalizedRequest[field];
      if (typeof value === "string" && !(await exists(value))) {
        return localFailure(
          `${field === "modelPath" ? "Model" : "Base scene"} file not found: ${value}`,
        );
      }
    }
  }

  const requestDir = await fs.mkdtemp(path.join(config.tmpDir, "run-"));
  const argsPath = path.join(requestDir, "args.json");
  const resultPath = path.join(requestDir, "result.json");
  let renderStageDir: string | undefined;

  const args = [
    ...config.keyshotLicenseArgs,
    "-progress",
    ...(normalizedRequest.scenePath ? [normalizedRequest.scenePath] : []),
    "-script",
    config.bridgeScriptPath,
    argsPath,
    resultPath,
  ];

  try {
    renderStageDir = await createRenderStage(config, normalizedRequest);
    const source =
      normalizedRequest.scenePath ?? normalizedRequest.baseScenePath;
    const copy = normalizedRequest.outputScenePath;
    const solid =
      normalizedRequest.backgroundColor !== undefined ||
      (Boolean(renderStageDir || copy) &&
        typeof source === "string" &&
        !normalizedRequest.environmentPath &&
        !normalizedRequest.environmentName &&
        (await hasSolidBackground(config.keyshotOutputDir, source)));
    const payload = {
      ...normalizedRequest,
      transparentBackground:
        normalizedRequest.transparentBackground ?? (solid ? false : undefined),
      defaults: {
        outputDir: config.keyshotOutputDir,
        allowExternalOutputs: config.keyshotAllowExternalOutputs,
        renderStageDir,
      },
    };
    await fs.writeFile(argsPath, JSON.stringify(payload, null, 2), {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    const processResult = await spawnWithTimeout(
      config.keyshotHeadlessExe,
      args,
      config.keyshotTimeoutMs,
    );
    const stdoutTail = tail(processResult.stdout, 6000);
    const stderrTail = tail(processResult.stderr, 6000);

    let parsed: KeyShotResult | null = null;
    if (await exists(resultPath)) {
      try {
        parsed = JSON.parse(
          await fs.readFile(resultPath, "utf8"),
        ) as KeyShotResult;
      } catch (error) {
        return localFailure(
          `Could not parse KeyShot result JSON: ${errorMessage(error)}`,
          {
            keyshotStdoutTail: stdoutTail,
            warnings: stderrTail ? [`stderr: ${stderrTail}`] : [],
          },
        );
      }
    }

    if (processResult.spawnError) {
      return localFailure(
        `Could not start KeyShot headless: ${processResult.spawnError}`,
        {
          keyshotStdoutTail: stdoutTail,
          warnings: stderrTail ? [`stderr: ${stderrTail}`] : [],
        },
      );
    }

    if (processResult.timedOut) {
      return localFailure(
        `KeyShot timed out after ${config.keyshotTimeoutMs}ms`,
        {
          data: parsed?.data ?? null,
          outputFiles: parsed?.outputFiles ?? [],
          warnings: [
            ...(parsed?.warnings ?? []),
            ...(stderrTail ? [`stderr: ${stderrTail}`] : []),
          ],
          keyshotStdoutTail: stdoutTail,
        },
      );
    }

    if (!parsed) {
      return localFailure(
        `KeyShot did not produce a result file. Exit code: ${processResult.exitCode ?? "unknown"}`,
        {
          keyshotStdoutTail: stdoutTail,
          warnings: stderrTail ? [`stderr: ${stderrTail}`] : [],
        },
      );
    }

    parsed.keyshotStdoutTail = stdoutTail || parsed.keyshotStdoutTail || "";
    if (
      solid &&
      typeof copy === "string" &&
      parsed.outputFiles.includes(copy)
    ) {
      await rememberSolidBackground(
        config.keyshotOutputDir,
        copy,
        parsed.warnings,
      );
    }
    if (stderrTail)
      parsed.warnings = [...parsed.warnings, `stderr: ${stderrTail}`];

    if (processResult.exitCode !== 0 && parsed.ok) {
      return withErrorGuidance({
        ...parsed,
        ok: false,
        error: `KeyShot exited with code ${processResult.exitCode}`,
      });
    }

    return withErrorGuidance(parsed);
  } finally {
    // A killed headless process cannot run the bridge's finally block.
    if (renderStageDir)
      await cleanupRenderStage(renderStageDir).catch(() => undefined);
    // Best-effort cleanup of temporary request and result files.
    await cleanupTmp([argsPath, resultPath]).catch(() => undefined);
    await fs.rmdir(requestDir).catch(() => undefined);
  }
}

async function createRenderStage(
  config: ServerConfig,
  request: KeyShotRequest,
) {
  if (
    ![
      "render",
      "batch_render",
      "render_all_cameras",
      "render_variants",
      "product_render",
    ].includes(request.operation)
  )
    return;
  const directory =
    typeof request.outputPath === "string"
      ? path.dirname(request.outputPath)
      : typeof request.outputDir === "string"
        ? request.outputDir
        : config.keyshotOutputDir;
  await fs.mkdir(directory, { recursive: true });
  return fs.mkdtemp(
    path.join(await fs.realpath(directory), ".keyshot-mcp-render-"),
  );
}

async function cleanupRenderStage(directory: string) {
  if ((await fs.realpath(directory)) !== directory) return;
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (entry.isFile() && /^frame\.(png|jpe?g|tiff?|exr)$/i.test(entry.name))
      await fs.unlink(path.join(directory, entry.name));
  }
  await fs.rmdir(directory);
}

async function cleanupTmp(paths: string[]): Promise<void> {
  await Promise.all(
    paths.map(async (filePath) => {
      if (await exists(filePath)) {
        await fs.rm(filePath, { force: true });
      }
    }),
  );
}

export const MAX_CAPTURE_CHARS = 64 * 1024;

export function spawnWithTimeout(
  command: string,
  args: string[],
  timeoutMs: number,
): Promise<{
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnError: string | null;
}> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    let spawnError: string | null = null;

    const timer = setTimeout(() => {
      timedOut = true;
      terminateProcessTree(child.pid, "SIGTERM");
      setTimeout(() => {
        if (!settled && process.platform !== "win32")
          terminateProcessTree(child.pid, "SIGKILL");
      }, 2500).unref();
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      stdout = appendBounded(stdout, String(chunk));
    });
    child.stderr?.on("data", (chunk) => {
      stderr = appendBounded(stderr, String(chunk));
    });
    child.on("error", (error) => {
      spawnError = errorMessage(error);
      stderr = appendBounded(stderr, spawnError);
    });
    child.on("close", (exitCode) => {
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr, timedOut, spawnError });
    });
  });
}

function terminateProcessTree(
  pid: number | undefined,
  signal: NodeJS.Signals,
): void {
  if (!pid) return;
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
    killer.on("error", () => undefined);
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // The process may already have exited.
    }
  }
}

function appendBounded(current: string, addition: string): string {
  const combined = current + addition;
  return combined.length <= MAX_CAPTURE_CHARS
    ? combined
    : combined.slice(combined.length - MAX_CAPTURE_CHARS);
}

function isPathLike(command: string): boolean {
  return (
    path.isAbsolute(command) || command.includes("/") || command.includes("\\")
  );
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function tail(value: string, maxChars: number): string {
  return value.length <= maxChars
    ? value
    : value.slice(value.length - maxChars);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
