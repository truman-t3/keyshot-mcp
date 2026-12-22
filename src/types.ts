export type KeyShotOperation =
  | "status"
  | "inspect_scene"
  | "list_cameras"
  | "list_environments"
  | "list_materials"
  | "get_material"
  | "render"
  | "batch_render"
  | "render_all_cameras"
  | "render_variants"
  | "product_render"
  | "import_model"
  | "set_visibility"
  | "apply_material"
  | "set_material_parameters"
  | "rename_material"
  | "edit_material_graph"
  | "set_camera"
  | "set_standard_camera"
  | "fit_camera"
  | "set_environment"
  | "save_scene";

export type KeyShotRequest = {
  operation: KeyShotOperation;
  scenePath?: string;
  [key: string]: unknown;
};

export type KeyShotResult = {
  ok: boolean;
  data: unknown;
  outputFiles: string[];
  warnings: string[];
  keyshotStdoutTail: string;
  error: string | null;
  errorCode?: string | null;
  suggestions?: string[];
};
