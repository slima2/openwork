import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const electronSidecarDir = resolve(scriptDir, "../resources/sidecars");
const port = Number.parseInt(process.env.PORT ?? "", 10);
const resolvedPort = Number.isFinite(port) && port > 0 ? port : 5173;
const requestedTarget = process.argv[2] === "x64" ? "x64" : null;
const hostArch = process.arch === "arm64" ? "arm64" : "x64";
const targetArch = requestedTarget ?? hostArch;

const stopStaleSidecars = () => {
  if (process.platform !== "win32") return;

  const targetDir = electronSidecarDir.replace(/\\/g, "\\\\");
  const command = [
    `$targetDir = \"${targetDir}\"`,
    "$names = @('opencode.exe','openwork-server.exe','openwork-orchestrator.exe')",
    "Get-CimInstance Win32_Process | Where-Object {",
    "  $_.ExecutablePath -and $_.ExecutablePath.StartsWith($targetDir, [System.StringComparison]::OrdinalIgnoreCase) -and $names.Contains([System.IO.Path]::GetFileName($_.ExecutablePath))",
    "} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
  ].join("; ");

  spawnSync("powershell.exe", ["-NoProfile", "-Command", command], {
    stdio: "ignore",
  });
};

const loadWindowsBuildEnv = () => {
  if (process.platform !== "win32") return {};

  const vsDevCmd =
    process.env.VSDEVCMD_PATH ||
    "C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\Common7\\Tools\\VsDevCmd.bat";

  if (!existsSync(vsDevCmd)) {
    const vs2019 = "C:\\Program Files (x86)\\Microsoft Visual Studio\\2019\\BuildTools\\Common7\\Tools\\VsDevCmd.bat";
    if (!existsSync(vs2019)) return {};
  }

  const vsDevCmdResolved = existsSync(vsDevCmd)
    ? vsDevCmd
    : "C:\\Program Files (x86)\\Microsoft Visual Studio\\2019\\BuildTools\\Common7\\Tools\\VsDevCmd.bat";

  const command = `\"${vsDevCmdResolved}\" -arch=${targetArch} -host_arch=${hostArch} >nul && set`;
  const result = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", command], {
    encoding: "utf8",
  });

  if (result.status !== 0 || !result.stdout) {
    return {};
  }

  return Object.fromEntries(
    result.stdout
      .split(/\r?\n/)
      .filter((line) => line.includes("="))
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index), line.slice(index + 1)];
      }),
  );
};

const windowsBuildEnv = loadWindowsBuildEnv();
stopStaleSidecars();

const bunBin = resolve(homedir(), ".bun", "bin");
const cargoBin = resolve(homedir(), ".cargo", "bin");
const npmBin = resolve(homedir(), "AppData", "Roaming", "npm");
const pathPrefixes = [bunBin, cargoBin, npmBin].filter((dir) => existsSync(dir));

const env = {
  ...process.env,
  ...windowsBuildEnv,
  OPENWORK_DEV_MODE: process.env.OPENWORK_DEV_MODE || "1",
  OPENWORK_DATA_DIR:
    process.env.OPENWORK_DATA_DIR ||
    `${homedir()}${process.platform === "win32" ? "\\" : "/"}.openwork${process.platform === "win32" ? "\\" : "/"}openwork-orchestrator-dev`,
  OPENWORK_USE_COREPACK_PNPM: "1",
  PORT: String(resolvedPort),
};

const basePath = process.env.Path || process.env.PATH || "";
const mergedPath = [...pathPrefixes, windowsBuildEnv.Path || windowsBuildEnv.PATH || basePath]
  .filter(Boolean)
  .join(";");
if (mergedPath) {
  env.PATH = mergedPath;
  env.Path = mergedPath;
}

// Desktop shell is Electron (see electron-dev.mjs). Tauri src-tauri/ was removed.
const electronDev = resolve(scriptDir, "electron-dev.mjs");
const result = spawnSync(process.execPath, [electronDev], {
  stdio: "inherit",
  env,
});

process.exit(result.status ?? 1);
