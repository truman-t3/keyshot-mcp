# Upgrading KeyShot MCP / KeyShot MCP 升级说明

## 1.1.0 Upgrade / 1.1.0 升级

1. Keep the current client configuration and the original scenes. After npm lists `keyshot-mcp@1.1.0`, replace the package argument in your existing `npx` configuration. Keep the executable, output directory and preset settings.
2. Restart the MCP server, refresh the tool list and run `keyshot_status`. Check for 28 tools, including the original 19. Preview a saved scene before changing a copy.
3. To roll back, restore the previous configuration (for example, `keyshot-mcp@1.0.1`) and restart. Remove 1.1-only options from saved requests. Rolling back does not undo edits or remove images.

**Rendering changes.** Use an exact scene environment name instead of a library label. A failed switch stops the affected variant. When replacing a shader, reconnect `root.surface` in the same request. Shared material edits require confirmation for all linked parts.

**Backgrounds.** KeyShot 14.1 saves the scene color but treats output alpha as a render option. For a copy saved with an explicit color, KeyShot MCP stores an empty marker under `KEYSHOT_OUTPUT_DIR/.keyshot-mcp-background`. Its name is a fingerprint of the file identity, path and timestamps, not the scene contents. This lets the same output directory restore an opaque background after reopening. Moving or editing the file, changing the output directory or removing the markers may reset this preference. Use `transparentBackground: false` to show the background again or `true` for a transparent PNG. JPEG is always opaque.

1. 保留当前客户端配置和原始场景。等 npm 上架 `keyshot-mcp@1.1.0` 后，只替换现有 `npx` 配置中的包版本，保留 KeyShot 路径、输出目录和预设设置。
2. 重启 MCP 服务并刷新工具列表，运行 `keyshot_status`。确认能看到 28 个工具，包括原有 19 个。先用已保存的场景预览，再修改副本。
3. 回退时恢复原配置（例如 `keyshot-mcp@1.0.1`），移除请求中仅 1.1 支持的选项后重启。回退不会撤销场景编辑或删除图片。

**出图变化。** 请使用场景中的准确环境名，而不是材质库或环境库标签。切换失败时，对应方案会停止出图。更换着色器时要在同一次请求里重新连接 `root.surface`。修改共享材质前，请确认所有关联部件都需要改变。

**副本的背景。** KeyShot 14.1 会保存场景底色，但透明通道是单次渲染选项。指定纯色并另存副本时，KeyShot MCP 在 `KEYSHOT_OUTPUT_DIR/.keyshot-mcp-background` 下创建空标记文件，用文件身份、路径和时间等信息生成指纹，不写入场景内容。使用相同输出目录重新打开副本时，标记可恢复不透明背景。移动或编辑场景、更换输出目录或清除标记后，可用 `transparentBackground: false` 重新显示背景。需要透明 PNG 时设为 `true`。JPEG 不支持透明。

## 1.0.1 Upgrade / 1.0.1 升级

Once npm lists `keyshot-mcp@1.0.1`, update the version in your existing MCP
configuration, keep your environment settings, and restart the server. Run
`keyshot_status` and preview a saved scene. No migration is needed. To roll back,
restore the `keyshot-mcp@1.0.0` pin and restart.

npm 上线 `keyshot-mcp@1.0.1` 后，更新已有 MCP 配置中的版本号，保留环境变量并重启服务。
运行 `keyshot_status` 并预览已保存的场景。无需迁移；如需回退，将版本改回
`keyshot-mcp@1.0.0` 并重启服务。

## 1.0.0 Upgrade / 1.0.0 升级

1. Save the current MCP configuration and record its pinned npm version. Keep original scenes separate from outputs.
2. Only after 1.0 is published and verified, change the package argument to `keyshot-mcp@1.0.0`; retain KeyShot, output and preset environment settings. Do not use this version before publication.
3. Restart the MCP server, run `keyshot_status`, inspect a saved scene and request a small preview before editing a scene copy.
4. To roll back, restore the previous pinned package/configuration and restart the server. Rollback does not undo scene edits or remove generated files; retest from an untouched original copy.

