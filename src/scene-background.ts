import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// KeyShot 14.1 saves the color in the BIP but not the output alpha option.
// Never infer opacity from RGB: transparent scenes also have a background color.
async function markerPath(root: string, scene: string, create: boolean) {
  const dir = path.join(await fs.realpath(root), ".keyshot-mcp-background");
  if (create) {
    try {
      await fs.mkdir(dir, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  if (
    !(await fs.lstat(dir)).isDirectory() ||
    (await fs.realpath(dir)) !== dir
  ) {
    throw new Error("Background marker directory must not be a link.");
  }
  const stat = await fs.stat(scene, { bigint: true });
  const key = [
    await fs.realpath(scene),
    stat.dev,
    stat.ino,
    stat.size,
    stat.mtimeNs,
    stat.ctimeNs,
  ].join("\0");
  return path.join(dir, createHash("sha256").update(key).digest("hex"));
}

export async function hasSolidBackground(root: string, scene: string) {
  try {
    const marker = await fs.lstat(await markerPath(root, scene, false));
    return marker.isFile() && marker.size === 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function rememberSolidBackground(
  root: string,
  scene: string,
  warnings: string[],
) {
  try {
    const marker = await markerPath(root, scene, true);
    await fs.writeFile(marker, "", { flag: "wx", mode: 0o600 });
  } catch {
    warnings.push(
      "Could not remember the solid background. Use transparentBackground=false when reopening. / 未能记录纯色背景，重新打开时请指定 transparentBackground=false。",
    );
  }
}
