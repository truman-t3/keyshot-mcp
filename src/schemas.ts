import { z } from "zod";

const optionalPath = (description: string) =>
  z.string().min(1).describe(description).optional();
const requiredPath = (description: string) =>
  z.string().min(1).describe(description);

const imageFormat = z
  .enum(["png", "jpg", "jpeg", "tif", "tiff", "exr"])
  .describe("Output image format. Defaults to PNG when omitted.");
export const qualityPresetSchema = z
  .enum(["preview", "standard", "final"])
  .describe(
    "Render quality preset: preview (960x540, 16 samples), standard (1920x1080, 64 samples), or final (3840x2160, 256 samples).",
  );

const scenePath = requiredPath(
  "Absolute path to an existing KeyShot scene file to open. Input files may be outside the configured output directory.",
);
const outputScenePath = requiredPath(
  "Destination path for a saved scene copy, never an input file. Existing files are rejected unless overwrite=true. Must stay inside KEYSHOT_OUTPUT_DIR unless external outputs are explicitly enabled.",
);
const overwrite = z
  .boolean()
  .describe(
    "Allow replacing an existing output file. Defaults to false. Input files can never be replaced, even when true.",
  )
  .optional();
const outputDirectory = requiredPath(
  "Directory for generated render files. Relative paths resolve inside KEYSHOT_OUTPUT_DIR; external paths are rejected by default.",
);
const renderWidth = z
  .number()
  .int()
  .positive()
  .describe(
    "Render width in pixels. Overrides the selected quality preset when provided.",
  )
  .optional();
const renderHeight = z
  .number()
  .int()
  .positive()
  .describe(
    "Render height in pixels. Overrides the selected quality preset when provided.",
  )
  .optional();
const renderSamples = z
  .number()
  .int()
  .positive()
  .describe(
    "Maximum render samples. Cannot be combined with maxTimeSeconds and overrides preset sampling when provided.",
  )
  .optional();
const renderTime = z
  .number()
  .positive()
  .describe(
    "Maximum render time in seconds. Selects time-based rendering and cannot be combined with samples.",
  )
  .optional();

export const scenePathSchema = z.object({
  scenePath,
});

export const listCamerasSchema = z.object({
  scenePath,
});

const transparentBackground = z
  .boolean()
  .optional()
  .describe(
    "For formats with alpha: true requests transparency; false renders the background. Defaults to opaque for an explicit backgroundColor or its saved copy, otherwise keeps the KeyShot setting. JPEG cannot be transparent.",
  );

export const renderSchema = z.object({
  transparentBackground,
  scenePath,
  overwrite,
  outputPath: optionalPath(
    "Destination image path. When omitted, a PNG name is generated inside KEYSHOT_OUTPUT_DIR.",
  ),
  width: renderWidth,
  height: renderHeight,
  samples: renderSamples,
  maxTimeSeconds: renderTime,
  camera: z
    .string()
    .min(1)
    .describe(
      "Optional saved camera name to activate before rendering. Omit to use the scene's active camera.",
    )
    .optional(),
  format: imageFormat.optional(),
  qualityPreset: qualityPresetSchema.optional(),
});

export const renderInputSchema = renderSchema.refine(
  (value) =>
    !(value.samples !== undefined && value.maxTimeSeconds !== undefined),
  {
    message: "Choose either samples or maxTimeSeconds, not both.",
    path: ["maxTimeSeconds"],
  },
);

export const previewRenderSchema = z.object({
  transparentBackground,
  scenePath,
  camera: z
    .string()
    .min(1)
    .describe(
      "Optional saved camera name to activate for the preview. Omit to use the scene's active camera.",
    )
    .optional(),
  width: z
    .number()
    .int()
    .min(64)
    .max(1920)
    .describe(
      "Preview width in pixels. Defaults to 960; allowed range is 64 to 1920.",
    )
    .optional(),
  height: z
    .number()
    .int()
    .min(64)
    .max(1080)
    .describe(
      "Preview height in pixels. Defaults to 540; allowed range is 64 to 1080.",
    )
    .optional(),
  samples: z
    .number()
    .int()
    .positive()
    .max(64)
    .describe(
      "Preview render samples. Defaults to 16 unless maxTimeSeconds is provided; maximum is 64.",
    )
    .optional(),
  maxTimeSeconds: z
    .number()
    .positive()
    .max(60)
    .describe(
      "Time-based preview limit in seconds. Replaces the default sample mode and cannot be combined with an explicit samples value; maximum is 60.",
    )
    .optional(),
  outputPath: optionalPath(
    "Optional .png destination inside KEYSHOT_OUTPUT_DIR. Existing files are never overwritten. When omitted, a temporary preview is embedded and deleted.",
  ),
});