All 19 tool names and existing input fields are intended to remain available.
New-model standard-view framing on `main` now fits geometry and aspect ratio;
existing scenes, base scenes and explicit coordinates/distances retain their framing.
Rollback to 0.13.5 loses that fix and the newer dependency patch baseline.
No migration changes the KeyShot installation, materials library or license.

1. 备份 MCP 配置并记录当前固定 npm 版本，原始场景与输出目录分开保存。
2. 等 1.0 正式发布且核对通过后，再将包参数改为 `keyshot-mcp@1.0.0`，保留 KeyShot、输出目录和预设环境配置；发布前不要使用该版本。
3. 重启 MCP 服务，运行 `keyshot_status`，检查已保存场景，先请求小尺寸预览，再编辑副本。
4. 回退时恢复原固定版本和配置并重启服务；回退不会撤销场景修改或删除输出，重测应使用未改动的原始副本。

计划保留全部 19 个工具名称和现有输入字段。`main` 的新模型标准视角按几何体和宽高比
取景，已有场景、基础场景及显式坐标/距离保留构图。回退到 0.13.5 会失去该取景修复和
更新后的依赖修补基线；升级不修改 KeyShot 安装、材质库或许可证。

## 0.13.5: Output Protection / 0.13.5：输出保护

This maintenance batch also fixes nested Windows install paths,
isolates temporary requests and preserves diagnostics when startup fails.
Pin `keyshot-mcp@0.13.5`, restart the MCP client and run `keyshot_status`.

本批次还修复 Windows 深层安装路径、隔离临时请求，并在启动异常时保留诊断。
固定为 `keyshot-mcp@0.13.5`，重启 MCP 客户端并运行 `keyshot_status`。

This change is not included in npm 0.13.1. Tool names and existing input fields stay
available, but implicit replacement of existing outputs is no longer allowed.
For low-level render/edit/save tools, choose a new output path or explicitly pass
`overwrite: true` after the user approves replacing a distinct output file.
Input scene/model/material/environment files remain protected, including linked
aliases, even when overwrite is enabled. Preview and saved-scene sync never overwrite.
Keep scene and image paths separate; queue jobs must not replace another job's source.

此变更尚未包含在 npm 0.13.1 中。工具名称和原有输入字段保留，但不再允许隐式覆盖已有
输出。底层渲染、编辑和保存工具应换用新路径；确实需要覆盖另一份输出文件时，先获得
用户确认，再明确设置 `overwrite: true`。输入场景、模型、材质、环境及其链接别名始终
受保护，预览与保存同步始终不覆盖。场景和图片路径必须不同，队列任务不能覆盖其他
任务的源文件。

## 0.13.1: Material Reliability Patch

Update the pinned package to
`keyshot-mcp@0.13.1`, restart the MCP server, run `keyshot_status`, then inspect and
preview a scene copy. Version 0.13.0 does not contain these newer material checks.

All 19 tool names and inputs remain compatible. `Clear Glass` and `Matte Black Plastic`
keep their preset labels but now reference the tested local library names. Material
tools verify actual assignments before returning success. Single-material MTL files
are loaded explicitly; files exposing zero or multiple materials are rejected.
Failures include structured error guidance and do not save a purportedly successful
scene. Refer to [material rules](MATERIALS.md) and the [readiness checklist](RELEASE-READINESS.md).

To roll back, restore the previous pinned npm version and restart the server.
Use a fresh copy of the original scene when retesting. No rollback changes the
user's KeyShot installation, library or license; version 0.13.0 does not contain
the material reliability fixes.

## 0.13.1：材质可靠性补丁

将固定版本改为 `keyshot-mcp@0.13.1`，重启服务，运行 `keyshot_status`，
再检查并预览场景副本。旧版 0.13.0 不含本次材质校验。

