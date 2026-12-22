import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { VERSION } from "../src/version.js";
import { TOOL_CATALOG } from "../src/tools/catalog.js";
import {
  applyCameraPresetSchema,
  applyMaterialInputSchema,
  applyMaterialPresetInputSchema,
  batchRenderSchema,
  importModelSchema,
  productRenderInputSchema,
  previewRenderSchema,
  renderAllCamerasSchema,
  renderQueueSchema,
  renderSchema,
  saveSceneSchema,
  scenePathSchema,
  setCameraInputSchema,
  setEnvironmentSchema,
  syncSavedSceneSchema,
  setVisibilityInputSchema,
  listMaterialsSchema,
  getMaterialInputSchema,
  setMaterialParametersInputSchema,
  renameMaterialSchema,
  editMaterialGraphInputSchema,
  listEnvironmentsSchema,
  fitCameraSchema,
  renderVariantsInputSchema,
} from "../src/schemas.js";

const publicSchemas = {
  applyCameraPresetSchema,
  applyMaterialInputSchema,
  applyMaterialPresetInputSchema,
  batchRenderSchema,
  importModelSchema,
  productRenderInputSchema,
  previewRenderSchema,
  renderAllCamerasSchema,
  renderQueueSchema,
  renderSchema,
  saveSceneSchema,
  scenePathSchema,
  setCameraInputSchema,
  setEnvironmentSchema,
  syncSavedSceneSchema,
  setVisibilityInputSchema,
  listMaterialsSchema,
  getMaterialInputSchema,
  setMaterialParametersInputSchema,
  renameMaterialSchema,
  editMaterialGraphInputSchema,
  listEnvironmentsSchema,
  fitCameraSchema,
  renderVariantsInputSchema,
};

describe("public metadata", () => {
  it("keeps platform input schemas identical to the public tool catalog", () => {
    const platform = JSON.parse(
      fs.readFileSync(new URL("../lhm.plugin.json", import.meta.url), "utf8"),
    );
    for (const tool of TOOL_CATALOG) {
      const entry = platform.tools.find(
        (item: { name: string }) => item.name === tool.name,
      );
      expect(entry?.inputSchema, tool.name).toEqual(
        z.toJSONSchema(tool.inputSchema, { io: "input", target: "draft-7" }),
      );
    }
  });
  it("extracts bilingual release notes and rejects missing releases", () => {
    const script = fileURLToPath(
      new URL("../scripts/release-notes.mjs", import.meta.url),
    );
    const notes = execFileSync(process.execPath, [script, "0.13.0"], {
      encoding: "utf8",
    });
    expect(notes).toContain("2026-07-28");
    expect(notes).toContain("事件推送");
    expect(notes).not.toContain("## [0.12.1]");
    expect(() =>
      execFileSync(process.execPath, [script, "9.9.9"], { stdio: "pipe" }),
    ).toThrow();
  });
  it("describes every public input parameter", () => {
    for (const [schemaName, schema] of Object.entries(publicSchemas)) {
      const properties = z.toJSONSchema(schema, { io: "input" }).properties;
      for (const parameter of Object.keys(schema.shape)) {
        expect(
          properties?.[parameter]?.description,
          `${schemaName}.${parameter}`,
        ).toBeTruthy();
      }
    }
  });

  it("ships valid Glama ownership metadata", () => {
    const glama = JSON.parse(
      fs.readFileSync(new URL("../glama.json", import.meta.url), "utf8"),
    );
    expect(glama).toEqual({
      $schema: "https://glama.ai/mcp/schemas/server.json",
      maintainers: ["truman-t3"],
    });
  });

  it("ships a versioned Agent Skill with safe operating guidance", () => {
    const skill = fs.readFileSync(
      new URL("../skills/keyshot-mcp/SKILL.md", import.meta.url),
      "utf8",
    );
    expect(skill).toMatch(/^---\r?\n[\s\S]+?\r?\n---/);
    expect(skill).toContain("name: keyshot-mcp");
    expect(skill).toContain(`version: ${VERSION}`);
    expect(skill).toContain(
      "Never request, print, store, or upload license credentials.",
    );
    expect(skill).toContain("keyshot_product_render");
  });

  it("keeps README UTF-8 clean and release examples current", () => {
    const readme = fs.readFileSync(
      new URL("../README.md", import.meta.url),
      "utf8",
    );
    expect(readme).not.toContain("\uFFFD");
    expect(readme).not.toContain("���");
    expect(readme).toContain("Useful for your KeyShot workflow?");
    expect(readme).toContain("如果它改善了你的 KeyShot 工作流");
    expect(readme).toContain(`keyshot-mcp@${VERSION}`);
    expect(readme).toContain('src="assets/logo-lockup.png"');
    expect(readme).toContain(
      "Product rendering in KeyShot, guided by your AI agent.",
    );
    expect(readme).toContain("### 核心特点");
  });

  it("ships community support and contribution metadata", () => {
    for (const relativePath of [
      "../SUPPORT.md",
      "../CODE_OF_CONDUCT.md",
      "../CONTRIBUTING.md",
      "../.github/CODEOWNERS",
      "../.github/dependabot.yml",
      "../.github/pull_request_template.md",
      "../.github/ISSUE_TEMPLATE/bug-report.yml",
      "../.github/ISSUE_TEMPLATE/feature-request.yml",
      "../.github/ISSUE_TEMPLATE/config.yml",
      "../.github/workflows/codeql.yml",
    ]) {
      expect(fs.existsSync(new URL(relativePath, import.meta.url))).toBe(true);
    }

    const security = fs.readFileSync(
      new URL("../SECURITY.md", import.meta.url),
      "utf8",
    );
    expect(security).toContain("security/advisories/new");
  });
});