export const previewRenderInputSchema = previewRenderSchema.superRefine(
  (value, context) => {
    if (value.samples !== undefined && value.maxTimeSeconds !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either samples or maxTimeSeconds, not both.",
        path: ["maxTimeSeconds"],
      });
    }
    if (
      value.outputPath !== undefined &&
      !value.outputPath.toLowerCase().endsWith(".png")
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Preview outputPath must use the .png extension.",
        path: ["outputPath"],
      });
    }
  },
);

export const syncSavedSceneSchema = z.object({
  transparentBackground,
  sourcePath: requiredPath(
    "Absolute path to a saved .bip scene or a directory whose newest .bip scene should be synchronized. Directories are searched only at their top level.",
  ),
  previousFingerprint: z
    .string()
    .min(1)
    .describe(
      "Optional fingerprint returned by an earlier sync. When it still matches, no copy or preview is created.",
    )
    .optional(),
  outputScenePath: optionalPath(
    "Optional destination for the synchronized .bip copy inside KEYSHOT_OUTPUT_DIR. Existing explicit paths are never overwritten; when omitted, a collision-safe name is generated.",
  ),
  includePreview: z
    .boolean()
    .describe(
      "Whether to render and embed a temporary PNG from the synchronized copy. Defaults to true.",
    )
    .optional(),
  camera: z
    .string()
    .min(1)
    .describe(
      "Optional saved camera name for the embedded preview. Omit to use the scene's active camera.",
    )
    .optional(),
  width: previewRenderSchema.shape.width,
  height: previewRenderSchema.shape.height,
  samples: previewRenderSchema.shape.samples,
  maxTimeSeconds: previewRenderSchema.shape.maxTimeSeconds,
});

export const syncSavedSceneInputSchema = syncSavedSceneSchema.superRefine(
  (value, context) => {
    if (value.samples !== undefined && value.maxTimeSeconds !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either samples or maxTimeSeconds, not both.",
        path: ["maxTimeSeconds"],
      });
    }
    if (
      value.outputScenePath !== undefined &&
      !value.outputScenePath.toLowerCase().endsWith(".bip")
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Synchronized outputScenePath must use the .bip extension.",
        path: ["outputScenePath"],
      });
    }
  },
);

export const batchRenderSchema = z.object({
  transparentBackground,
  scenePath,
  outputDir: outputDirectory,
  cameras: z
    .array(z.string().min(1))
    .min(1)
    .describe(
      "Saved camera names to render in order. Use keyshot_list_cameras first when names are unknown.",
    ),
  width: renderWidth,
  height: renderHeight,
  samples: renderSamples,
  maxTimeSeconds: renderTime,
  format: imageFormat.optional(),
  qualityPreset: qualityPresetSchema.optional(),
  overwrite: z
    .boolean()
    .describe(
      "Whether existing image files may be replaced. Defaults to false.",
    )
    .optional(),
});

export const batchRenderInputSchema = batchRenderSchema.refine(
  (value) =>
    !(value.samples !== undefined && value.maxTimeSeconds !== undefined),
  {
    message: "Choose either samples or maxTimeSeconds, not both.",
    path: ["maxTimeSeconds"],
  },
);

export const renderAllCamerasSchema = z.object({
  transparentBackground,
  scenePath,
  outputDir: outputDirectory,
  width: renderWidth,
  height: renderHeight,
  samples: renderSamples,
  maxTimeSeconds: renderTime,
  format: imageFormat.optional(),
  qualityPreset: qualityPresetSchema.optional(),
  overwrite: z
    .boolean()
    .describe(
      "Whether existing image files may be replaced. Defaults to false.",
    )
    .optional(),
  continueOnError: z
    .boolean()
    .describe(
      "Continue rendering remaining cameras after one camera fails. Defaults to true.",
    )
    .default(true),
});

export const renderAllCamerasInputSchema = renderAllCamerasSchema.refine(
  (value) =>
    !(value.samples !== undefined && value.maxTimeSeconds !== undefined),
  {
    message: "Choose either samples or maxTimeSeconds, not both.",
    path: ["maxTimeSeconds"],
  },
);

export const importModelSchema = z.object({
  overwrite,
  modelPath: requiredPath(
    "Absolute path to a model file supported by KeyShot, such as OBJ, FBX, STL, or glTF.",
  ),
  baseScenePath: optionalPath(
    "Optional existing KeyShot scene to use as the import base. Omit to start from an empty scene.",
  ),
  outputScenePath,
  centerGeometry: z
    .boolean()
    .describe(
      "Ask KeyShot to center imported geometry during import when supported.",
    )
    .optional(),
  snapToGround: z
    .boolean()
    .describe(
      "Ask KeyShot to place imported geometry on the ground plane when supported.",
    )
    .optional(),
  adjustCameraLookAt: z
    .boolean()
    .describe(
      "Ask KeyShot to retarget the active camera to the imported geometry when supported.",
    )
    .optional(),
  adjustEnvironment: z
    .boolean()
    .describe(
      "Ask KeyShot to adjust the environment to the imported geometry when supported.",
    )
    .optional(),
});