19 个工具名称和输入保持兼容。`Clear Glass` 和 `Matte Black Plastic` 保留预设名称，
修正其本机材质库引用。材质工具返回成功前会验证实际赋值；MTL 必须只包含一个可加载
材质，空加载或多材质会明确报错。错误带结构化建议，不会把失败当成功并保存。
详见[材质规则](MATERIALS.md)与[验收清单](RELEASE-READINESS.md)。

需要回退时恢复此前的 npm 固定版本并重启服务，重测使用原始场景的新副本。
回退不会改变用户 KeyShot、材质库或许可证；旧版 0.13.0 不含本次材质可靠性修复。

## 0.13.0: MCP protocol update

KeyShot MCP 0.13.0 serves MCP `2026-07-28` over stdio through the official
TypeScript SDK v2 `serveStdio` entry. The same entry accepts legacy
`2025-11-25` clients. Configuration remains `npx -y keyshot-mcp@0.13.0` with the
existing KeyShot and output environment variables.

1. Update the pinned package version in your MCP client configuration.
2. Restart the MCP server or client so it loads the new package.
3. Run `keyshot_status`, inspect a saved scene, and request a preview.

All 19 tools, the product-render prompt and workflow resource remain available.
Results retain JSON text, structured content and preview image content. Local
output restrictions and saved-scene workflows remain in effect. Node.js 20 or
later is required.

The automated suite exercises the built stdio server with an SDK v2 client pinned
to `2026-07-28` and a real SDK v1 client using its legacy handshake. This validates
the protocol paths, not every third-party client's installation or UI behavior.

### MCP Events

This release does not advertise an `events` capability or implement ChatGPT event
subscriptions. [OpenAI's MCP Events integration](https://developers.openai.com/plugins/build/mcp-events)
also requires authenticated access, event discovery/subscription methods,
persistent subscriptions and signed HTTPS webhook delivery. These are a separate
integration from a local stdio protocol upgrade. No background monitoring,
remote endpoint or GUI bridge is enabled by upgrading.

### Object selection

Scene inspection now resolves native KeyShot object IDs into names, materials and
unique `objectPath` values. Use the returned path when multiple objects share a
name. Inspect again after renaming or reorganizing objects. Material changes
continue to save an output scene rather than modifying the source file in place.

## 0.13.0：MCP 协议升级

KeyShot MCP 0.13.0 使用官方 TypeScript SDK v2 的 `serveStdio` 入口，通过 stdio
支持 MCP `2026-07-28`。同一入口仍接受使用 `2025-11-25` 握手的旧客户端。
安装配置为 `npx -y keyshot-mcp@0.13.0`，沿用原有 KeyShot 和输出目录环境变量。

1. 将 MCP 客户端配置中的包版本更新到 0.13.0。
2. 重启 MCP 服务或客户端，以加载新版本。
3. 运行 `keyshot_status`，检查已保存场景，再请求预览。

19 个工具、产品渲染 Prompt 和工作流 Resource 均保留。结果继续提供 JSON 文本、
结构化数据和预览图片。本地输出安全限制及已保存场景工作流保持兼容，要求 Node.js 20
或更高版本。

自动测试使用锁定 `2026-07-28` 的 SDK v2 客户端，以及真正的 SDK v1 客户端连接构建后
的 stdio 服务。测试验证协议路径，不代表所有第三方客户端的安装和界面行为均已实测。

### MCP Events 事件订阅

本版不声明 `events` 能力，也未实现 ChatGPT 事件订阅。
[OpenAI 官方接入要求](https://developers.openai.com/plugins/build/mcp-events)还包括经过认证的
连接、事件发现与订阅接口、持久化订阅和签名 HTTPS webhook 投递。这是后续需要单独
实现的集成。升级本地协议不会自动开启后台监控、远程接口或 GUI 实时桥接。

### 对象选择

场景检查现在能将 KeyShot 原生对象 ID 解析为名称、材质和唯一的 `objectPath`。
遇到同名对象时，应使用检查结果中的路径；重命名或调整对象层级后，应重新读取场景。
材质修改继续保存到输出场景，避免直接改写原文件。
