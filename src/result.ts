import type { KeyShotResult } from "./types.js";
import { z } from "zod";

export const keyShotResultSchema = z.object({
  ok: z
    .boolean()
    .describe("True when the requested operation completed successfully."),
  data: z
    .unknown()
    .nullable()
    .describe(
      "Operation-specific structured result data, or null when unavailable.",
    ),
  outputFiles: z
    .array(z.string())
    .describe(
      "Absolute paths of images or scene files created by the operation.",
    ),
  warnings: z
    .array(z.string())
    .describe("Non-fatal conditions the user or agent should review."),
  keyshotStdoutTail: z
    .string()
    .describe("Truncated tail of KeyShot headless output for diagnostics."),
  error: z
    .string()
    .nullable()
    .describe("Human-readable failure reason, or null after success."),
  errorCode: z
    .string()
    .nullable()
    .optional()
    .describe("Stable error category for common failures."),
  suggestions: z
    .array(z.string())
    .optional()
    .describe("Actionable recovery steps for the user or agent."),
});

export function toolResponse(result: KeyShotResult) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(result, null, 2),
      },
    ],
    structuredContent: { ...result },
    isError: !result.ok,
  };
}

export function toolImageResponse(result: KeyShotResult, imageData: string) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(result, null, 2),
      },
      {
        type: "image" as const,
        data: imageData,
        mimeType: "image/png" as const,
      },
    ],
    structuredContent: { ...result },
    isError: !result.ok,
  };
}

export function localFailure(
  error: string,
  extra?: Partial<KeyShotResult>,
): KeyShotResult {
  const diagnosticContext = [
    extra?.keyshotStdoutTail ?? "",
    ...(extra?.warnings ?? []),
  ].join("\n");
  const guidance = classifyError(error, diagnosticContext);
  return {
    ok: false,
    data: extra?.data ?? null,
    outputFiles: extra?.outputFiles ?? [],
    warnings: extra?.warnings ?? [],
    keyshotStdoutTail: extra?.keyshotStdoutTail ?? "",
    error,
    errorCode: extra?.errorCode ?? guidance.errorCode,
    suggestions: extra?.suggestions ?? guidance.suggestions,
  };
}

export function withErrorGuidance(result: KeyShotResult): KeyShotResult {
  if (result.ok || !result.error) return result;
  const diagnosticContext = [
    result.keyshotStdoutTail ?? "",
    ...(result.warnings ?? []),
  ].join("\n");
  const guidance = classifyError(result.error, diagnosticContext);
  return {
    ...result,
    errorCode: result.errorCode ?? guidance.errorCode,
    suggestions: result.suggestions ?? guidance.suggestions,
  };
}

function isGpuDiagnostic(text: string): boolean {
  return text
    .split(/\r?\n/)
    .some(
      (line) =>
        /\b(?:cuda|optix|opengl|gpu|vram|nvrtc)\b/i.test(line) &&
        /\b(?:error|failed|failure|out of memory|out of vram|device lost|insufficient|unavailable)\b/i.test(
          line,
        ),
    );
}