export const applyMaterialInputSchema = z.object({
  overwrite,
  scenePath,
  objectName: z
    .string()
    .min(1)
    .describe(
      "Scene object name to modify. Provide either objectName or the more specific objectPath.",
    )
    .optional(),
  objectPath: z
    .string()
    .min(1)
    .describe(
      "Full scene-tree path of the object to modify. Use this instead of objectName when names are duplicated.",
    )
    .optional(),
  materialName: z
    .string()
    .min(1)
    .describe(
      "Material name from the local KeyShot library. Provide either materialName or materialPath.",
    )
    .optional(),
  materialPath: optionalPath(
    "Absolute path to a native single-material KeyShot MTL file, not a Wavefront OBJ companion MTL. Provide either materialPath or materialName.",
  ),
  outputScenePath,
});

export const applyMaterialSchema = applyMaterialInputSchema
  .refine((value) => value.objectName || value.objectPath, {
    message: "Provide objectName or objectPath.",
  })
  .refine((value) => value.materialName || value.materialPath, {
    message: "Provide materialName or materialPath.",
  });

const vector3 = z
  .tuple([z.number(), z.number(), z.number()])
  .describe("Three-number [x, y, z] vector in KeyShot scene coordinates.");

export const colorValueSchema = z
  .union([
    z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Hex color must be formatted as #RRGGBB."),
    z.tuple([
      z.number().min(0).max(1),
      z.number().min(0).max(1),
      z.number().min(0).max(1),
    ]),
  ])
  .describe(
    "Color value as sRGB hex (#RRGGBB, automatically converted to linear RGB) or linear RGB [r, g, b] in 0..1.",
  );

export const productMaterialAssignmentSchema = z
  .object({
    objectName: z
      .string()
      .min(1)
      .describe(
        "Target object name. Choose exactly one objectName or objectPath.",
      )
      .optional(),
    objectPath: z
      .string()
      .min(1)
      .describe(
        "Target object's full scene-tree path. Choose exactly one objectPath or objectName.",
      )
      .optional(),
    presetName: z
      .string()
      .min(1)
      .describe(
        "Material preset name from the configured preset library. Choose one material source.",
      )
      .optional(),
    materialName: z
      .string()
      .min(1)
      .describe(
        "Material name from the KeyShot library. Choose one material source.",
      )
      .optional(),
    materialPath: optionalPath(
      "Absolute path to a native single-material KeyShot MTL file, not a Wavefront OBJ companion MTL. Choose one material source.",
    ),
  })
  .superRefine((value, context) => {
    const targets = [value.objectName, value.objectPath].filter(
      (item) => item !== undefined,
    );
    const materials = [
      value.presetName,
      value.materialName,
      value.materialPath,
    ].filter((item) => item !== undefined);
    if (targets.length !== 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose exactly one objectName or objectPath.",
      });
    }
    if (materials.length !== 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Choose exactly one presetName, materialName, or materialPath.",
      });
    }
  });

