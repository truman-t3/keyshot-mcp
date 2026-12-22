<p align="center">
  <img src="assets/logo-lockup.png" width="620" alt="KeyShot MCP">
</p>

<p align="center">
  <strong>Product rendering in KeyShot, guided by your AI agent.</strong><br>
  <strong>让 AI Agent 协助完成 KeyShot 产品渲染。</strong>
</p>

<p align="center">
  Start with a model or a saved scene. Preview changes to materials and camera angles, then render from a copy.<br>
  导入模型或打开已保存的场景，先预览材质和机位的变化，再用场景副本出图。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/keyshot-mcp"><img src="https://img.shields.io/npm/v/keyshot-mcp.svg?logo=npm&amp;logoColor=white" alt="npm version"></a>
  <a href="https://api.npmjs.org/downloads/point/2026-07-09:2026-11-17/keyshot-mcp" title="Cumulative npm downloads as of 2026-11-17 / npm 累计下载量，截至 2026-11-17"><img src="https://img.shields.io/badge/npm%20downloads-5%2C000%2B-00AEEF?logo=npm&amp;logoColor=white" alt="npm total downloads: 5,000+"></a>
  <a href="https://github.com/truman-t3/keyshot-mcp/actions/workflows/ci.yml"><img src="https://github.com/truman-t3/keyshot-mcp/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License"></a>
  <a href="https://m8ven.ai/mcp/truman-t3-keyshot-mcp-v7af97" title="M8ven external verification (live status) / M8ven 第三方验证（动态状态）"><img src="https://m8ven.ai/badge/mcp/truman-t3-keyshot-mcp-v7af97?variant=verified" alt="M8ven live verification"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/tools-28-55E6A5" alt="28 MCP tools">
  <img src="https://img.shields.io/badge/KeyShot-14.1_tested-00AEEF" alt="KeyShot 14.1 tested">
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&amp;logoColor=white" alt="Node.js 20 or newer">
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript 5.9">
  <img src="https://img.shields.io/badge/MCP-2026--07--28-111827?logo=modelcontextprotocol&amp;logoColor=white" alt="MCP protocol 2026-07-28">
</p>

<p align="center">
  <a href="#english">English</a> · <a href="#中文">简体中文</a><br>
  <a href="#from-a-request-to-a-render--一句话到出图">How it works / 使用流程</a> ·
  <a href="#product-demo--产品实测">Demo / 实测</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#workflows">Workflows</a> ·
  <a href="#tool-reference">Tools</a> ·
  <a href="#快速开始">中文安装</a>
</p>

<p align="center">
  <strong>Useful for your KeyShot workflow? Star the repository to help other designers discover it.</strong><br>
  <strong>如果它改善了你的 KeyShot 工作流，欢迎点一个 Star，让更多设计师发现这个项目。</strong>
</p>

## From a Request to a Render / 一句话到出图

> **“Switch the lantern from brass to brushed steel. Keep the glass as it is and show me a preview. Once I approve, export a PNG and a scene copy.”**
>
> **“把灯具的黄铜换成拉丝钢，玻璃保持不变。先给我看预览，确认后再导出 PNG 和场景副本。”**

<picture>
  <source media="(max-width: 600px)" srcset="assets/workflow-mobile.svg">
  <img src="assets/workflow.svg" alt="需求 → Agent 确认对象和材质 → KeyShot 修改副本 → 查看预览 → 确认后输出 PNG 与 .bip；Request → Check → Edit copy → Preview → Export" width="1160">
</picture>

## Product Demo / 产品实测

<p align="center">
  <img src="assets/demo/lantern/brass.png" alt="Lantern with a brass finish / 黄铜灯具" width="420">
  <img src="assets/demo/lantern/steel.png" alt="Same lantern with a brushed steel finish / 同一盏灯换成拉丝钢" width="420">
</p>

<p align="center"><strong>Brass / 黄铜外观 · Brushed steel / 拉丝钢外观</strong></p>

Only the metal finish changes. Both KeyShot 14.1 renders use the same glass,
camera and lighting at 1440 × 1080 and 64 samples.

