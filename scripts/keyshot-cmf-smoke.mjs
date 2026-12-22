import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { getConfig } from "../dist/config.js";
import { VERSION } from "../dist/version.js";

const args = process.argv.slice(2);
assert.ok(
  args.length === 0 || (args.length === 2 && args[0] === "--package-root"),
  "Usage: keyshot-cmf-smoke.mjs [--package-root <installed package directory>]",
);
const root = args[1]
  ? path.resolve(args[1])
  : fileURLToPath(new URL("../", import.meta.url));
const config = getConfig();
const base = config.keyshotOutputDir;
await fs.mkdir(base, { recursive: true });
const dir = await fs.realpath(await fs.mkdtemp(path.join(base, "cmf-")));
const modelPath = path.join(root, "examples/demo/keyshot-mcp-cube.obj");
const client = new Client({ name: "keyshot-cmf-smoke", version: VERSION });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(root, "dist/index.js")],
  env: {
    ...process.env,
    KEYSHOT_OUTPUT_DIR: dir,
    KEYSHOT_ALLOW_EXTERNAL_OUTPUTS: "false",
  },
  stderr: "pipe",
});
const quality = { width: 384, height: 216, samples: 8 };
// At the first pixel all PNG filter predictors are zero. Only inspect our
// small, non-interlaced 8-bit KeyShot test renders, not arbitrary images.
async function corner(file) {
  const png = await fs.readFile(file);
  assert.equal(png[24], 8);
  assert.ok([2, 6].includes(png[25]));
  assert.equal(png[28], 0);
  const parts = [];
  for (let offset = 8; offset + 12 <= png.length; ) {
    const size = png.readUInt32BE(offset);
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT")
      parts.push(png.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  const data = inflateSync(Buffer.concat(parts), {
    maxOutputLength: 8 * 1024 * 1024,
  });
  return [data[1], data[2], data[3], png[25] === 6 ? data[4] : 255];
}
const hash = async (file) =>
  createHash("sha256")
    .update(await fs.readFile(file))
    .digest("hex");
async function call(tool, args, ok = true) {
  const response = await client.callTool(
    {
      name: "keyshot_" + tool,
      arguments: args,
    },
    { timeout: config.keyshotTimeoutMs + 30000 },
  );
  const result = response.structuredContent;
  assert.ok(result, JSON.stringify(response.content[0]).slice(0, 500));
  assert.equal(result.ok, ok, tool + ": " + result.error);
  for (const file of result.outputFiles) {
    const rel = path.relative(dir, await fs.realpath(file));
    assert.ok(!rel.startsWith("..") && !path.isAbsolute(rel));
  }
  if (tool === "preview_render") {
    const image = response.content.find((item) => item.type === "image");
    assert.equal(image?.mimeType, "image/png");
    assert.ok(
      Buffer.from(image.data, "base64").equals(
        await fs.readFile(path.join(dir, args.outputPath)),
      ),
    );
  }
  console.log(tool, ok ? "ok" : "rejected as expected");
  return ok ? result.data : result;
}
try {
  await client.connect(transport);
  assert.equal(client.getServerVersion().version, VERSION);
  assert.equal((await client.listTools()).tools.length, 28);
  const modelHash = await hash(modelPath);
  const product = await call("product_render", {
    modelPath,
    ...quality,
    backgroundColor: "#FF0000",
  });
  const red = await corner(product.renders[0].outputPath);
  assert.ok(
    red[0] > 220 && red[1] < 20 && red[2] < 20 && red[3] === 255,
    JSON.stringify(red),
  );
  const front = await call("apply_camera_preset", {
    scenePath: product.savedScene,
    presetName: "Front",
    cameraName: "Front",
    outputScenePath: "front.bip",
  });
  const { savedScene: scenePath } = await call("fit_camera", {
    scenePath: front.savedScene,
    cameraName: "Front",
    width: 960,
    height: 540,
    outputScenePath: "base.bip",
  });
  const sourceHash = await hash(scenePath);
  const { objects } = await call("inspect_scene", { scenePath });
  const {
    name: objectName,
    path: objectPath,
    material: materialName,
  } = objects[0];
  const target = { scenePath, materialName };
  const broken = await call(
    "edit_material_graph",
    {
      ...target,
      operations: [
        { action: "disconnect", targetNode: "root", targetInput: "surface" },
      ],
      outputScenePath: "broken.bip",
    },
    false,
  );
  assert.equal(broken.errorCode, "MATERIAL_GRAPH_FAILED");
  assert.deepEqual(broken.outputFiles, []);
  await assert.rejects(fs.access(path.join(dir, "broken.bip")), {
    code: "ENOENT",
  });
  const preview = async (file, name) =>
    call("preview_render", {
      scenePath: file,
      outputPath: name + ".png",
      ...quality,
    });
  const scene = await call("list_materials", { scenePath, scope: "scene" });
  assert.ok(scene.sceneMaterials.includes(materialName));
  for (const scope of ["library", "all"]) {
    const list = await call("list_materials", {
      scenePath,
      scope,
      query: "glass",
      limit: 1,
    });
    assert.ok(list.libraryMaterials.length <= 1);
    if (list.libraryCount) assert.match(list.libraryMaterials[0], /glass/i);
  }
  const material = await call("get_material", target);
  const byObject = await call("get_material", { scenePath, objectName });
  assert.deepEqual(byObject.parameters, material.parameters);
  assert.ok(material.nodes.length >= 2);
  const parameters = { diffuse: "#2B3A42", roughness: 0.3 };
  const edited = await call("set_material_parameters", {
    ...target,
    parameters,
    outputScenePath: "edited.bip",
  });
  const read = await call("get_material", {
    ...target,
    scenePath: edited.savedScene,
  });
  assert.ok(Math.abs(read.parameters.roughness - 0.3) < 0.00001);
  assert.ok(Math.abs(read.parameters.diffuse[0] - 0.024158) < 0.00001);
  await preview(edited.savedScene, "edited");
  const renamed = await call("rename_material", {
    ...target,
    newName: "CMF Blue",
    outputScenePath: "renamed.bip",
  });
  assert.ok(
    (
      await call("inspect_scene", { scenePath: renamed.savedScene })
    ).materials.includes("CMF Blue"),
  );
  const port = { targetNode: "surface", targetInput: "diffuse" };
  const linked = await call("edit_material_graph", {
    ...target,
    operations: [
      { action: "add_node", nodeType: "ColorInvert", nodeId: "invert" },
      { action: "connect", sourceNode: "invert", ...port },
    ],
    outputScenePath: "connected.bip",
  });
  const graph = await call("get_material", {
    ...target,
    scenePath: linked.savedScene,
  });
  const link = graph.connections.find((c) => c.targetInput === "diffuse");
  assert.ok(link);
  assert.equal(
    graph.nodes.find((n) => n.id === link.sourceNode)?.type.name,
    "lux_color_invert",
  );
  const unlinked = await call("edit_material_graph", {
    ...target,
    scenePath: linked.savedScene,
    operations: [
      { action: "disconnect", ...port },
      { action: "remove_node", nodeId: link.sourceNode },
    ],
    outputScenePath: "unlinked.bip",
  });
  const restored = await call("get_material", {
    ...target,
    scenePath: unlinked.savedScene,
  });
  // Saving can introduce internal lux_const_color nodes even after disconnect.
  assert.ok(!restored.nodes.some((n) => n.type.name === "lux_color_invert"));
  assert.ok(!restored.connections.some((c) => c.targetInput === "diffuse"));
  assert.deepEqual(restored.parameters.diffuse, material.parameters.diffuse);
  const bg = await call("set_environment", {
    scenePath,
    backgroundColor: "#FFFFFF",
    rotation: 25,
    brightness: 1,
    outputScenePath: "white.bip",
  });
  const env = await call("list_environments", { scenePath: bg.savedScene });
  assert.deepEqual(env.active.backgroundColor, [1, 1, 1]);
  assert.ok(Math.abs(env.active.rotation - 25) < 0.001);
  await preview(bg.savedScene, "white");
  const white = await corner(path.join(dir, "white.png"));
  assert.ok(
    white.slice(0, 3).every((v) => v > 220) && white[3] === 255,
    JSON.stringify(white),
  );
  await call("preview_render", {
    ...quality,
    scenePath: bg.savedScene,
    transparentBackground: true,
    outputPath: "transparent.png",
  });
  assert.equal((await corner(path.join(dir, "transparent.png")))[3], 0);
  const badEnvironment = await call(
    "set_environment",
    {
      scenePath,
      environmentName: "Missing-Test-Environment",
      outputScenePath: "missing.bip",
    },
    false,
  );
  assert.equal(badEnvironment.errorCode, "ENVIRONMENT_SELECTION_FAILED");
  await assert.rejects(fs.access(path.join(dir, "missing.bip")), {
    code: "ENOENT",
  });
  const hidden = await call("set_visibility", {
    scenePath,
    objectPath,
    visible: false,
    outputScenePath: "hidden.bip",
  });
  await preview(hidden.savedScene, "hidden");
  for (const padding of [0.1, 0.2]) {
    const fit = await call("fit_camera", {
      scenePath,
      padding,
      cameraName: "Product Hero",
      width: quality.width,
      height: quality.height,
      outputScenePath: "fit" + padding + ".bip",
    });
    await preview(fit.savedScene, "fit" + padding);
  }
  const batch = {
    scenePath,
    outputDir: "matrix",
    cameras: ["Front", "Product Hero"],
    qualityPreset: "preview",
    variants: [
      {
        name: "Blue",
        materialParameters: [{ materialName, parameters }],
        backgroundColor: "#00FF00",
      },
      { name: "Original" },
    ],
  };
  const matrix = await call("render_variants", batch);
  assert.equal(matrix.succeeded, 4);
  const green = await corner(matrix.results[0].outputPath);
  assert.ok(
    green[0] < 20 && green[1] > 220 && green[2] < 20 && green[3] === 255,
    JSON.stringify(green),
  );
  assert.deepEqual(await corner(matrix.results[2].outputPath), red);
  for (const keepGoing of [true, false]) {
    const { data } = await call(
      "render_variants",
      {
        ...batch,
        ...quality,
        outputDir: "partial-" + keepGoing,
        continueOnError: keepGoing,
        variants: [
          { name: "first" },
          {
            name: "missing",
            materialAssignments: [
              { objectPath, presetName: "Missing-Test-Preset" },
            ],
          },
          { name: "last" },
        ],
      },
      false,
    );
    assert.deepEqual(
      [data.total, data.succeeded, data.failed, data.skipped],
      keepGoing ? [6, 4, 2, 0] : [6, 2, 2, 2],
    );
    assert.deepEqual(
      data.results.map((view) => view.camera),
      [...batch.cameras, ...batch.cameras, ...batch.cameras],
    );
  }
  const hashes = await Promise.all(
    matrix.results.map((r) => hash(r.outputPath)),
  );
  assert.equal(new Set(hashes).size, 4);
  const conflict = await call("render_variants", batch, false);
  assert.equal(conflict.data.failed, 4);
  assert.deepEqual(
    await Promise.all(matrix.results.map((r) => hash(r.outputPath))),
    hashes,
  );
  await call(
    "set_material_parameters",
    { ...target, parameters, outputScenePath: scenePath, overwrite: true },
    false,
  );
  assert.equal(await hash(scenePath), sourceHash);
  assert.equal(await hash(modelPath), modelHash);
  console.log("CMF checks passed / CMF 验证通过:", dir);
} finally {
  await client.close();
}