function classifyError(
  error: string,
  diagnosticContext = "",
): {
  errorCode: string;
  suggestions: string[];
} {
  const normalized = error.toLowerCase();
  if (normalized.includes("jpeg cannot have a transparent background")) {
    return {
      errorCode: "TRANSPARENCY_UNSUPPORTED",
      suggestions: [
        "Choose a PNG destination for transparency, or render JPEG with transparentBackground=false.",
        "如需透明背景，请输出 PNG；如需 JPEG，请设置 transparentBackground=false。",
      ],
    };
  }
  if (
    /environment not found in scene|cannot verify active environment|set environment (name|file|brightness|rotation) is unsupported/.test(
      normalized,
    )
  ) {
    return {
      errorCode: "ENVIRONMENT_SELECTION_FAILED",
      suggestions: [
        "Use the exact scene name returned by keyshot_list_environments or a supported local lighting file. Check the active environment before retrying.",
        "请使用 keyshot_list_environments 返回的场景环境名或支持的本地环境文件，核对当前环境后重试。",
      ],
    };
  }
  if (normalized.includes("material graph") && normalized.includes("surface")) {
    return {
      errorCode: "MATERIAL_GRAPH_FAILED",
      suggestions: [
        "Connect a shader to root.surface in the same edit before saving.",
        "请在同一次编辑中把着色器重新连接到 root.surface，再保存副本。",
      ],
    };
  }
  if (
    normalized.includes("shared material") ||
    normalized.includes("cannot verify material usage")
  ) {
    return {
      errorCode: "MATERIAL_SCOPE_REQUIRED",
      suggestions: [
        "Inspect usage.objects with keyshot_get_material. For one part, assign a separate material first. Only set allowSharedMaterial=true if the user confirms changing every linked part.",
        "用 keyshot_get_material 查看 usage.objects。只改一件时先为它单独分配材质；用户确认修改全部共用部件后，才设置 allowSharedMaterial=true。",
      ],
    };
  }
  if (normalized.includes("incomplete render")) {
    return {
      errorCode: "RENDER_INCOMPLETE",
      suggestions: [
        "Check available disk space and retry the failed views only. Existing images were not replaced by partial files.",
        "请检查磁盘空间，只重试失败的机位。未完成的图片不会替换已有成图。",
      ],
    };
  }
  if (normalized.includes("camera not found")) {
    return {
      errorCode: "CAMERA_NOT_FOUND",
      suggestions: [
        "Call keyshot_list_cameras and use an exact returned camera name, or omit camera to render the active view.",
        "请先调用 keyshot_list_cameras，使用返回的准确相机名；也可省略 camera 渲染当前视角。",
      ],
    };
  }
  if (normalized.includes("select render camera")) {
    return {
      errorCode: "CAMERA_SELECTION_FAILED",
      suggestions: [
        "KeyShot did not activate the requested camera. Check its saved name and retry; no fallback view was rendered.",
        "KeyShot 未能切换到指定相机；请核对已保存的相机名后重试，本次未改用其他视角出图。",
      ],
    };
  }
  if (normalized.includes("output must not replace an input file")) {
    return {
      errorCode: "OUTPUT_IS_INPUT",
      suggestions: [
        "Save to a different file. Input scenes, models, materials, and environments cannot be replaced, even with overwrite=true.",
        "请另存为新文件；即使开启 overwrite，也不能覆盖本次输入的场景、模型、材质或环境文件。",
      ],
    };
  }
  if (
    normalized.includes("output paths must refer to different files") ||
    normalized.includes("output file path is a directory") ||
    normalized.includes("output file path must be a regular file")
  ) {
    return {
      errorCode: "OUTPUT_CONFLICT",
      suggestions: [
        "Use a separate file path for each output, not an existing directory.",
        "请为每个输出选择不同的文件路径，不要填写已有文件夹。",
      ],
    };
  }
  if (
    normalized.includes(
      "material file did not return any loaded material names",
    )
  ) {
    return {
      errorCode: "MATERIAL_FILE_INVALID",
      suggestions: [
        "Use a native single-material KeyShot MTL file supported by your installation, not a Wavefront OBJ companion MTL. Check that the file opens in KeyShot before retrying.",
      ],
    };
  }
  if (
    normalized.includes("material not found") ||
    normalized.includes("material file not found")
  ) {
    return {
      errorCode: "MATERIAL_NOT_FOUND",
      suggestions: [
        "Check the exact material name in the scene or local KeyShot library using keyshot_list_materials, or provide an existing single-material MTL file.",
      ],
    };
  }
  if (
    normalized.includes("material assignment not applied") ||
    normalized.includes("material assignment cannot be verified")
  ) {
    return {
      errorCode: "MATERIAL_NOT_APPLIED",
      suggestions: [
        "The material change was not confirmed and no output scene was saved. Check the material source and inspect the target object before retrying.",
      ],
    };
  }
  if (normalized.includes("material parameter")) {
    return {
      errorCode: "MATERIAL_PARAMETER_FAILED",
      suggestions: [
        "Inspect the material first with keyshot_get_material to verify supported parameter names and value types (use #RRGGBB or [r, g, b] for colors).",
        "请先调用 keyshot_get_material 查看该材质支持的参数名与值类型（颜色支持 #RRGGBB 或线性 [r, g, b]）。",
      ],
    };
  }
  if (normalized.includes("material graph")) {
    return {
      errorCode: "MATERIAL_GRAPH_FAILED",
      suggestions: [
        "Inspect the material nodes with keyshot_get_material and verify node IDs, types, and input/output port names before editing the graph.",
        "请先调用 keyshot_get_material 确认节点 ID、类型及端口名后再编辑材质节点图。",
      ],
    };
  }
  if (normalized.includes("material file contains multiple")) {
    return {
      errorCode: "MATERIAL_AMBIGUOUS",
      suggestions: [
        "Use an MTL file containing one material so the target assignment is unambiguous.",
      ],
    };
  }
  if (
    normalized.includes("headless executable not found") ||
    (normalized.includes("path command") && normalized.includes("not found"))
  ) {
    return {
      errorCode: "KEYSHOT_NOT_FOUND",
      suggestions: [
        "Set KEYSHOT_HEADLESS_EXE to the full path of keyshot_headless.exe, then restart the MCP client.",
      ],
    };
  }
  if (normalized.includes("license") || normalized.includes("activation")) {
    return {
      errorCode: "LICENSE_UNAVAILABLE",
      suggestions: [
        "Open KeyShot normally and confirm that its local license is active, then retry.",
      ],
    };
  }
  if (normalized.includes("could not start keyshot")) {
    return {
      errorCode: "KEYSHOT_START_FAILED",
      suggestions: [
        "Check the KeyShot executable path and start KeyShot normally once before retrying headless mode.",
      ],
    };
  }
  if (normalized.includes("timed out")) {
    return {
      errorCode: "KEYSHOT_TIMEOUT",
      suggestions: [
        "Check completed images before retrying. Split large batches or increase KEYSHOT_TIMEOUT_MS and the MCP client's separate tool timeout.",
        "先检查已完成的图片。可拆分批次，或分别调大 KEYSHOT_TIMEOUT_MS 和 MCP 客户端的工具超时。",
      ],
    };
  }
  if (
    normalized.includes("output already exists") ||
    normalized.includes("overwrite is false")
  ) {
    return {
      errorCode: "OUTPUT_EXISTS",
      suggestions: [
        "Choose another explicit output name or set overwrite=true only when replacement is intentional.",
      ],
    };
  }
  if (normalized.includes("output path must stay inside")) {
    return {
      errorCode: "OUTPUT_OUTSIDE_ALLOWED_DIRECTORY",
      suggestions: [
        "Use a path inside KEYSHOT_OUTPUT_DIR, or explicitly enable external outputs if that location is trusted.",
      ],
    };
  }
  if (
    normalized.includes("scene file not found") ||
    normalized.includes("model file not found") ||
    normalized.includes("base scene file not found")
  ) {
    return {
      errorCode: "INPUT_NOT_FOUND",
      suggestions: [
        "Check that the input file still exists and provide its full local path.",
      ],
    };
  }
  if (normalized.includes("preset not found")) {
    return {
      errorCode: "PRESET_NOT_FOUND",
      suggestions: [
        "List the available presets first, then retry with one of the returned names.",
      ],
    };
  }
  if (isGpuDiagnostic(error) || isGpuDiagnostic(diagnosticContext)) {
    return {
      errorCode: "GPU_RENDER_ERROR",
      suggestions: [
        "KeyShot reported a GPU/CUDA/OptiX/OpenGL or VRAM error. Try lowering resolution or samples, updating GPU drivers, or switching the scene to CPU rendering.",
        "KeyShot 报告了 GPU/CUDA/OptiX/OpenGL 或显存异常；建议降低分辨率/采样数、更新显卡驱动，或在场景中切换为 CPU 渲染后重试。",
      ],
    };
  }
  if (normalized.includes("unsupported")) {
    return {
      errorCode: "UNSUPPORTED_KEYSHOT_API",
      suggestions: [
        "This KeyShot version does not expose the required headless API; use a supported option or verify a newer KeyShot release.",
      ],
    };
  }
  return {
    errorCode: "KEYSHOT_OPERATION_FAILED",
    suggestions: [
      "Review the error and KeyShot output, then retry with simpler settings or run keyshot_status.",
    ],
  };
}
