import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const composeFile = path.join(rootDir, "packaging", "docker", "docker-compose.den-dev.yml");
const runtimeDir = path.join(rootDir, "tmp", "docker-den-dev");

function pickPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function randomHex(bytes) {
  return randomBytes(bytes).toString("hex");
}

function detectLanIpv4() {
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (!entry || entry.internal || entry.family !== "IPv4") continue;
      if (entry.address.startsWith("127.")) continue;
      return entry.address;
    }
  }
  return "";
}

function detectPublicHost() {
  if (process.env.DEN_PUBLIC_HOST?.trim()) {
    return process.env.DEN_PUBLIC_HOST.trim();
  }
  const lan = detectLanIpv4();
  if (lan) return lan;
  const host = os.hostname().split(".")[0]?.trim();
  return host || "localhost";
}

function appendOrigin(origins, value) {
  if (!value) return origins;
  const list = origins ? origins.split(",") : [];
  if (!list.includes(value)) {
    list.push(value);
  }
  return list.join(",");
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      stdio: "inherit",
      shell: process.platform === "win32",
      ...options,
    });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? 1}`));
    });
  });
}

async function pickDistinctPort(used) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const port = await pickPort();
    if (!used.has(port)) {
      used.add(port);
      return port;
    }
  }
  throw new Error("Could not find a free port");
}

async function main() {
  try {
    await run("docker", ["version"]);
  } catch {
    throw new Error("docker is required on PATH (install Docker Desktop and ensure it is running)");
  }

  const devId = randomUUID().slice(0, 8);
  const project = `openwork-den-dev-${devId}`;
  const usedPorts = new Set();

  const denApiPort = Number(process.env.DEN_API_PORT?.trim() || (await pickDistinctPort(usedPorts)));
  usedPorts.add(denApiPort);
  const denWebPort = Number(process.env.DEN_WEB_PORT?.trim() || (await pickDistinctPort(usedPorts)));
  usedPorts.add(denWebPort);
  const denLandingPort = Number(process.env.DEN_LANDING_PORT?.trim() || (await pickDistinctPort(usedPorts)));
  usedPorts.add(denLandingPort);
  const workerProxyPort = Number(process.env.DEN_WORKER_PROXY_PORT?.trim() || (await pickDistinctPort(usedPorts)));
  usedPorts.add(workerProxyPort);
  const mysqlPort = Number(process.env.DEN_MYSQL_PORT?.trim() || (await pickDistinctPort(usedPorts)));
  usedPorts.add(mysqlPort);

  const publicHost = detectPublicHost();
  const lanIpv4 = detectLanIpv4();
  const betterAuthSecret = process.env.DEN_BETTER_AUTH_SECRET?.trim() || randomHex(32);
  const dbEncryptionKey =
    process.env.DEN_DB_ENCRYPTION_KEY?.trim() ||
    "dev-den-db-encryption-key-please-change-1234567890";
  const betterAuthUrl = process.env.DEN_BETTER_AUTH_URL?.trim() || `http://${publicHost}:${denWebPort}`;
  const landingUrl = process.env.OPENWORK_LANDING_URL?.trim() || `http://localhost:${denLandingPort}`;
  const cloudUrl = process.env.OPENWORK_CLOUD_URL?.trim() || `http://localhost:${denWebPort}`;
  const provisionerMode = process.env.DEN_PROVISIONER_MODE?.trim() || "stub";
  const workerUrlTemplate = process.env.DEN_WORKER_URL_TEMPLATE?.trim() || "https://workers.local/{workerId}";
  const workerProxyPublicUrl = process.env.DEN_DAYTONA_WORKER_PROXY_BASE_URL?.trim() || `http://${publicHost}:${workerProxyPort}`;

  let corsOrigins =
    process.env.DEN_CORS_ORIGINS?.trim() ||
    [
      `http://localhost:${denWebPort}`,
      `http://127.0.0.1:${denWebPort}`,
      `http://0.0.0.0:${denWebPort}`,
      `http://localhost:${denLandingPort}`,
      `http://127.0.0.1:${denLandingPort}`,
      `http://localhost:${denApiPort}`,
      `http://127.0.0.1:${denApiPort}`,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ].join(",");

  corsOrigins = appendOrigin(corsOrigins, `http://${publicHost}:${denWebPort}`);
  corsOrigins = appendOrigin(corsOrigins, `http://${publicHost}:${denLandingPort}`);
  corsOrigins = appendOrigin(corsOrigins, `http://${publicHost}:${denApiPort}`);
  corsOrigins = appendOrigin(corsOrigins, `http://${publicHost}:${workerProxyPort}`);
  if (lanIpv4) {
    corsOrigins = appendOrigin(corsOrigins, `http://${lanIpv4}:${denWebPort}`);
    corsOrigins = appendOrigin(corsOrigins, `http://${lanIpv4}:${denLandingPort}`);
    corsOrigins = appendOrigin(corsOrigins, `http://${lanIpv4}:${denApiPort}`);
    corsOrigins = appendOrigin(corsOrigins, `http://${lanIpv4}:${workerProxyPort}`);
  }

  const trustedOrigins = process.env.DEN_BETTER_AUTH_TRUSTED_ORIGINS?.trim() || corsOrigins;

  await mkdir(runtimeDir, { recursive: true });
  const runtimeFile = path.join(rootDir, "tmp", `.den-dev-env-${devId}`);

  const composeEnv = {
    ...process.env,
    DEN_API_PORT: String(denApiPort),
    DEN_WEB_PORT: String(denWebPort),
    DEN_LANDING_PORT: String(denLandingPort),
    DEN_WORKER_PROXY_PORT: String(workerProxyPort),
    DEN_MYSQL_PORT: String(mysqlPort),
    DEN_BETTER_AUTH_SECRET: betterAuthSecret,
    DEN_DB_ENCRYPTION_KEY: dbEncryptionKey,
    DEN_BETTER_AUTH_URL: betterAuthUrl,
    DEN_CORS_ORIGINS: corsOrigins,
    DEN_BETTER_AUTH_TRUSTED_ORIGINS: trustedOrigins,
    DEN_PROVISIONER_MODE: provisionerMode,
    DEN_WORKER_URL_TEMPLATE: workerUrlTemplate,
    DEN_DAYTONA_WORKER_PROXY_BASE_URL: workerProxyPublicUrl,
    OPENWORK_LANDING_URL: landingUrl,
    OPENWORK_CLOUD_URL: cloudUrl,
  };

  console.error(`Starting Docker Compose project: ${project}`);
  console.error(`- DEN_LANDING_PORT=${denLandingPort}`);
  console.error(`- DEN_WEB_PORT=${denWebPort}`);
  console.error(`- DEN_API_PORT=${denApiPort}`);
  console.error(`- DEN_WORKER_PROXY_PORT=${workerProxyPort}`);
  console.error(`- DEN_MYSQL_PORT=${mysqlPort}`);
  console.error(`- OPENWORK_LANDING_URL=${landingUrl}`);
  console.error(`- OPENWORK_CLOUD_URL=${cloudUrl}`);

  try {
    await run("docker", ["compose", "-p", project, "-f", composeFile, "up", "-d", "--build", "--wait"], {
      env: composeEnv,
    });
  } catch (error) {
    console.error("Den Docker stack failed to start. Recent logs:");
    await run("docker", ["compose", "-p", project, "-f", composeFile, "logs", "--tail=200"]).catch(() => {});
    throw error;
  }

  const runtimeBody = [
    `PROJECT=${project}`,
    `DEN_API_PORT=${denApiPort}`,
    `DEN_WEB_PORT=${denWebPort}`,
    `DEN_LANDING_PORT=${denLandingPort}`,
    `DEN_WORKER_PROXY_PORT=${workerProxyPort}`,
    `DEN_MYSQL_PORT=${mysqlPort}`,
    `DEN_API_URL=http://localhost:${denApiPort}`,
    `DEN_WEB_URL=http://localhost:${denWebPort}`,
    `DEN_LANDING_URL=${landingUrl}`,
    `OPENWORK_CLOUD_URL=${cloudUrl}`,
    `DEN_WORKER_PROXY_URL=http://localhost:${workerProxyPort}`,
    `DEN_MYSQL_URL=mysql://root:password@127.0.0.1:${mysqlPort}/openwork_den`,
    `DEN_BETTER_AUTH_URL=${betterAuthUrl}`,
    `DEN_DB_ENCRYPTION_KEY=${dbEncryptionKey}`,
    `COMPOSE_FILE=${composeFile}`,
    `VITE_DEN_BASE_URL=${cloudUrl}`,
    `VITE_DEN_API_BASE_URL=http://localhost:${denApiPort}`,
  ].join("\n");

  await writeFile(runtimeFile, `${runtimeBody}\n`, "utf8");

  console.error("");
  console.error(`Landing (local):       ${landingUrl}`);
  console.error(`Cloud web app (local): http://localhost:${denWebPort}`);
  console.error(`Den API (local):       http://localhost:${denApiPort}`);
  console.error(`Worker proxy:          http://localhost:${workerProxyPort}`);
  console.error(`MySQL:                 mysql://root:password@127.0.0.1:${mysqlPort}/openwork_den`);
  console.error(`Runtime env file:      ${runtimeFile}`);
  console.error("");
  console.error("Seed demo org (optional):");
  console.error(`  set DATABASE_URL=mysql://root:password@127.0.0.1:${mysqlPort}/openwork_den`);
  console.error("  pnpm dev:den:seed-demo");
  console.error("");
  console.error("Stop stack:");
  console.error(`  docker compose -p ${project} -f ${composeFile} down`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