export const productRenderInputSchema = z.object({
  transparentBackground,
  modelPath: optionalPath(
    "Absolute path to a model to import. Provide exactly one modelPath or scenePath.",
  ),
  scenePath: optionalPath(
    "Absolute path to an existing KeyShot scene. Provide exactly one scenePath or modelPath.",
  ),
  baseScenePath: optionalPath(
    "Optional KeyShot base scene used only when modelPath is provided.",
  ),
  outputScenePath: optionalPath(
    "Destination for the prepared scene. A safe numbered name is generated when omitted.",
  ),
  renderMode: z
    .enum(["single", "allCameras"])
    .describe(
      "Render one active or named camera, or discover and render every saved camera. Defaults to single.",
    )
    .default("single"),
  outputPath: optionalPath(
    "Single-mode image destination. Invalid with allCameras mode; a safe name is generated when omitted.",
  ),
  outputDir: optionalPath(
    "All-cameras output directory. Invalid with single mode; a safe directory is generated when omitted.",
  ),
  centerGeometry: z
    .boolean()
    .describe(
      "Center imported geometry. Applies only to modelPath sources and defaults to true for new models.",
    )
    .optional(),
  snapToGround: z
    .boolean()
    .describe(
      "Place imported geometry on the ground. Applies only to modelPath sources and defaults to true for new models.",
    )
    .optional(),
  adjustCameraLookAt: z
    .boolean()
    .describe(
      "Retarget the camera after model import. Applies only to modelPath sources and defaults to true for new models.",
    )
    .optional(),
  adjustEnvironment: z
    .boolean()
    .describe(
      "Adjust the environment after model import. Applies only to modelPath sources and defaults to true for new models.",
    )
    .optional(),
  materialAssignments: z
    .array(productMaterialAssignmentSchema)
    .describe(
      "Object-specific material changes applied before camera and environment setup.",
    )
    .optional(),
  cameraPresetName: z
    .string()
    .min(1)
    .describe(
      "Configured camera preset to apply. Cannot be combined with a custom position/lookAt pair.",
    )
    .optional(),
  cameraName: z
    .string()
    .min(1)
    .describe(
      "Camera to create, update, or activate. New model workflows default to Product Hero.",
    )
    .optional(),
  position: vector3
    .describe(
      "Camera position [x, y, z]. Must be provided together with lookAt.",
    )
    .optional(),
  lookAt: vector3
    .describe(
      "Camera target [x, y, z]. Must be provided together with position.",
    )
    .optional(),
  up: vector3
    .describe(
      "Optional camera up direction [x, y, z]. Requires position and lookAt.",
    )
    .optional(),
  distance: z
    .number()
    .positive()
    .describe(
      "Positive KeyShot camera distance applied after the transform or preset.",
    )
    .optional(),
  fieldOfView: z
    .number()
    .gt(0)
    .lt(180)
    .describe(
      "Camera field of view in degrees, greater than 0 and less than 180. Cannot be combined with focalLength.",
    )
    .optional(),
  focalLength: z
    .number()
    .min(5)
    .max(200)
    .describe(
      "Camera focal length from 5 to 200 mm. Cannot be combined with fieldOfView.",
    )
    .optional(),
  environmentName: z
    .string()
    .min(1)
    .describe(
      "Exact scene environment name from keyshot_list_environments. Cannot be combined with environmentPath.",
    )
    .optional(),
  environmentPath: optionalPath(
    "Absolute path to a local KeyShot environment file. Cannot be combined with environmentName.",
  ),
  brightness: z
    .number()
    .positive()
    .describe("Positive brightness multiplier for the active environment.")
    .optional(),
  rotation: z
    .number()
    .min(0)
    .lt(360)
    .describe(
      "Environment rotation in degrees, from 0 inclusive to 360 exclusive.",
    )
    .optional(),
  backgroundColor: colorValueSchema
    .describe(
      "Optional solid background color (#RRGGBB sRGB hex or linear [r, g, b] 0..1).",
    )
    .optional(),
  width: renderWidth,
  height: renderHeight,
  samples: renderSamples,
  maxTimeSeconds: renderTime,
  format: imageFormat.optional(),
  qualityPreset: qualityPresetSchema.optional(),
  overwrite: z
    .boolean()
    .describe(
      "Allow replacement of explicitly selected output files. Defaults to false.",
    )
    .default(false),
  continueOnError: z
    .boolean()
    .describe(
      "In allCameras mode, continue after one camera fails. Defaults to true.",
    )
    .default(true),
});

export const productRenderSchema = productRenderInputSchema.superRefine(
  (value, context) => {
    if ((value.modelPath === undefined) === (value.scenePath === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide exactly one modelPath or scenePath.",
      });
    }
    if (value.baseScenePath !== undefined && value.modelPath === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "baseScenePath requires modelPath.",
        path: ["baseScenePath"],
      });
    }
    const importFields = [
      "centerGeometry",
      "snapToGround",
      "adjustCameraLookAt",
      "adjustEnvironment",
    ] as const;
    if (
      value.scenePath !== undefined &&
      importFields.some((field) => value[field] !== undefined)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Import options can only be used with modelPath.",
      });
    }
    if (value.renderMode === "single" && value.outputDir !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "outputDir is only valid for allCameras mode.",
        path: ["outputDir"],
      });
    }
    if (value.renderMode === "allCameras" && value.outputPath !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "outputPath is only valid for single mode.",
        path: ["outputPath"],
      });
    }
    if ((value.position === undefined) !== (value.lookAt === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide position and lookAt together.",
        path: ["lookAt"],
      });
    }
    if (value.up !== undefined && value.position === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "up requires position and lookAt.",
        path: ["up"],
      });
    }
    if (value.cameraPresetName !== undefined && value.position !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "cameraPresetName cannot be combined with a custom position.",
      });
    }
    if (value.fieldOfView !== undefined && value.focalLength !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either fieldOfView or focalLength, not both.",
        path: ["focalLength"],
      });
    }
    if (
      value.environmentName !== undefined &&
      value.environmentPath !== undefined
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either environmentName or environmentPath, not both.",
      });
    }
    if (value.samples !== undefined && value.maxTimeSeconds !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either samples or maxTimeSeconds, not both.",
        path: ["maxTimeSeconds"],
      });
    }
  },
);