两张图均由 KeyShot 14.1 渲染，分辨率 1440 × 1080，采样 64 次。
玻璃、机位和光照保持一致，只替换了金属材质。

Model / 模型：[Lantern 01](https://polyhaven.com/a/Lantern_01) · Rajil Jose Macatangay · Poly Haven · [CC0](https://polyhaven.com/license)

[Reproduce the demo / 复现演示](examples/lantern-demo/README.md) ·
[Asset credits / 素材说明](assets/demo/lantern/ATTRIBUTION.md)

> [!NOTE]
> **Privacy / 隐私** · KeyShot renders locally. When the Agent in your MCP client
> calls a tool, the client may send tool results, scene metadata and previews to
> its model provider, depending on your settings.
>
> 渲染在本机完成。MCP 客户端中的 Agent 调用工具时，客户端可能根据设置将工具结果、场景信息和预览图发送给模型服务。
> [Privacy and security / 隐私与安全](SECURITY.md)

## English

### What You Can Do

- **Render a product:** import a model, set materials, camera and lighting, then save a scene copy and render in one pass.
- **Review a shot:** ask your Agent for a PNG preview to compare finishes or adjust framing.
- **Pick up where you left off:** save in KeyShot, then ask your Agent to sync the latest `.bip` to a working copy.
- **Render a series:** choose saved cameras, render all views or queue several scenes.

### Quick Start

You'll need Node.js 20+, an MCP client and a licensed local installation of KeyShot
with headless scripting. Tested on **Windows 11 with KeyShot Studio 2025 (14.1)**.
See [tested configurations](docs/INTERNAL-ACCEPTANCE.md) for details.

<!-- release-version: 1.1.0 -->
<!-- release-status: pending -->

> **1.1.0 is not published yet.** Build from source to try the 28 tools. The npm examples below apply after release.

[Stable npm / 当前正式版](https://www.npmjs.com/package/keyshot-mcp) ·
[Changelog](CHANGELOG.md) · [Upgrading](docs/UPGRADING.md)

#### Ask Your Agent to Install

Send this to an Agent that can configure your MCP client:

```text
Install KeyShot MCP with npx -y keyshot-mcp@1.1.0 in my MCP client.
Find keyshot_headless.exe and set KEYSHOT_HEADLESS_EXE to its full path.
Keep outputs in Documents/KeyShot MCP Outputs and external outputs disabled.
Reload the client, run keyshot_status and explain how to fix any failed checks.
Do not request or upload license keys. Do not upload or publish my scenes or renders.
Ask before sharing confidential scene details or previews with a model provider.
```

#### Configure It Yourself

Adapt this `mcpServers` example to your client and replace the executable path with your own.

```json
{
  "mcpServers": {
    "keyshot": {
      "command": "npx",
      "args": ["-y", "keyshot-mcp@1.1.0"],
      "env": {
        "KEYSHOT_HEADLESS_EXE": "C:/Program Files/KeyShot Studio/bin/keyshot_headless.exe"
      }
    }
  }
}
```

Reload your client and run `keyshot_status`. Look for `ready: true`.
If a check fails, follow the suggestions for the executable, output folder, bridge,
presets or KeyShot startup.

<details>
<summary>Global npm installation or source build</summary>

**Global:** run `npm install -g keyshot-mcp@1.1.0`, then use `keyshot-mcp` as the
client command with no `npx` arguments. Keep the same environment settings.

**Source:**

```bash
git clone https://github.com/truman-t3/keyshot-mcp.git
cd keyshot-mcp
pnpm install --frozen-lockfile
pnpm run build
```

Use `node` as the command and the absolute path to `dist/index.js` as its argument.
The checked-out source can be newer than npm. Client examples are in [`examples`](examples).

</details>

### Workflows

#### Preview Before Rendering

```text
Preview C:\projects\speaker.bip. Suggest changes to the framing and materials.
Wait for my approval before editing or rendering the final image.
```

Match the preview to the final aspect ratio: try `640x480` for a `1440x1080`
render. Saved cameras keep their framing, so preview again if you switch to
`1920x1080` to check for cropping.

**Can't see the preview?** Expand the tool details. If `imageEmbedded: true`,
`keyshot_preview_render` returned a PNG even if the client didn't display it.
Temporary previews are deleted after reading. To keep one, ask for another preview
with `outputPath` set to `speaker-preview.png` and open it in the output folder.

#### Make a Product Render

```text
Import C:\models\speaker.obj, center it on the ground and use the Isometric view.
Save a scene copy and render a standard-quality PNG.
```

`keyshot_product_render` takes a model or a saved scene. For new models, standard
views fit all geometry to the output aspect ratio with 10% padding. A base scene,
explicit distance or absolute camera position skips this automatic framing.
Saved scenes keep their settings unless you request changes.

#### Compare Materials on One Object

```text
List the material presets and find the metal part of the lantern.
Apply Brushed Steel to that part in a copy. Keep the glass unchanged and show me a preview.
```

For objects with the same name, use the `objectPath` from `keyshot_inspect_scene`.
Choose a preset or a material from your local KeyShot library. [Material guide](docs/MATERIALS.md)

#### Compare Finishes Across Cameras

```text
Show the housing in its original finish and a matte blue (#2B3A42).
Keep the glass and lighting unchanged. Preview both the front and hero views.
```

Use `keyshot_cmf_materials` to plan the finishes. `keyshot_render_variants`
starts each one from the same saved scene. Two finishes and two cameras give
four images. For a different aspect ratio, use `keyshot_fit_camera` on a copy.
[Try four finishes on the lantern](examples/lantern-demo/README.md#four-finishes-two-cameras)

The report lists each finish and camera separately. If one preset is missing,
the other finishes still render by default. Set `continueOnError: false` to
stop after a failure and mark remaining views as skipped.

**Changing one part?** An object path identifies the part, but its material
may also be used elsewhere. Check `usage.objects` in `keyshot_get_material`.
For one part, assign it a separate material first. To change all linked parts,
confirm the list and set `allowSharedMaterial: true` on that edit only.

#### Continue After Saving in KeyShot

```text
I just saved my scene in C:\projects\speaker. Sync the latest .bip and preview a copy.
```

Call `keyshot_sync_saved_scene` with a file or folder after each save.
Pass the last `fingerprint` as `previousFingerprint` to skip duplicate work:
unchanged content returns `changed: false` without copying or rendering again.

#### Render All Cameras

```text
Render every saved camera in C:\scenes\speaker.bip at preview quality. Continue
if one camera fails, and do not overwrite existing images.
```

For selected cameras use `keyshot_batch_render`; for different scenes use `keyshot_render_queue`.

#### Prepare a Model Without Rendering

```text
Import C:\models\speaker.obj, center it, place it on the ground and adjust the
camera target and environment. Save a scene copy; do not render an image yet.
```

Use `keyshot_import_model` when only a prepared `.bip` is needed.

#### Adjust the Lens and Environment

```text
Set the Product Hero camera to a 55 mm focal length, rotate the current
environment to 45 degrees, save a scene copy and show a preview.
```

Use `keyshot_set_camera` and `keyshot_set_environment` for focused changes.
Choose an exact scene environment name from `keyshot_list_environments`.
If KeyShot cannot confirm the change, the affected view won't render.

**White background or transparent PNG?** Use `backgroundColor: "#FFFFFF"`
for a white background. Set `transparentBackground: true` for a cutout PNG,
or `false` to include the background in the preview and final image.
Without a specified color or override, existing scenes keep KeyShot's alpha setting.
[How saved copies remember a solid background](docs/UPGRADING.md)

### Render Quality

| Preset     |  Resolution | Samples | Typical Use                     |
| ---------- | ----------: | ------: | ------------------------------- |
| `preview`  |   960 × 540 |      16 | Composition and material checks |
| `standard` | 1920 × 1080 |      64 | Default product-render quality  |
| `final`    | 3840 × 2160 |     256 | High-resolution output          |

Override individual settings with `width`, `height` or `samples`. For a time limit,
use `maxTimeSeconds` instead of `samples`. Only `keyshot_product_render` defaults
to `standard`; other render tools keep their own defaults.

For the lens, choose `fieldOfView` or `focalLength`. To position the camera,
supply both `position` and `lookAt`.

### Tool Reference

[All 28 tools and their parameters](docs/TOOLS.md)

| Group                            | Tools                                                                                                                                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Diagnose and review / 诊断与检查 | `keyshot_status`, `keyshot_inspect_scene`, `keyshot_preview_render`, `keyshot_sync_saved_scene`                                                                                                                                           |
| Product workflow / 产品流程      | `keyshot_product_render`                                                                                                                                                                                                                  |
| Scene editing / 场景编辑         | `keyshot_import_model`, `keyshot_set_visibility`, `keyshot_save_scene`                                                                                                                                                                    |
| Materials & CMF / 材质与 CMF     | `keyshot_list_materials`, `keyshot_get_material`, `keyshot_apply_material`, `keyshot_set_material_parameters`, `keyshot_rename_material`, `keyshot_edit_material_graph`, `keyshot_list_material_presets`, `keyshot_apply_material_preset` |
| Cameras / 相机                   | `keyshot_list_cameras`, `keyshot_list_camera_presets`, `keyshot_apply_camera_preset`, `keyshot_set_camera`, `keyshot_fit_camera`                                                                                                          |
| Environment / 环境               | `keyshot_list_environments`, `keyshot_set_environment`                                                                                                                                                                                    |
| Rendering / 渲染                 | `keyshot_render`, `keyshot_batch_render`, `keyshot_render_all_cameras`, `keyshot_render_variants`, `keyshot_render_queue`                                                                                                                 |

Use the product-render and CMF Prompts to plan a render or compare finishes.
The workflow Resource and [Agent Skill](skills/keyshot-mcp/SKILL.md) cover setup and tool selection.

### Camera and Material Presets

The bundled camera presets are **Front, Back, Left, Right, Top, Bottom and Isometric**.
Custom camera JSON supports a `standardView` or absolute `position`, `lookAt` and
optional `up`. Both object and array formats are supported; see the [preset files](presets).

Material presets point to names or files in your local KeyShot library.
To customize either set, point `KEYSHOT_CAMERA_PRESETS` or `KEYSHOT_MATERIAL_PRESETS`
at your JSON file. KeyShot MCP reads the file but does not edit it.
[Material setup and troubleshooting](docs/MATERIALS.md)

### Configuration and Safety

| Variable                         | Default                                | Purpose                                                  |
| -------------------------------- | -------------------------------------- | -------------------------------------------------------- |
| `KEYSHOT_HEADLESS_EXE`           | Windows: `keyshot_headless.exe`        | Full executable path or command on `PATH`                |
| `KEYSHOT_OUTPUT_DIR`             | `<home>/Documents/KeyShot MCP Outputs` | Allowed output root                                      |
| `KEYSHOT_ALLOW_EXTERNAL_OUTPUTS` | `false`                                | Explicitly allow trusted external output paths           |
| `KEYSHOT_TIMEOUT_MS`             | `600000`                               | Timeout per process, in milliseconds                     |
| `KEYSHOT_CAMERA_PRESETS`         | bundled JSON                           | Custom camera presets                                    |
| `KEYSHOT_MATERIAL_PRESETS`       | bundled JSON                           | Custom material references                               |
| `KEYSHOT_LICENSE_ARGS`           | empty                                  | Optional launch arguments; diagnostics never echo values |

- **Files:** Open inputs from trusted local paths. By default, outputs stay under `KEYSHOT_OUTPUT_DIR`, including paths through symlinks and junctions.
- **Naming:** Product renders add `-2`, `-3`, etc. to generated names on conflict. Choose separate paths for scenes and images. Explicit names stay as supplied.
- **Overwriting:** Existing files are protected by default. `overwrite: true` can replace a separate output, never an input scene, model, material, environment or linked alias. Preview and sync always require new files.
- **Queue:** Tasks run sequentially within each server instance. Separate instances have independent queues.
- **Long renders:** The client may time out before KeyShot. Check the output folder before retrying, then run missing views in smaller batches. Each image is written to a temporary file and checked before it replaces an output.
- **Confidential projects:** KeyShot MCP itself does not upload files. Review [what your client shares](SECURITY.md) before sending a preview to an Agent.

### Questions and Support

**How do I use my latest KeyShot edits?** Save the scene, then ask your Agent to
sync a copy. KeyShot MCP reads saved files in the background rather than controlling
the open window. A live script blocked the interface during testing.
[Why use saved scenes?](docs/GUI-LIMITATIONS.md)

**Which MCP clients are supported?** The local stdio server supports
`2026-07-28` and `2025-11-25`. Remote ChatGPT Events are outside this release.
[Compatibility notes](docs/UPGRADING.md)

**What if a render fails?** Check `keyshot_status` and its suggestions, verify
the camera and material names, then retry with a small preview.

- Installation and usage: [Discussions](https://github.com/truman-t3/keyshot-mcp/discussions).
- Reproducible errors: [Bug report](https://github.com/truman-t3/keyshot-mcp/issues/new?template=bug-report.yml).
- Workflow requests: [Feature request](https://github.com/truman-t3/keyshot-mcp/issues/new?template=feature-request.yml).
- Vulnerabilities: [Private reporting](https://github.com/truman-t3/keyshot-mcp/security/advisories/new).

[Before sharing logs](SUPPORT.md), remove credentials and license details. Keep
private scenes, client models and confidential renders out of public reports.

### Development and Roadmap

[Contributing](CONTRIBUTING.md) covers setup and CI (Windows and Ubuntu, Node.js 20 and 24).
For local KeyShot checks, run `npm run smoke:keyshot` with the bundled test cube or
`pnpm run smoke:keyshot:acceptance` for the [MCP workflow test](docs/INTERNAL-ACCEPTANCE.md).

Next: test additional KeyShot versions and macOS, and expand lens controls as
headless APIs become available.

### License and Independence

Code is [MIT-licensed](LICENSE). Third-party demo assets retain their own licenses.
KeyShot is a trademark of KeyShot ApS and/or KeyShot Inc. This independent community
project is not affiliated with, endorsed by or sponsored by KeyShot. Install and
license KeyShot separately; do not redistribute its proprietary software or assets.
Community conduct is covered by [Code of Conduct](CODE_OF_CONDUCT.md).

---

## 中文

### 核心特点

- **产品出图：** 导入模型，设置材质、相机和光照，保存场景副本并渲染。
- **预览效果：** 让 Agent 返回 PNG，对比材质或调整构图。
- **同步场景：** 在 KeyShot 中保存后，让 Agent 同步最新的 `.bip`，在副本上继续工作。
- **批量渲染：** 选择部分或全部已保存的相机，也可以将多个场景加入队列。

### 快速开始

准备好 Node.js 20+、支持 MCP 的客户端，以及本机已授权、支持后台脚本（headless）的 KeyShot。
实测环境为 **Windows 11 + KeyShot Studio 2025（14.1）**。详见[实测范围](docs/INTERNAL-ACCEPTANCE.md)。

> **1.1.0 尚未发布。** 体验 28 个工具请使用源码构建。以下 npm 命令在发布后使用。

[Stable npm / 当前正式版](https://www.npmjs.com/package/keyshot-mcp) ·
[更新记录](CHANGELOG.md) · [升级说明](docs/UPGRADING.md)

#### 把安装交给 Agent

把下面这段话发给能配置 MCP 客户端的 Agent：

```text
请用 npx -y keyshot-mcp@1.1.0 在我的 MCP 客户端中安装 KeyShot MCP。
找到本机 keyshot_headless.exe，把完整路径填入 KEYSHOT_HEADLESS_EXE。
保留默认输出目录“文档/KeyShot MCP Outputs”，关闭外部输出。
重新加载客户端，运行 keyshot_status。若有检查未通过，告诉我怎么修复。
不要索取或上传许可证密钥，不要上传或发布我的场景或渲染文件。
向模型服务发送保密场景信息或预览图前，请先征得我的同意。
```

#### 手动配置

按客户端要求调整下面的 `mcpServers` 示例，将可执行文件路径换成本机实际路径。

```json
{
  "mcpServers": {
    "keyshot": {
      "command": "npx",
      "args": ["-y", "keyshot-mcp@1.1.0"],
      "env": {
        "KEYSHOT_HEADLESS_EXE": "C:/Program Files/KeyShot Studio/bin/keyshot_headless.exe"
      }
    }
  }
}
```

重新加载客户端，运行 `keyshot_status`。看到 `ready: true` 即可开始。
若检查未通过，按返回的建议排查程序路径、输出目录权限、桥接脚本、预设或 KeyShot 启动问题。

<details>
<summary>全局 npm 安装或源码运行</summary>

**全局安装：** 运行 `npm install -g keyshot-mcp@1.1.0`，将客户端命令从 `npx` 改为
`keyshot-mcp`，清空参数，保留环境变量。

**源码运行：**

```bash
git clone https://github.com/truman-t3/keyshot-mcp.git
cd keyshot-mcp
pnpm install --frozen-lockfile
pnpm run build
```

客户端命令填 `node`，参数填 `dist/index.js` 的绝对路径。
源码可能比 npm 版本更新。参见[客户端配置示例](examples)。

</details>

### 常用工作流

#### 先预览，再正式出图

```text
给我看 C:\projects\speaker.bip 的预览，指出构图和材质可以改进的地方。
等我确认后再修改和出图。
```

预览和成图用相同的宽高比。比如要出 `1440x1080` 的图，可以先用 `640x480` 预览。
已有场景的相机不会自动重新取景，改成 `1920x1080` 等更宽的画幅后，建议再看一次预览。

**看不到预览图？** 先展开工具详情。若 `imageEmbedded: true` 但客户端仍未显示图片，
说明 `keyshot_preview_render` 已返回 PNG。临时预览会在读取后删除。
让 Agent 重新生成预览并将 `outputPath` 设为 `speaker-preview.png`，即可到输出目录打开图片。

#### 一句话完成产品渲染

```text
导入 C:\models\speaker.obj，居中贴地，使用 Isometric 等轴测视角。
保存场景副本，按标准质量渲染一张 PNG。
```

`keyshot_product_render` 可以从模型或已保存的场景出图。导入新模型时，标准视角按全部几何体和
输出宽高比自动取景，四周留出 10% 的空间。使用基础场景、指定相机距离或绝对坐标时，
会跳过自动取景。打开已有场景时，默认沿用原设置。

#### 只改一个对象的材质

```text
列出材质预设，找到灯具的金属部件。在场景副本中只把这部分换成 Brushed Steel，
保留原来的玻璃材质，给我看预览。
```

遇到同名对象，用 `keyshot_inspect_scene` 返回的 `objectPath` 指定部件。
可以选用预设或本机 KeyShot 材质库中的材质。[材质应用说明](docs/MATERIALS.md)

#### 多机位对比配色

```text
对比外壳原色和哑光深蓝（#2B3A42），玻璃和灯光保持不变。
每种配色各出一张正视图和一张主视角预览。
```

用 `keyshot_cmf_materials` 规划配色，再用 `keyshot_render_variants` 批量出图。
每套方案都从同一份已保存的场景开始，两套配色、两个机位共输出四张图。
更换画幅时，先用 `keyshot_fit_camera` 在副本中重新取景。
[试试灯具的四套配色](examples/lantern-demo/README.md#四套配色两个机位)

结果按配色和机位逐张列出。某套配色缺少预设时，默认继续渲染其他方案。
如希望遇错即停，设置 `continueOnError: false`，后续未执行的机位会标为跳过。

**只想改一个零件？** 对象路径能定位零件，但它的材质可能与其他部件共用。
先查看 `keyshot_get_material` 返回的 `usage.objects`。只改一件时，先给它分配独立材质。
确实要一起改时，核对部件清单后，只在对应的编辑项里设置 `allowSharedMaterial: true`。

#### 从 KeyShot 最近一次保存继续

```text
我刚在 C:\projects\speaker 里保存了场景。请同步最新的 .bip 文件，用副本生成预览。
```

每次保存后，用 `keyshot_sync_saved_scene` 指定文件或项目文件夹。
下次同步时把上次返回的 `fingerprint` 填入 `previousFingerprint`。
若内容未变，工具返回 `changed: false`，跳过复制和渲染。

#### 渲染全部相机

```text
用预览质量渲染 C:\scenes\speaker.bip 中全部已保存相机。
某个相机失败时继续，不要覆盖已有图片。
```

指定相机用 `keyshot_batch_render`；不同场景用 `keyshot_render_queue`。

#### 只整理模型，不渲染

```text
导入 C:\models\speaker.obj，居中贴地，调整相机观察点和环境。
保存场景副本，暂时不要渲染图片。
```

只需要整理好的 `.bip` 时使用 `keyshot_import_model`。

#### 调整镜头与环境

```text
把 Product Hero 相机设为 55 mm 焦距，将当前环境旋转到 45 度，
保存场景副本并给我看预览。
```

使用 `keyshot_set_camera` 和 `keyshot_set_environment` 分别调整相机与环境。
切换环境时，请使用 `keyshot_list_environments` 列出的场景环境名。
如果无法确认切换成功，受影响的机位不会沿用旧环境出图。

**白底图还是透明 PNG？** 用 `backgroundColor: "#FFFFFF"` 指定白底。
需要透明 PNG 时，设置 `transparentBackground: true`；预览和成图都要显示背景时，设为 `false`。
未指定底色或透明选项的原有场景沿用 KeyShot 的设置。
[副本如何记住纯色背景](docs/UPGRADING.md)

### 渲染质量

| 预设       |      分辨率 | 采样 | 常用场景         |
| ---------- | ----------: | ---: | ---------------- |
| `preview`  |   960 × 540 |   16 | 构图、材质检查   |
| `standard` | 1920 × 1080 |   64 | 产品出图默认质量 |
| `final`    | 3840 × 2160 |  256 | 高清输出         |

可用 `width`、`height`、`samples` 分别调整宽、高和采样数。
按时间渲染时，用 `maxTimeSeconds` 代替 `samples`。
`keyshot_product_render` 默认使用 `standard`，其他渲染工具保留各自的默认值。

设置镜头时，视野角 `fieldOfView` 和焦距 `focalLength` 二选一。
指定相机位置 `position` 时，同时提供观察点 `lookAt`。

### 工具参考

按任务浏览 [28 个工具](#tool-reference)，或查阅[完整参数](docs/TOOLS.md)。
常用入口是 `keyshot_status`、`keyshot_inspect_scene`、`keyshot_preview_render`、
`keyshot_sync_saved_scene` 和 `keyshot_product_render`。

可用产品渲染和 CMF 提示词规划出图、对比配色。工作流 Resource 和 [Agent Skill](skills/keyshot-mcp/SKILL.md)
为 Agent 提供安装和工具选择指引。

### 相机与材质预设

内置七个相机视角：**Front、Back、Left、Right、Top、Bottom 和 Isometric**。
自定义相机 JSON 可填写 `standardView`，或绝对坐标 `position`、`lookAt` 与可选 `up`；
支持对象和数组格式，参见[预设文件](presets)。

材质预设引用本机 KeyShot 材质库中的名称或材质文件。
通过 `KEYSHOT_CAMERA_PRESETS` 和 `KEYSHOT_MATERIAL_PRESETS` 指定自定义 JSON 文件。
服务只读取预设，不自动修改文件。[材质设置与排错](docs/MATERIALS.md)

### 配置与安全

| 环境变量                         | 默认值                                     | 用途                                 |
| -------------------------------- | ------------------------------------------ | ------------------------------------ |
| `KEYSHOT_HEADLESS_EXE`           | Windows：`keyshot_headless.exe`            | 实际可执行文件路径，或 `PATH` 中命令 |
| `KEYSHOT_OUTPUT_DIR`             | `<用户目录>/Documents/KeyShot MCP Outputs` | 允许的输出根目录                     |
| `KEYSHOT_ALLOW_EXTERNAL_OUTPUTS` | `false`                                    | 显式允许可信的外部输出位置           |
| `KEYSHOT_TIMEOUT_MS`             | `600000`                                   | 单次进程超时，单位毫秒               |
| `KEYSHOT_CAMERA_PRESETS`         | 内置 JSON                                  | 自定义相机预设                       |
| `KEYSHOT_MATERIAL_PRESETS`       | 内置 JSON                                  | 自定义材质引用                       |
| `KEYSHOT_LICENSE_ARGS`           | 空                                         | 可选启动参数，诊断不回显内容         |

- **文件位置：** 输入可来自可信的本地路径。默认只在 `KEYSHOT_OUTPUT_DIR` 内写入，软链接和目录联接也受此限制。
- **文件命名：** 产品出图自动命名时，重名会加上 `-2`、`-3` 等编号。手动指定的名称保持不变。场景和图片请使用不同路径。
- **覆盖保护：** 默认保留已有文件。`overwrite: true` 只可替换独立的输出文件，输入的场景、模型、材质、环境及其链接始终受保护。预览和保存同步只写新文件。
- **任务排队：** 同一服务实例按顺序执行任务，多个独立 MCP 服务进程各自排队。
- **长时间渲染：** 客户端可能先于 KeyShot 超时。重试前先检查输出目录，把缺少的机位分批补齐。每张图先写到临时文件，检查通过后才替换目标文件。
- **保密项目：** KeyShot MCP 本身不主动上传文件。让 Agent 查看预览前，请先核对[客户端的数据流向与隐私设置](SECURITY.md)。

### 常见问题与支持

**如何让 Agent 看到我刚做的修改？** 先在 KeyShot 中保存，再让 Agent 同步副本。
KeyShot MCP 在后台读取已保存的文件，不直接控制当前窗口。
实验脚本持续占用 Script Runner 时会阻碍窗口操作。[为什么使用已保存的场景？](docs/GUI-LIMITATIONS.md)

**支持哪些 MCP 客户端？** 本地 stdio 服务支持 `2026-07-28` 和 `2025-11-25` 两个协议版本。
远程 ChatGPT Events 尚未发布。[兼容性说明](docs/UPGRADING.md)

**渲染失败怎么办？** 运行 `keyshot_status` 查看修复建议，核对相机和材质名称，再试一次小尺寸预览。

- 使用与安装：[Discussions](https://github.com/truman-t3/keyshot-mcp/discussions)。
- 可复现错误：[Bug 报告](https://github.com/truman-t3/keyshot-mcp/issues/new?template=bug-report.yml)。
- 工作流建议：[功能建议](https://github.com/truman-t3/keyshot-mcp/issues/new?template=feature-request.yml)。
- 安全漏洞：[私密报告](https://github.com/truman-t3/keyshot-mcp/security/advisories/new)。

分享日志前请阅读 [SUPPORT.md](SUPPORT.md)，不要公开客户模型、私有场景、凭据、许可证或保密渲染图。

### 开发与路线图

[贡献指南](CONTRIBUTING.md)介绍了开发环境和 CI 检查（Windows、Ubuntu，Node.js 20 和 24）。
在本机运行 `npm run smoke:keyshot` 可用自带的立方体测试 KeyShot。
运行 `pnpm run smoke:keyshot:acceptance` 可验证[常用 MCP 工作流](docs/INTERNAL-ACCEPTANCE.md)。

后续计划：在更多 KeyShot 版本和 macOS 上实测，并在后台脚本 API 支持时增加镜头控制选项。

### 许可与非官方说明

代码采用 [MIT License](LICENSE)，第三方演示资产保留自己的许可。KeyShot 是
KeyShot ApS 和/或 KeyShot Inc. 的商标。本项目是独立开源社区项目，与官方无隶属、
认可或赞助关系。用户需单独安装并合法授权 KeyShot，不重新分发其专有软件或素材。
社区协作遵循[行为准则](CODE_OF_CONDUCT.md)。
