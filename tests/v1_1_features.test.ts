import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it } from "vitest";
import type { ServerConfig } from "../src/config.js";
import { localFailure } from "../src/result.js";
import {
  hasSolidBackground,
  rememberSolidBackground,
} from "../src/scene-background.js";
import {
  editMaterialGraphSchema,
  fitCameraSchema,
  getMaterialSchema,
  listMaterialsSchema,
  previewRenderInputSchema,
  renameMaterialSchema,
  renderVariantsSchema,
  setEnvironmentSchema,
  setMaterialParametersSchema,
  setVisibilitySchema,
} from "../src/schemas.js";
import { createKeyShotServer } from "../src/server.js";

const connections: Array<{
  client: Client;
  server: ReturnType<typeof createKeyShotServer>;
}> = [];

afterEach(async () => {
  await Promise.all(
    connections.splice(0).map(async ({ client, server }) => {
      await client.close();
      await server.close();
    }),
  );
});

describe("v1.1 non-GUI features", () => {
  it("verifies environment selection, including a silent failure", () => {
    const args = {
      scenePath: "base.bip",
      outputScenePath: "copy.bip",
      environmentName: "Studio",
      environmentPath: "test.hdr",
    };
    expect(setEnvironmentSchema.safeParse(args).success).toBe(false);
    for (const message of [
      "Environment not found in scene: Bad",
      "Cannot verify active environment name: Bad",
      "set environment file is unsupported or failed: returned false",
    ]) {
      expect(localFailure(message).errorCode).toBe(
        "ENVIRONMENT_SELECTION_FAILED",
      );
    }
  });

  it("keeps background choice optional and rejects string booleans", () => {
    const args = { scenePath: "base.bip" };
    expect(
      previewRenderInputSchema.parse(args).transparentBackground,
    ).toBeUndefined();
    expect(
      previewRenderInputSchema.parse({ ...args, transparentBackground: false })
        .transparentBackground,
    ).toBe(false);
    expect(
      previewRenderInputSchema.safeParse({
        ...args,
        transparentBackground: "false",
      }).success,
    ).toBe(false);
  });

  it("recognizes only the unchanged solid copy and records no scene metadata in the marker", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-bg-"));
    try {
      const copy = path.join(root, "studio.bip");
      fs.writeFileSync(copy, "old scene");
      const warnings: string[] = [];
      expect(await hasSolidBackground(root, copy)).toBe(false);
      await rememberSolidBackground(root, copy, warnings);
      expect(warnings).toEqual([]);
      expect(await hasSolidBackground(root, copy)).toBe(true);
      const dir = path.join(root, ".keyshot-mcp-background");
      const [name] = fs.readdirSync(dir);
      expect(name).toMatch(/^[a-f0-9]{64}$/);
      expect(fs.statSync(path.join(dir, name)).size).toBe(0);
      fs.writeFileSync(copy, "a different scene");
      expect(await hasSolidBackground(root, copy)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not follow a linked background directory, even when other external outputs are allowed", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-bg-"));
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-unrelated-"));
    try {
      const copy = path.join(root, "studio.bip");
      fs.writeFileSync(copy, "scene");
      fs.symlinkSync(
        other,
        path.join(root, ".keyshot-mcp-background"),
        process.platform === "win32" ? "junction" : "dir",
      );
      const warnings: string[] = [];
      await rememberSolidBackground(root, copy, warnings);
      expect(warnings).toHaveLength(1);
      expect(fs.readdirSync(other)).toEqual([]);
      await expect(hasSolidBackground(root, copy)).rejects.toThrow(/link/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(other, { recursive: true, force: true });
    }
  });

  it("passes an invalid preset to the bridge as a scoped setup error, not a whole-request failure", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-preset-"));
    try {
      const scenePath = path.join(root, "studio.bip");
      fs.writeFileSync(scenePath, "scene");
      const server = createKeyShotServer({
        ...testConfig(),
        keyshotOutputDir: root,
        tmpDir: root,
        keyshotHeadlessExe: process.execPath,
        keyshotTimeoutMs: 10000,
        keyshotLicenseArgs: [
          fileURLToPath(
            new URL("./fixtures/fake-keyshot.mjs", import.meta.url),
          ),
        ],
      });
      const client = new Client({ name: "variants-test", version: "1.1.0" });
      const [a, b] = InMemoryTransport.createLinkedPair();
      connections.push({ client, server });
      await Promise.all([server.connect(b), client.connect(a)]);
      const response = await client.callTool({
        name: "keyshot_render_variants",
        arguments: {
          scenePath,
          outputDir: "matrix",
          cameras: ["Front", "Side"],
          continueOnError: true,
          variants: [
            {
              name: "bad",
              materialAssignments: [
                { objectName: "Cap", presetName: "unknown-test-preset" },
              ],
            },
            {
              name: "valid",
              materialAssignments: [
                { objectName: "Cap", presetName: "Brushed Steel" },
              ],
            },
          ],
        },
      });
      expect(response.structuredContent?.data).toMatchObject({
        variants: [
          {
            name: "bad",
            _setupError: expect.stringMatching(/Material preset not found/),
          },
          {
            name: "valid",
            materialAssignments: [
              { objectName: "Cap", materialName: expect.any(String) },
            ],
          },
        ],
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps the lantern walkthrough compatible with the four-by-two render matrix", () => {
    const demo = fs.readFileSync(
      new URL("../examples/lantern-demo/README.md", import.meta.url),
      "utf8",
    );
    const blocks = [...demo.matchAll(/```json\s+([\s\S]+?)```/g)].map((match) =>
      JSON.parse(match[1]),
    );
    const batch = renderVariantsSchema.parse(
      blocks.find((block) => block.variants),
    );
    expect(batch.cameras).toEqual(["Lantern Front", "Lantern Hero"]);
    expect(batch.variants).toHaveLength(4);
    expect(batch.variants[3].materialParameters).toBeUndefined();
    expect(
      batch.variants
        .slice(0, 3)
        .every((variant) => variant.materialParameters?.length === 1),
    ).toBe(true);
  });

  it("rejects missing scenes and conflicting object or material selectors", () => {
    const base = { scenePath: "model.bip", outputScenePath: "copy.bip" };
    const target = { objectName: "Case", visible: false };
    expect(listMaterialsSchema.safeParse({ scope: "all" }).success).toBe(false);
    expect(listMaterialsSchema.safeParse({ scope: "library" }).success).toBe(
      true,
    );
    expect(
      setVisibilitySchema.safeParse({ ...base, ...target, targets: [target] })
        .success,
    ).toBe(false);
    expect(
      setVisibilitySchema.safeParse({
        ...base,
        targets: [{ ...target, objectPath: "/Other" }],
      }).success,
    ).toBe(false);
    const ambiguous = { ...base, objectName: "Case", materialName: "Metal" };
    expect(getMaterialSchema.safeParse(ambiguous).success).toBe(false);
    expect(
      setMaterialParametersSchema.safeParse({
        ...ambiguous,
        parameters: { roughness: 0.5 },
      }).success,
    ).toBe(false);
    expect(
      renderVariantsSchema.safeParse({
        ...base,
        outputDir: "matrix",
        variants: [
          {
            name: "A",
            materialParameters: [
              { ...ambiguous, parameters: { roughness: 0.5 } },
            ],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("requires an explicit boolean per shared edit, including variants", () => {
    const base = { scenePath: "lamp.bip", outputScenePath: "new.bip" };
    const target = { materialName: "Steel" };
    const edit = { ...target, parameters: { color: "#20556D" } };
    for (const [schema, fields] of [
      [setMaterialParametersSchema, edit],
      [renameMaterialSchema, { ...target, newName: "Frame" }],
      [
        editMaterialGraphSchema,
        {
          ...target,
          operations: [
            { action: "add_node", nodeId: "node", nodeType: "ColorInvert" },
          ],
        },
      ],
    ] as const) {
      const args = { ...base, ...fields };
      expect(schema.parse(args).allowSharedMaterial).toBeFalsy();
      expect(
        schema.parse({ ...args, allowSharedMaterial: true })
          .allowSharedMaterial,
      ).toBe(true);
      expect(
        schema.safeParse({ ...args, allowSharedMaterial: "true" }).success,
      ).toBe(false);
    }
    const matrix = {
      scenePath: base.scenePath,
      outputDir: "out",
      variants: [
        {
          name: "A",
          materialParameters: [{ ...edit, allowSharedMaterial: true }],
        },
        { name: "B", materialParameters: [edit] },
      ],
    };
    const result = renderVariantsSchema.parse(matrix);
    expect(
      result.variants.map((v) => v.materialParameters?.[0].allowSharedMaterial),
    ).toEqual([true, undefined]);
    expect(
      renderVariantsSchema.safeParse({
        ...matrix,
        variants: [
          {
            name: "A",
            materialParameters: [{ ...edit, allowSharedMaterial: 1 }],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it.each([
    ["Shared material 'Steel' is used by 2 objects", "MATERIAL_SCOPE_REQUIRED"],
    ["Cannot verify material usage for 'Steel'", "MATERIAL_SCOPE_REQUIRED"],
    ["Incomplete render: empty PNG", "RENDER_INCOMPLETE"],
  ])("returns actionable bilingual guidance for %s", (message, code) => {
    const failure = localFailure(message);
    expect(failure.errorCode).toBe(code);
    expect(failure.suggestions?.[0]).toMatch(/[a-z]/i);
    expect(failure.suggestions?.[1]).toMatch(/[\u4e00-\u9fff]/);
  });

  it("does not classify a normal GPU startup log as a GPU failure", () => {
    expect(
      localFailure("Camera not found", {
        keyshotStdoutTail: "OpenGL initialized, CUDA enabled",
      }).errorCode,
    ).not.toBe("GPU_RENDER_ERROR");
  });

  it("validates CMF material parameters, visibility, graph, fitCamera, and variants schemas", () => {
    expect(
      setMaterialParametersSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        materialName: "Mat_A",
        parameters: { diffuse: "#2B3A42", roughness: 0.25 },
        outputScenePath: "out.bip",
      }).success,
    ).toBe(true);

    expect(
      setMaterialParametersSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        materialName: "Mat_A",
        parameters: {},
        outputScenePath: "out.bip",
      }).success,
    ).toBe(false);

    expect(
      setVisibilitySchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        objectName: "Cap",
        visible: false,
        outputScenePath: "out.bip",
      }).success,
    ).toBe(true);

    expect(
      getMaterialSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
      }).success,
    ).toBe(false);

    expect(
      editMaterialGraphSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        materialName: "Mat_A",
        operations: [
          { action: "add_node", nodeType: "NoiseTexture", nodeId: "n1" },
          {
            action: "connect",
            sourceNode: "n1",
            targetNode: "root",
            targetInput: "bump",
          },
        ],
        outputScenePath: "out.bip",
      }).success,
    ).toBe(true);

    expect(
      fitCameraSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        padding: 0.12,
        outputScenePath: "out.bip",
      }).success,
    ).toBe(true);

    expect(
      setEnvironmentSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        backgroundColor: "#FFFFFF",
        outputScenePath: "out.bip",
      }).success,
    ).toBe(true);

    expect(
      renderVariantsSchema.safeParse({
        scenePath: "C:/scenes/a.bip",
        outputDir: "variants",
        cameras: ["Hero"],
        renderAllCameras: true,
        variants: [{ name: "v1" }],
      }).success,
    ).toBe(false);
  });

  it("classifies GPU/CUDA/OptiX and material parameter/graph errors", () => {
    const gpu = localFailure("KeyShot exited with code 1", {
      keyshotStdoutTail: "OptiX error: CUDA out of memory on device 0",
    });
    expect(gpu.errorCode).toBe("GPU_RENDER_ERROR");
    expect(gpu.suggestions?.length).toBeGreaterThanOrEqual(2);

    const paramErr = localFailure(
      "set material parameter 'diffuse' is unsupported or failed",
    );
    expect(paramErr.errorCode).toBe("MATERIAL_PARAMETER_FAILED");

    const graphErr = localFailure(
      "material graph connect is unsupported or failed",
    );
    expect(graphErr.errorCode).toBe("MATERIAL_GRAPH_FAILED");
  });

  it("serves the keyshot_cmf_materials prompt over MCP", async () => {
    const server = createKeyShotServer(testConfig());
    const client = new Client({ name: "keyshot-mcp-test", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    connections.push({ client, server });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const prompt = await client.getPrompt({
      name: "keyshot_cmf_materials",
      arguments: {
        scenePath: "C:/fixtures/speaker.bip",
        cmfSpec: "Anodized slate #2B3A42",
      },
    });
    expect(prompt.messages).toHaveLength(1);
    const content = prompt.messages[0].content;
    expect(content.type).toBe("text");
    if (content.type !== "text") throw new Error("Expected text content");
    expect(content.text).toContain("keyshot_set_material_parameters");
    expect(content.text).toContain("keyshot_render_variants");
    expect(content.text).toContain("#2B3A42");
  });

  it("ships valid Claude Code plugin and marketplace manifests", () => {
    const plugin = JSON.parse(
      fs.readFileSync(
        new URL("../.claude-plugin/plugin.json", import.meta.url),
        "utf8",
      ),
    );
    const marketplace = JSON.parse(
      fs.readFileSync(
        new URL("../.claude-plugin/marketplace.json", import.meta.url),
        "utf8",
      ),
    );
    expect(plugin.name).toBe("keyshot");
    expect(plugin.mcpServers.keyshot.command).toBe("npx");
    expect(marketplace.name).toBe("keyshot-mcp");
    expect(marketplace.plugins[0].name).toBe("keyshot");
  });
});

function testConfig(): ServerConfig {
  return {
    projectRoot: process.cwd(),
    keyshotHeadlessExe: "keyshot_headless.exe",
    keyshotOutputDir: process.cwd(),
    keyshotAllowExternalOutputs: false,
    keyshotLicenseArgs: [],
    keyshotTimeoutMs: 1_000,
    tmpDir: process.cwd(),
    bridgeScriptPath: "scripts/keyshot_bridge.py",
    materialPresetsPath: "presets/materials.json",
    cameraPresetsPath: "presets/cameras.json",
  };
}