const setCameraBaseSchema = z.object({
  overwrite,
  scenePath,
  cameraName: z
    .string()
    .min(1)
    .describe(
      "Saved camera to update, or the name to use when creating a camera.",
    )
    .optional(),
  position: vector3
    .describe(
      "Camera position [x, y, z]. Must be provided together with lookAt.",
    )
    .optional(),
  lookAt: vector3
    .describe(
      "Camera target [x, y, z]. Must be provided together with position.",
    )
    .optional(),
  up: vector3
    .describe(
      "Optional camera up direction [x, y, z]. Requires position and lookAt.",
    )
    .optional(),
  distance: z
    .number()
    .positive()
    .describe("Positive KeyShot camera distance.")
    .optional(),
  fieldOfView: z
    .number()
    .gt(0)
    .lt(180)
    .describe(
      "Field of view in degrees, greater than 0 and less than 180. Cannot be combined with focalLength.",
    )
    .optional(),
  focalLength: z
    .number()
    .min(5)
    .max(200)
    .describe(
      "Focal length from 5 to 200 mm. Cannot be combined with fieldOfView.",
    )
    .optional(),
  outputScenePath,
});

export const setCameraSchema = setCameraBaseSchema
  .refine(
    (value) => (value.position === undefined) === (value.lookAt === undefined),
    {
      message: "Provide position and lookAt together.",
      path: ["lookAt"],
    },
  )
  .refine(
    (value) =>
      !(value.fieldOfView !== undefined && value.focalLength !== undefined),
    {
      message: "Choose either fieldOfView or focalLength, not both.",
      path: ["focalLength"],
    },
  )
  .refine(
    (value) =>
      value.position !== undefined ||
      value.distance !== undefined ||
      value.fieldOfView !== undefined ||
      value.focalLength !== undefined,
    {
      message:
        "Provide a camera transform, distance, fieldOfView, or focalLength.",
    },
  );

export const setCameraInputSchema = setCameraBaseSchema;

export const listCameraPresetsSchema = z.object({});

export const applyCameraPresetSchema = z.object({
  overwrite,
  scenePath,
  presetName: z
    .string()
    .min(1)
    .describe(
      "Case-insensitive camera preset name returned by keyshot_list_camera_presets.",
    ),
  cameraName: z
    .string()
    .min(1)
    .describe("Optional saved camera name. Defaults to the preset name.")
    .optional(),
  outputScenePath,
});

export const setEnvironmentSchema = z
  .object({
    overwrite,
    scenePath,
    environmentName: z
      .string()
      .min(1)
      .describe(
        "Exact scene environment name from keyshot_list_environments. Cannot be combined with environmentPath.",
      )
      .optional(),
    environmentPath: optionalPath(
      "Absolute path to a local KeyShot environment file. Cannot be combined with environmentName.",
    ),
    brightness: z
      .number()
      .positive()
      .describe("Positive brightness multiplier for the active environment.")
      .optional(),
    rotation: z
      .number()
      .min(0)
      .lt(360)
      .describe(
        "Environment rotation in degrees, from 0 inclusive to 360 exclusive.",
      )
      .optional(),
    backgroundColor: colorValueSchema
      .describe(
        "Optional solid background color (#RRGGBB sRGB hex or linear [r, g, b] 0..1).",
      )
      .optional(),
    outputScenePath,
  })
  .refine((value) => !(value.environmentName && value.environmentPath), {
    message: "Choose either environmentName or environmentPath, not both.",
  });

export const saveSceneSchema = z.object({
  overwrite,
  scenePath,
  outputScenePath,
});

// --- Render queue ---
export const renderJobSchema = z.object({
  transparentBackground,
  overwrite,
  scenePath,
  outputPath: optionalPath(
    "Destination image path for this queue job. A safe output name is generated when omitted.",
  ),
  camera: z
    .string()
    .min(1)
    .describe(
      "Optional saved camera name for this job. Omit to use the active camera.",
    )
    .optional(),
  width: renderWidth,
  height: renderHeight,
  samples: renderSamples,
  maxTimeSeconds: renderTime,
  format: imageFormat.optional(),
  qualityPreset: qualityPresetSchema.optional(),
});

export const renderJobInputSchema = renderJobSchema.refine(
  (value) =>
    !(value.samples !== undefined && value.maxTimeSeconds !== undefined),
  {
    message: "Choose either samples or maxTimeSeconds, not both.",
    path: ["maxTimeSeconds"],
  },
);

export const renderQueueSchema = z.object({
  jobs: z
    .array(renderJobSchema)
    .min(1)
    .describe(
      "Render jobs executed sequentially to avoid KeyShot license and output conflicts.",
    ),
  continueOnError: z
    .boolean()
    .describe("Continue with later jobs after a failure. Defaults to false.")
    .optional(),
});

export const renderQueueInputSchema = z.object({
  jobs: z
    .array(renderJobInputSchema)
    .min(1)
    .describe("Validated render jobs executed sequentially."),
  continueOnError: z
    .boolean()
    .describe("Continue with later jobs after a failure. Defaults to false.")
    .optional(),
});

// --- Material preset library ---
export const listMaterialPresetsSchema = z.object({});

