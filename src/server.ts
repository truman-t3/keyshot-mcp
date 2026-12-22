import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getConfig, type ServerConfig } from "./config.js";
import { toolResponse, localFailure } from "./result.js";
import { runKeyShotSerialized } from "./runner.js";
import { runRenderQueue } from "./queue.js";
import { loadMaterialPresets, findMaterialPreset } from "./presets.js";
import { loadCameraPresets, findCameraPreset } from "./camera-presets.js";
import {
  prepareProductRenderRequest,
  resolveMaterialAssignments,
} from "./product-render.js";
import { VERSION } from "./version.js";
import { applyRenderQuality } from "./quality.js";
import { runKeyShotDiagnostics } from "./diagnostics.js";
import { renderPreview } from "./preview.js";
import { syncSavedScene } from "./save-sync.js";
import {
  applyCameraPresetTool,
  applyMaterialPresetTool,
  applyMaterialTool,
  batchRenderTool,
  editMaterialGraphTool,
  fitCameraTool,
  getMaterialTool,
  importModelTool,
  inspectSceneTool,
  listCameraPresetsTool,
  listCamerasTool,
  listEnvironmentsTool,
  listMaterialPresetsTool,
  listMaterialsTool,
  previewRenderTool,
  productRenderTool,
  registrationOptions,
  renameMaterialTool,
  renderAllCamerasTool,
  renderQueueTool,
  renderTool,
  renderVariantsTool,
  saveSceneTool,
  setCameraTool,
  setEnvironmentTool,
  setMaterialParametersTool,
  setVisibilityTool,
  statusTool,
  syncSavedSceneTool,
} from "./tools/catalog.js";
import {
  applyMaterialSchema,
  applyMaterialPresetSchema,
  batchRenderInputSchema,
  editMaterialGraphSchema,
  getMaterialSchema,
  productRenderSchema,
  renderQueueInputSchema,
  renderAllCamerasInputSchema,
  renderInputSchema,
  renderVariantsSchema,
  scenePathSchema,
  setCameraSchema,
  setMaterialParametersSchema,
  setVisibilitySchema,
} from "./schemas.js";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createKeyShotServer(
  config: ServerConfig = getConfig(),
): McpServer {
  const server = new McpServer({
    name: "keyshot-mcp",
    version: VERSION,
  });

  server.registerResource(
    "keyshot-workflow",
    "keyshot://workflow",
    {
      title: "KeyShot MCP Workflow",
      description:
        "How this MCP server connects AI agents to KeyShot headless scripting.",
      mimeType: "text/plain",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          text: [
            "KeyShot MCP workflow:",
            "1. The user asks an AI agent to inspect, edit, or render a KeyShot scene.",
            "2. The MCP client sends a structured tool call to this server.",
            "3. This server runs a temporary Python script through KeyShot headless.",
            "4. KeyShot writes images or scene files and returns structured JSON results.",
            "5. Stable tools operate on saved files; they do not attach to the currently open, unsaved KeyShot GUI session.",
            "6. Reason: a persistent bridge tested through KeyShot Script Runner keeps the runner active and blocks normal GUI interaction, while the documented scripting API does not expose a supported non-blocking GUI service or main-thread callback lifecycle.",
            "7. If realtime GUI control is requested, explain this boundary, ask the user to save the scene, and offer to process a safe copy and return a preview.",
          ].join("\n"),
        },
      ],
    }),
  );

  server.registerPrompt(
    "keyshot_product_render",
    {
      title: "Render a KeyShot product scene",
      description:
        "Create a practical prompt for rendering or batch-rendering a KeyShot product scene.",
      argsSchema: z.object({
        modelPath: scenePathSchema.shape.scenePath.optional(),
        scenePath: scenePathSchema.shape.scenePath.optional(),
        goal: scenePathSchema.shape.scenePath.optional(),
      }),
    },
    async (args) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Use KeyShot MCP to prepare a product render.",
              args.modelPath
                ? `Model path: ${args.modelPath}`
                : args.scenePath
                  ? `Scene path: ${args.scenePath}`
                  : "Ask me for either a model path or a KeyShot scene path first.",
              args.goal
                ? `Goal: ${args.goal}`
                : "Inspect the scene and choose a suitable camera.",
              "Run keyshot_status first. For a model source, use keyshot_import_model to create a scene copy before inspection or preview. For an existing scene, inspect the saved scene directly.",
              "Call keyshot_preview_render and verify that image content was returned before describing visible composition, materials, or lighting. If the image is unavailable, report that limitation rather than inventing visual observations.",
              "Choose the final width and height before previewing. Use a preview with the same aspect ratio and preserve that ratio for the approved final render. If the ratio changes, preview again; existing-scene cameras are not automatically refitted.",
              "imageEmbedded=true confirms MCP image content, not that the client displayed it. If inline viewing is unavailable, explain how to expand tool details or offer a new safe PNG outputPath for local file viewing; never link a deleted temporary preview or upload it elsewhere.",
              "预览前先确定最终宽高比，正式出图保持同一比例；比例改变时重新预览，已有场景相机不会自动重新取景。imageEmbedded=true 不代表客户端已显示图片；必要时展开工具详情或经用户同意另存安全 PNG，不链接已删除的临时图、不上传图片。",
              "For changes you propose, explain the visible issue, target object or camera, intended parameters, and expected effect; obtain approval before editing. Reuse explicit approval already provided by the user without asking again.",
              "Apply approved edits to a scene copy, then preview the returned scene path again. Stop when the approved goal is met; do not repeatedly adjust the design without a user request. Use the approved scene for the standard or final render.",
              "Use lower-level tools only when individual steps need manual control.",
            ].join("\n"),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "keyshot_cmf_materials",
    {
      title: "Author CMF materials in KeyShot",
      description:
        "Guide an AI agent to translate a CMF (Color, Material, Finish) specification into physical KeyShot material parameters, node graph edits, and multi-variant batch renders.",
      argsSchema: z.object({
        scenePath: scenePathSchema.shape.scenePath.optional(),
        cmfSpec: z
          .string()
          .min(1)
          .describe("CMF specification, colorways, or finish notes.")
          .optional(),
      }),
    },
    async (args) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Use KeyShot MCP to author or update CMF materials safely on scene copies.",
              args.scenePath
                ? `Scene path: ${args.scenePath}`
                : "Ask me for the saved .bip scene path first.",
              args.cmfSpec
                ? `CMF specification: ${args.cmfSpec}`
                : "Ask me for the target CMF sheet (colors, finishes, roughness, metallic/plastic/glass targets).",
              "1. Inspect the scene with keyshot_inspect_scene, then call keyshot_list_materials and keyshot_get_material. Check parameter names and usage.objects. If shared, ask the user before setting allowSharedMaterial=true. For one part, assign a separate material first.",
              "2. Color rules: pass sRGB hex strings like #2B3A42 (automatically converted to linear RGB 0-1 by KeyShot MCP) or explicit linear [r, g, b] arrays in 0..1.",
              "3. Physical finish guidelines: anodized aluminum (metallic ~0.9-1.0, roughness 0.12-0.28), matte ABS/PC plastic (roughness 0.25-0.45, IOR 1.49-1.58), glossy lacquer/clearcoat (roughness 0.02-0.08, IOR 1.5), frosted glass (roughness 0.15-0.35, IOR 1.52).",
              "4. Use keyshot_set_material_parameters for scalar/color parameter updates, keyshot_edit_material_graph for bump/texture/blend node graphs, and keyshot_rename_material to keep CMF names organized.",
              "5. Always save to a new scene copy, call keyshot_preview_render to visually verify the finish, and use keyshot_render_variants to batch-render multiple CMF colorways across cameras in one headless session.",
              "6. Check exact scene names with keyshot_list_environments, reconnect root.surface in the same graph edit, and keep transparentBackground consistent for previews and final images. Report failed and skipped views separately.",
              "环境名称请先查场景清单。换着色器时在同一次编辑内重新连接 root.surface；预览与出图使用相同的透明设置，分别报告失败和跳过的机位。",
              "中文提示：先检查 usage.objects。只改一个部件时先为它单独分配材质；仅在用户确认全部修改后才设置 allowSharedMaterial=true。先预览副本，确认后再用 keyshot_render_variants 批量渲染多套配色。",
            ].join("\n"),
          },
        },
      ],
    }),
  );

  server.registerTool(
    "keyshot_status",
    {
      title: statusTool.title,
      description: statusTool.description,
      inputSchema: statusTool.inputSchema,
      outputSchema: statusTool.outputSchema,
      annotations: statusTool.annotations,
    },
    async () => toolResponse(await runKeyShotDiagnostics(config)),
  );

  server.registerTool(
    "keyshot_product_render",
    {
      title: productRenderTool.title,
      description: productRenderTool.description,
      inputSchema: productRenderTool.inputSchema,
      outputSchema: productRenderTool.outputSchema,
      annotations: productRenderTool.annotations,
    },
    async (args) => {
      try {
        const parsed = productRenderSchema.parse(args);
        const request = await prepareProductRenderRequest(config, parsed);
        return toolResponse(await runKeyShotSerialized(config, request));
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_inspect_scene",
    {
      title: inspectSceneTool.title,
      description: inspectSceneTool.description,
      inputSchema: inspectSceneTool.inputSchema,
      outputSchema: inspectSceneTool.outputSchema,
      annotations: inspectSceneTool.annotations,
    },
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "inspect_scene",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_list_cameras",
    {
      title: listCamerasTool.title,
      description: listCamerasTool.description,
      inputSchema: listCamerasTool.inputSchema,
      outputSchema: listCamerasTool.outputSchema,
      annotations: listCamerasTool.annotations,
    },
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "list_cameras",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_list_environments",
    registrationOptions(listEnvironmentsTool),
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "list_environments",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_preview_render",
    {
      title: previewRenderTool.title,
      description: previewRenderTool.description,
      inputSchema: previewRenderTool.inputSchema,
      outputSchema: previewRenderTool.outputSchema,
      annotations: previewRenderTool.annotations,
    },
    async (args) => renderPreview(config, args),
  );

  server.registerTool(
    "keyshot_sync_saved_scene",
    {
      title: syncSavedSceneTool.title,
      description: syncSavedSceneTool.description,
      inputSchema: syncSavedSceneTool.inputSchema,
      outputSchema: syncSavedSceneTool.outputSchema,
      annotations: syncSavedSceneTool.annotations,
    },
    async (args) => syncSavedScene(config, args),
  );

  server.registerTool(
    "keyshot_render",
    {
      title: renderTool.title,
      description: renderTool.description,
      inputSchema: renderTool.inputSchema,
      outputSchema: renderTool.outputSchema,
      annotations: renderTool.annotations,
    },
    async (args) => {
      const parsed = renderInputSchema.parse(args);
      return toolResponse(
        await runKeyShotSerialized(config, {
          operation: "render",
          ...applyRenderQuality(parsed),
        }),
      );
    },
  );

  server.registerTool(
    "keyshot_render_queue",
    {
      title: renderQueueTool.title,
      description: renderQueueTool.description,
      inputSchema: renderQueueTool.inputSchema,
      outputSchema: renderQueueTool.outputSchema,
      annotations: renderQueueTool.annotations,
    },
    async (args) => {
      const parsed = renderQueueInputSchema.parse(args);
      return toolResponse(
        await runRenderQueue(
          config,
          parsed.jobs.map((job) => applyRenderQuality(job)),
          { continueOnError: parsed.continueOnError ?? false },
        ),
      );
    },
  );

  server.registerTool(
    "keyshot_batch_render",
    {
      title: batchRenderTool.title,
      description: batchRenderTool.description,
      inputSchema: batchRenderTool.inputSchema,
      outputSchema: batchRenderTool.outputSchema,
      annotations: batchRenderTool.annotations,
    },
    async (args) => {
      const parsed = batchRenderInputSchema.parse(args);
      return toolResponse(
        await runKeyShotSerialized(config, {
          operation: "batch_render",
          ...applyRenderQuality(parsed),
        }),
      );
    },
  );

  server.registerTool(
    "keyshot_render_all_cameras",
    {
      title: renderAllCamerasTool.title,
      description: renderAllCamerasTool.description,
      inputSchema: renderAllCamerasTool.inputSchema,
      outputSchema: renderAllCamerasTool.outputSchema,
      annotations: renderAllCamerasTool.annotations,
    },
    async (args) => {
      const parsed = renderAllCamerasInputSchema.parse(args);
      return toolResponse(
        await runKeyShotSerialized(config, {
          operation: "render_all_cameras",
          ...applyRenderQuality(parsed),
        }),
      );
    },
  );

  server.registerTool(
    "keyshot_render_variants",
    registrationOptions(renderVariantsTool),
    async (args) => {
      try {
        const parsed = renderVariantsSchema.parse(args);
        const resolvedVariants = await Promise.all(
          parsed.variants.map(async (variant) => {
            if (!variant.materialAssignments?.length) return variant;
            try {
              return {
                ...variant,
                materialAssignments: await resolveMaterialAssignments(
                  config,
                  variant.materialAssignments,
                ),
              };
            } catch (error) {
              // The bridge accounts for setup failures per camera in request order.
              return { ...variant, _setupError: errorMessage(error) };
            }
          }),
        );
        return toolResponse(
          await runKeyShotSerialized(config, {
            operation: "render_variants",
            ...applyRenderQuality({
              ...parsed,
              variants: resolvedVariants,
            }),
          }),
        );
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_import_model",
    {
      title: importModelTool.title,
      description: importModelTool.description,
      inputSchema: importModelTool.inputSchema,
      outputSchema: importModelTool.outputSchema,
      annotations: importModelTool.annotations,
    },
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "import_model",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_set_visibility",
    registrationOptions(setVisibilityTool),
    async (args) => {
      try {
        const parsed = setVisibilitySchema.parse(args);
        return toolResponse(
          await runKeyShotSerialized(config, {
            operation: "set_visibility",
            ...parsed,
          }),
        );
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_list_materials",
    registrationOptions(listMaterialsTool),
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "list_materials",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_get_material",
    registrationOptions(getMaterialTool),
    async (args) => {
      try {
        const parsed = getMaterialSchema.parse(args);
        return toolResponse(
          await runKeyShotSerialized(config, {
            operation: "get_material",
            ...parsed,
          }),
        );
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_apply_material",
    {
      title: applyMaterialTool.title,
      description: applyMaterialTool.description,
      inputSchema: applyMaterialTool.inputSchema,
      outputSchema: applyMaterialTool.outputSchema,
      annotations: applyMaterialTool.annotations,
    },
    async (args) => {
      const parsed = applyMaterialSchema.parse(args);
      return toolResponse(
        await runKeyShotSerialized(config, {
          operation: "apply_material",
          ...parsed,
        }),
      );
    },
  );

  server.registerTool(
    "keyshot_set_material_parameters",
    registrationOptions(setMaterialParametersTool),
    async (args) => {
      try {
        const parsed = setMaterialParametersSchema.parse(args);
        return toolResponse(
          await runKeyShotSerialized(config, {
            operation: "set_material_parameters",
            ...parsed,
          }),
        );
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_rename_material",
    registrationOptions(renameMaterialTool),
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "rename_material",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_edit_material_graph",
    registrationOptions(editMaterialGraphTool),
    async (args) => {
      try {
        const parsed = editMaterialGraphSchema.parse(args);
        return toolResponse(
          await runKeyShotSerialized(config, {
            operation: "edit_material_graph",
            ...parsed,
          }),
        );
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_list_material_presets",
    {
      title: listMaterialPresetsTool.title,
      description: listMaterialPresetsTool.description,
      inputSchema: listMaterialPresetsTool.inputSchema,
      outputSchema: listMaterialPresetsTool.outputSchema,
      annotations: listMaterialPresetsTool.annotations,
    },
    async () => {
      try {
        const presets = await loadMaterialPresets(config);
        return toolResponse({
          ok: true,
          data: {
            presets,
            count: presets.length,
            source: config.materialPresetsPath,
          },
          outputFiles: [],
          warnings:
            presets.length === 0
              ? [
                  "No material presets found. Create presets/materials.json to add some.",
                ]
              : [],
          keyshotStdoutTail: "",
          error: null,
        });
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_apply_material_preset",
    {
      title: applyMaterialPresetTool.title,
      description: applyMaterialPresetTool.description,
      inputSchema: applyMaterialPresetTool.inputSchema,
      outputSchema: applyMaterialPresetTool.outputSchema,
      annotations: applyMaterialPresetTool.annotations,
    },
    async (args) => {
      const parsed = applyMaterialPresetSchema.parse(args);
      let presets;
      try {
        presets = await loadMaterialPresets(config);
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
      const preset = findMaterialPreset(presets, parsed.presetName);
      if (!preset) {
        const available =
          presets.map((entry) => entry.name).join(", ") || "(none)";
        return toolResponse(
          localFailure(
            `Material preset not found: "${parsed.presetName}". Available: ${available}`,
          ),
        );
      }
      return toolResponse(
        await runKeyShotSerialized(config, {
          operation: "apply_material",
          scenePath: parsed.scenePath,
          objectName: parsed.objectName,
          objectPath: parsed.objectPath,
          presetName: preset.name,
          materialName: preset.materialName,
          materialPath: preset.materialPath,
          outputScenePath: parsed.outputScenePath,
          overwrite: parsed.overwrite,
        }),
      );
    },
  );

  server.registerTool(
    "keyshot_set_camera",
    {
      title: setCameraTool.title,
      description: setCameraTool.description,
      inputSchema: setCameraTool.inputSchema,
      outputSchema: setCameraTool.outputSchema,
      annotations: setCameraTool.annotations,
    },
    async (args) => {
      const parsed = setCameraSchema.parse(args);
      return toolResponse(
        await runKeyShotSerialized(config, {
          operation: "set_camera",
          ...parsed,
        }),
      );
    },
  );

  server.registerTool(
    "keyshot_fit_camera",
    registrationOptions(fitCameraTool),
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "fit_camera",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_list_camera_presets",
    {
      title: listCameraPresetsTool.title,
      description: listCameraPresetsTool.description,
      inputSchema: listCameraPresetsTool.inputSchema,
      outputSchema: listCameraPresetsTool.outputSchema,
      annotations: listCameraPresetsTool.annotations,
    },
    async () => {
      try {
        const presets = await loadCameraPresets(config);
        return toolResponse({
          ok: true,
          data: {
            presets,
            count: presets.length,
            source: config.cameraPresetsPath,
          },
          outputFiles: [],
          warnings:
            presets.length === 0 ? ["No valid camera presets found."] : [],
          keyshotStdoutTail: "",
          error: null,
        });
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }
    },
  );

  server.registerTool(
    "keyshot_apply_camera_preset",
    {
      title: applyCameraPresetTool.title,
      description: applyCameraPresetTool.description,
      inputSchema: applyCameraPresetTool.inputSchema,
      outputSchema: applyCameraPresetTool.outputSchema,
      annotations: applyCameraPresetTool.annotations,
    },
    async (args) => {
      let presets;
      try {
        presets = await loadCameraPresets(config);
      } catch (error) {
        return toolResponse(localFailure(errorMessage(error)));
      }

      const preset = findCameraPreset(presets, args.presetName);
      if (!preset) {
        const available =
          presets.map((entry) => entry.name).join(", ") || "(none)";
        return toolResponse(
          localFailure(
            `Camera preset not found: "${args.presetName}". Available: ${available}`,
          ),
        );
      }

      const request =
        preset.type === "standard"
          ? {
              operation: "set_standard_camera" as const,
              scenePath: args.scenePath,
              standardView: preset.standardView,
              overwrite: args.overwrite,
              cameraName: args.cameraName ?? preset.name,
              outputScenePath: args.outputScenePath,
            }
          : {
              operation: "set_camera" as const,
              scenePath: args.scenePath,
              cameraName: args.cameraName ?? preset.name,
              position: preset.position,
              overwrite: args.overwrite,
              lookAt: preset.lookAt,
              up: preset.up,
              outputScenePath: args.outputScenePath,
            };

      const result = await runKeyShotSerialized(config, request);
      if (result.data && typeof result.data === "object") {
        result.data = {
          presetName: preset.name,
          presetType: preset.type,
          ...result.data,
        };
      }
      return toolResponse(result);
    },
  );

  server.registerTool(
    "keyshot_set_environment",
    {
      title: setEnvironmentTool.title,
      description: setEnvironmentTool.description,
      inputSchema: setEnvironmentTool.inputSchema,
      outputSchema: setEnvironmentTool.outputSchema,
      annotations: setEnvironmentTool.annotations,
    },
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "set_environment",
          ...args,
        }),
      ),
  );

  server.registerTool(
    "keyshot_save_scene",
    {
      title: saveSceneTool.title,
      description: saveSceneTool.description,
      inputSchema: saveSceneTool.inputSchema,
      outputSchema: saveSceneTool.outputSchema,
      annotations: saveSceneTool.annotations,
    },
    async (args) =>
      toolResponse(
        await runKeyShotSerialized(config, {
          operation: "save_scene",
          ...args,
        }),
      ),
  );

  return server;
}