export const applyMaterialPresetInputSchema = z.object({
  overwrite,
  scenePath,
  presetName: z
    .string()
    .min(1)
    .describe(
      "Case-insensitive material preset name returned by keyshot_list_material_presets.",
    ),
  objectName: z
    .string()
    .min(1)
    .describe(
      "Scene object name to modify. Provide either objectName or objectPath.",
    )
    .optional(),
  objectPath: z
    .string()
    .min(1)
    .describe(
      "Full scene-tree path to modify. Prefer this when object names are duplicated.",
    )
    .optional(),
  outputScenePath,
});

export const applyMaterialPresetSchema = applyMaterialPresetInputSchema.refine(
  (value) => value.objectName || value.objectPath,
  { message: "Provide objectName or objectPath." },
);

// --- Visibility ---
export const visibilityTargetSchema = z
  .object({
    objectName: z
      .string()
      .min(1)
      .describe(
        "Scene object name to show or hide. Provide either objectName or objectPath.",
      )
      .optional(),
    objectPath: z
      .string()
      .min(1)
      .describe(
        "Full scene-tree path of the object to show or hide. Prefer this when names are duplicated.",
      )
      .optional(),
    visible: z.boolean().describe("True to show the object, false to hide it."),
  })
  .refine((value) => Boolean(value.objectName) !== Boolean(value.objectPath), {
    message: "Provide exactly one of objectName or objectPath.",
  });

export const setVisibilityInputSchema = z.object({
  overwrite,
  scenePath,
  objectName: z
    .string()
    .min(1)
    .describe(
      "Single target object name to show or hide. Omit when using targets.",
    )
    .optional(),
  objectPath: z
    .string()
    .min(1)
    .describe(
      "Single target object full scene-tree path. Omit when using targets.",
    )
    .optional(),
  visible: z
    .boolean()
    .describe(
      "Visibility state for a single object target (true to show, false to hide). Omit when using targets.",
    )
    .optional(),
  targets: z
    .array(visibilityTargetSchema)
    .min(1)
    .describe(
      "Optional batch of object visibility updates applied in one headless pass.",
    )
    .optional(),
  outputScenePath,
});

export const setVisibilitySchema = setVisibilityInputSchema.superRefine(
  (value, context) => {
    const hasSingle =
      value.objectName !== undefined ||
      value.objectPath !== undefined ||
      value.visible !== undefined;
    const hasTargets = value.targets !== undefined && value.targets.length > 0;
    if (hasSingle === hasTargets) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Provide either (objectName/objectPath + visible) or a non-empty targets list.",
      });
    }
    if (hasSingle) {
      if (Boolean(value.objectName) === Boolean(value.objectPath)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Provide exactly one of objectName or objectPath for the single target.",
        });
      }
      if (value.visible === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Provide visible (true/false) for the single target.",
          path: ["visible"],
        });
      }
    }
  },
);

// --- Materials & CMF inspection/editing ---
export const listMaterialsSchema = z
  .object({
    scenePath: optionalPath(
      "Optional KeyShot scene file to inspect scene materials. Required when scope includes scene.",
    ),
    scope: z
      .enum(["scene", "library", "all"])
      .describe(
        "Which material collections to list: scene, library, or all. Defaults to all when scenePath is provided, otherwise library.",
      )
      .optional(),
    query: z
      .string()
      .min(1)
      .describe(
        "Optional case-insensitive substring filter for material names.",
      )
      .optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(2000)
      .describe(
        "Maximum number of material names returned per collection. Defaults to 200.",
      )
      .optional(),
  })
  .refine(
    ({ scenePath, scope }) =>
      Boolean(scenePath) || scope === undefined || scope === "library",
    {
      message: "scenePath is required for scene and all material scopes.",
      path: ["scenePath"],
    },
  );

function hasMaterialTarget(value: {
  materialName?: string;
  objectName?: string;
  objectPath?: string;
}) {
  return (
    [value.materialName, value.objectName, value.objectPath].filter(Boolean)
      .length === 1
  );
}

export const getMaterialInputSchema = z.object({
  scenePath,
  materialName: z
    .string()
    .min(1)
    .describe(
      "Scene material name to inspect. Provide materialName, objectName, or objectPath.",
    )
    .optional(),
  objectName: z
    .string()
    .min(1)
    .describe("Scene object name whose assigned material should be inspected.")
    .optional(),
  objectPath: z
    .string()
    .min(1)
    .describe(
      "Full scene-tree path of the object whose assigned material should be inspected.",
    )
    .optional(),
});

export const getMaterialSchema = getMaterialInputSchema.refine(
  hasMaterialTarget,
  {
    message: "Provide exactly one of materialName, objectName, or objectPath.",
  },
);

export const materialParameterValueSchema = z
  .union([
    z.number(),
    z.boolean(),
    z.string(),
    z.array(z.number()).min(2).max(4),
  ])
  .describe(
    "Parameter value: number, boolean, string (#RRGGBB hex is automatically converted to linear RGB), or numeric tuple [r, g, b].",
  );

const allowSharedMaterial = z
  .boolean()
  .describe(
    "Defaults to false. Set true only after confirming that every object sharing this material should change. Inspect usage with keyshot_get_material first.",
  )
  .optional();

export const setMaterialParametersInputSchema = z.object({
  allowSharedMaterial,
  overwrite,
  scenePath,
  materialName: z
    .string()
    .min(1)
    .describe(
      "Scene material name to edit. Provide materialName, objectName, or objectPath.",
    )
    .optional(),
  objectName: z
    .string()
    .min(1)
    .describe("Scene object name whose assigned material should be edited.")
    .optional(),
  objectPath: z
    .string()
    .min(1)
    .describe(
      "Full scene-tree path of the object whose assigned material should be edited.",
    )
    .optional(),
  parameters: z
    .record(z.string().min(1), materialParameterValueSchema)
    .describe(
      "Map of material parameter names to values (for example diffuse/color as #RRGGBB or [r,g,b], roughness, metallic, ior).",
    ),
  outputScenePath,
});

export const setMaterialParametersSchema =
  setMaterialParametersInputSchema.superRefine((value, context) => {
    if (!hasMaterialTarget(value)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Provide exactly one of materialName, objectName, or objectPath.",
      });
    }
    if (Object.keys(value.parameters).length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide at least one parameter to update.",
        path: ["parameters"],
      });
    }
  });

export const renameMaterialSchema = z.object({
  allowSharedMaterial,
  overwrite,
  scenePath,
  materialName: z
    .string()
    .min(1)
    .describe("Existing scene material name to rename."),
  newName: z.string().min(1).describe("New name for the material."),
  outputScenePath,
});

export const materialGraphOperationSchema = z
  .object({
    action: z
      .enum(["add_node", "connect", "disconnect", "remove_node"])
      .describe(
        "Material graph edit action: add_node, connect, disconnect, or remove_node.",
      ),
    nodeType: z
      .string()
      .min(1)
      .describe(
        "KeyShot shader type for add_node, e.g. ColorInvert or lux_color_invert.",
      )
      .optional(),
    nodeId: z
      .string()
      .min(1)
      .describe(
        "Target node identifier or alias (used by add_node as alias, or by remove_node/disconnect).",
      )
      .optional(),
    sourceNode: z
      .string()
      .min(1)
      .describe("Source node ID or alias when action is connect.")
      .optional(),
    sourceOutput: z
      .string()
      .min(1)
      .describe("Optional source output port name when action is connect.")
      .optional(),
    targetNode: z
      .string()
      .min(1)
      .describe(
        "For connect or disconnect, use 'surface' for the active shader, 'root' for the material, or a node ID or alias.",
      )
      .optional(),
    targetInput: z
      .string()
      .min(1)
      .describe("Target input port name when action is connect or disconnect.")
      .optional(),
    parameters: z
      .record(z.string().min(1), materialParameterValueSchema)
      .describe(
        "Optional initial parameters to set on a newly added node when action is add_node.",
      )
      .optional(),
  })
  .superRefine((value, context) => {
    if (value.action === "add_node" && !value.nodeType) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "add_node requires nodeType.",
        path: ["nodeType"],
      });
    }
    if (
      value.action === "connect" &&
      (!value.sourceNode || !value.targetNode || !value.targetInput)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "connect requires sourceNode, targetNode, and targetInput.",
      });
    }
    if (
      value.action === "disconnect" &&
      (!value.targetNode || !value.targetInput)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "disconnect requires targetNode and targetInput.",
      });
    }
    if (value.action === "remove_node" && !value.nodeId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "remove_node requires nodeId.",
        path: ["nodeId"],
      });
    }
  });

export const editMaterialGraphInputSchema = z.object({
  allowSharedMaterial,
  overwrite,
  scenePath,
  materialName: z
    .string()
    .min(1)
    .describe(
      "Scene material name whose node graph should be edited. Provide materialName, objectName, or objectPath.",
    )
    .optional(),
  objectName: z
    .string()
    .min(1)
    .describe(
      "Scene object name whose assigned material graph should be edited.",
    )
    .optional(),
  objectPath: z
    .string()
    .min(1)
    .describe(
      "Full scene-tree path of the object whose assigned material graph should be edited.",
    )
    .optional(),
  operations: z
    .array(materialGraphOperationSchema)
    .min(1)
    .describe(
      "Ordered list of material graph edits (add_node, connect, disconnect, remove_node).",
    ),
  outputScenePath,
});

export const editMaterialGraphSchema = editMaterialGraphInputSchema.refine(
  hasMaterialTarget,
  {
    message: "Provide exactly one of materialName, objectName, or objectPath.",
  },
);

// --- Environment inspection ---
export const listEnvironmentsSchema = z.object({
  scenePath,
});

// --- Standalone camera framing ---
export const fitCameraSchema = z.object({
  overwrite,
  scenePath,
  cameraName: z
    .string()
    .min(1)
    .describe(
      "Optional saved camera name to activate and refit. Omit to fit the active camera.",
    )
    .optional(),
  width: z
    .number()
    .int()
    .positive()
    .describe(
      "Target render width in pixels used to compute the framing aspect ratio. Defaults to 1920.",
    )
    .optional(),
  height: z
    .number()
    .int()
    .positive()
    .describe(
      "Target render height in pixels used to compute the framing aspect ratio. Defaults to 1080.",
    )
    .optional(),
  padding: z
    .number()
    .min(0)
    .lt(0.45)
    .describe(
      "Edge margin ratio on each side of the frame (0 to <0.45). Defaults to 0.1 (10% margin).",
    )
    .optional(),
  outputScenePath,
});

// --- Multi-variant CMF batch matrix rendering ---
export const variantMaterialParameterEditSchema = z
  .object({
    allowSharedMaterial,
    materialName: z
      .string()
      .min(1)
      .describe(
        "Scene material name to edit. Provide materialName, objectName, or objectPath.",
      )
      .optional(),
    objectName: z
      .string()
      .min(1)
      .describe("Scene object name whose material parameters should be edited.")
      .optional(),
    objectPath: z
      .string()
      .min(1)
      .describe(
        "Full scene-tree path of the object whose material parameters should be edited.",
      )
      .optional(),
    parameters: z
      .record(z.string().min(1), materialParameterValueSchema)
      .describe("Map of material parameters to update for this variant."),
  })
  .refine(
    (value) =>
      hasMaterialTarget(value) && Object.keys(value.parameters).length > 0,
    {
      message:
        "Provide materialName/objectName/objectPath and at least one parameter.",
    },
  );

export const renderVariantSpecSchema = z.object({
  name: z
    .string()
    .min(1)
    .describe("Human-readable variant name used in output filenames."),
  materialAssignments: z
    .array(productMaterialAssignmentSchema)
    .describe("Optional material assignments applied for this variant.")
    .optional(),
  materialParameters: z
    .array(variantMaterialParameterEditSchema)
    .describe("Optional material parameter overrides applied for this variant.")
    .optional(),
  visibility: z
    .array(visibilityTargetSchema)
    .describe("Optional object visibility toggles applied for this variant.")
    .optional(),
  environmentName: z
    .string()
    .min(1)
    .describe(
      "Exact scene environment name from keyshot_list_environments, instead of environmentPath.",
    )
    .optional(),
  environmentPath: optionalPath(
    "Optional local environment file path for this variant.",
  ),
  brightness: z
    .number()
    .positive()
    .describe("Optional environment brightness for this variant.")
    .optional(),
  rotation: z
    .number()
    .min(0)
    .lt(360)
    .describe("Optional environment rotation in degrees for this variant.")
    .optional(),
  backgroundColor: colorValueSchema
    .describe("Optional solid background color for this variant.")
    .optional(),
});

export const renderVariantsInputSchema = z.object({
  transparentBackground,
  scenePath,
  outputDir: outputDirectory,
  variants: z
    .array(renderVariantSpecSchema)
    .min(1)
    .describe(
      "Ordered list of CMF/lighting/visibility variants to render from the base scene.",
    ),
  cameras: z
    .array(z.string().min(1))
    .min(1)
    .describe(
      "Optional list of saved camera names to render per variant. Cannot be combined with renderAllCameras=true.",
    )
    .optional(),
  renderAllCameras: z
    .boolean()
    .describe(
      "Discover and render all saved cameras for every variant. Defaults to false (renders active camera when cameras is omitted).",
    )
    .optional(),
  width: renderWidth,
  height: renderHeight,
  samples: renderSamples,
  maxTimeSeconds: renderTime,
  format: imageFormat.optional(),
  qualityPreset: qualityPresetSchema.optional(),
  overwrite: z
    .boolean()
    .describe(
      "Whether existing render files may be replaced. Defaults to false.",
    )
    .optional(),
  continueOnError: z
    .boolean()
    .describe(
      "Continue after a setup or camera failure. Defaults to true. Failed setup counts each view of that variant as failed; false skips all subsequent views.",
    )
    .default(true),
});

export const renderVariantsSchema = renderVariantsInputSchema.superRefine(
  (value, context) => {
    if (value.samples !== undefined && value.maxTimeSeconds !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either samples or maxTimeSeconds, not both.",
        path: ["maxTimeSeconds"],
      });
    }
    if (value.renderAllCameras === true && value.cameras !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either cameras or renderAllCameras=true, not both.",
        path: ["cameras"],
      });
    }
    for (let i = 0; i < value.variants.length; i += 1) {
      const variant = value.variants[i];
      if (
        variant.environmentName !== undefined &&
        variant.environmentPath !== undefined
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Choose either environmentName or environmentPath, not both.",
          path: ["variants", i, "environmentPath"],
        });
      }
    }
  },
);
