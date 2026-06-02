# Guía OpenWork local — La Fabril (PoC-FR-001)

Documento consolidado: arquitectura, arranque en localhost sin depender de openworklabs.com, desktop en Windows, análisis de datos de auditoría y limitaciones.

**Repositorio:** fork/local con stack Docker + ajustes Electron para desarrollo en Windows.

---

## 1. Qué es OpenWork

OpenWork es una superficie de control open source para trabajo con agentes (alternativa a Claude Cowork/Codex), construida sobre **OpenCode**.

| Capa | Ubicación | Rol |
|------|-----------|-----|
| UI desktop | `apps/app` + `apps/desktop` (Electron) | Chat, sesiones, permisos, artefactos |
| Orquestación | `apps/orchestrator` (`openwork start`) | opencode + openwork-server + router |
| Servidor | `apps/server` | API workspaces, skills, MCP, proxy OpenCode |
| Cloud (opcional) | `ee/` den-api, den-web, landing | Org, billing, workers |
| Conectores | opencode-router | Slack/Telegram |

**Modos:** Host (todo local en tu PC) vs Client (conectar a servidor remoto).

---

## 2. Stack local sin terceros (openworklabs.com)

Este fork permite correr **todo en localhost** sin llamar a producción de OpenWork Labs.

### 2.1 Arranque rápido (Docker)

Desde la raíz del repo:

```powershell
cd D:\Dropbox\EDUCASTLE\OPENWORK\openwork
pnpm install
pnpm dev:local-docker
```

Equivalente: `pnpm dev:den-docker` → ejecuta `scripts/den-docker-up.mjs`.

| Servicio | URL típica | Sustituye |
|----------|------------|-----------|
| Landing | http://localhost:3000 | openworklabs.com |
| Den Web | http://localhost:3005 | app.openworklabs.com |
| Den API | http://localhost:8788 | API cloud |
| Worker proxy | http://localhost:8789 | — |
| MySQL | 127.0.0.1:3307 (puerto puede variar) | BD cloud |

El script imprime puertos y credenciales al final. Proyecto Compose: `packaging/docker/docker-compose.den-dev.yml`.

**Parar:**

```powershell
docker compose -p openwork-den-dev-<id> -f packaging/docker/docker-compose.den-dev.yml down
```

### 2.2 Variables clave

- `OPENWORK_DEV_MODE=1` — URLs locales, sin PostHog, auth relajada en dev
- `OPENWORK_LANDING_URL`, `OPENWORK_CLOUD_URL` — orígenes del navegador
- `PROVISIONER_MODE=stub` — workers simulados, sin cloud real

Ver `packaging/docker/README.md` para la lista completa.

### 2.3 Usuarios de prueba (Den local)

**Demo org** (seed):

```powershell
$env:DATABASE_URL='mysql://root:password@127.0.0.1:3307/openwork_den'
$env:OPENWORK_DEV_MODE='1'
$env:BETTER_AUTH_URL='http://localhost:3005'
pnpm --filter @openwork/email build
pnpm --filter @openwork-ee/den-api exec tsx scripts/seed-demo-org.ts
```

- Email: `alex@acme.test`
- Password: `OpenWorkDemo123!`

**Admin local** (`ee/apps/den-api/scripts/create-local-user.ts`):

```powershell
$env:DATABASE_URL='mysql://root:password@127.0.0.1:3307/openwork_den'
$env:OPENWORK_DEV_MODE='1'
$env:DEN_DB_ENCRYPTION_KEY='dev-den-db-encryption-key-please-change-1234567890'
$env:BETTER_AUTH_SECRET='local-dev-secret-not-for-production-use!!'
$env:BETTER_AUTH_URL='http://localhost:3005'
$env:USER_EMAIL='admin1@local.test'
$env:USER_PASSWORD='admin1'
pnpm --filter @openwork-ee/den-api exec tsx scripts/create-local-user.ts
```

Login Den Web: http://localhost:3005

---

## 3. Tres interfaces (no confundir)

| Interfaz | Dónde | Para qué | ¿Elegir carpeta de datos? |
|----------|-------|----------|---------------------------|
| **OpenWork Desktop** | Ventana Electron | Agente + archivos | **Sí** — Select folder |
| **Den Web** | http://localhost:3005 | Cuenta, org, billing | No |
| **Landing** | http://localhost:3000 | Marketing | No |

El análisis de Excel/CSV de auditoría se hace en **Desktop**, no en Den Web.

---

## 4. Desktop en Windows

### 4.1 Requisitos

| Herramienta | Uso |
|-------------|-----|
| Node.js + pnpm | Repo |
| Visual Studio Build Tools (C++) | Módulos nativos |
| **Bun** | Compilar sidecars (`prepare-sidecar.mjs`) |
| **OpenCode** | Motor del agente |
| Electron | Shell desktop (no Tauri) |

> **Nota:** `pnpm dev:windows` usa **Electron** (`electron-dev.mjs`). La carpeta `src-tauri/` ya no existe; no instales Tauri salvo que quieras experimentar.

### 4.2 Instalar Bun

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm bun.sh/install.ps1 | iex"
```

Agregar al PATH de usuario:

```powershell
$bun = "$env:USERPROFILE\.bun\bin"
$current = [Environment]::GetEnvironmentVariable("Path", "User")
if ($current -notlike "*$bun*") {
  [Environment]::SetEnvironmentVariable("Path", "$bun;$current", "User")
}
```

Cerrar y abrir PowerShell. Verificar: `bun --version`

### 4.3 PATH recomendado (PowerShell)

```powershell
$cargo = "$env:USERPROFILE\.cargo\bin"
$bun   = "$env:USERPROFILE\.bun\bin"
$npm   = "$env:USERPROFILE\AppData\Roaming\npm"
$current = [Environment]::GetEnvironmentVariable("Path", "User")
$add = @($cargo, $bun, $npm) | Where-Object { $current -notlike "*$_*" }
if ($add.Count -gt 0) {
  [Environment]::SetEnvironmentVariable("Path", ($add -join ";") + ";" + $current, "User")
}
```

### 4.4 OpenCode

https://opencode.ai/install — verificar: `opencode --version`

### 4.5 Arrancar la app

```powershell
cd D:\Dropbox\EDUCASTLE\OPENWORK\openwork
pnpm dev:windows
```

Alternativa equivalente:

```powershell
$env:OPENWORK_DEV_MODE="1"
pnpm --filter @openwork/desktop dev:electron
```

### 4.6 Errores frecuentes

| Error | Causa | Solución |
|-------|-------|----------|
| `tauri` not found | Script antiguo | Usar `dev-windows` actualizado (Electron) |
| `src-tauri/tauri.dev.conf.json` | Idem | Idem |
| `bun` not found | Bun no en PATH | Instalar Bun + reiniciar terminal |
| `opencode` not found | CLI no instalado | Instalar OpenCode |

`dev-windows.mjs` añade `.bun\bin`, `.cargo\bin` y npm global al PATH del proceso hijo.

### 4.7 Elegir workspace (carpeta de datos)

1. Ventana OpenWork → **Get started**
2. **Create workspace** → **Local**
3. **Select folder** → carpeta con tus archivos

**Caso La Fabril:**

```
D:\Dropbox\EDUCASTLE\LAFABRILDATA\upload\Auditoria\Caso 1
```

4. Nueva sesión → pegar el prompt de análisis (sección 6).

---

## 5. Análisis XLS y dashboards

### 5.1 Qué sí hace OpenWork

| Capacidad | Cómo |
|-----------|------|
| Ver `.xls`, `.xlsx`, `.csv` | Panel de artefactos |
| Analizar datos | Agente + Python (pandas, etc.) en el workspace |
| Entregables | Excel, CSV, MD, PDF, HTML en subcarpeta `salida/` |

### 5.2 Qué no es por defecto

- No es Power BI / Tableau integrado.
- No hay botón fijo «Importar XLS → Dashboard».
- Dashboards interactivos hay que **pedirlos al agente** (HTML + Chart.js, Excel con gráficos, etc.).

### 5.3 Referencia PoC-FR-001

**Caso:** Apropiación indebida de inventario (materiales indirectos).

**PDF modelo:** `Analisis_Preliminar_PoC_FR001_LaFabril ver 29 may 2026.pdf`

**Entregable esperado:**

- PDF/MD resumen ejecutivo
- `Hallazgos_Preliminares_PoC_FR001_LaFabril.xlsx` (varias hojas)

**Cuatro análisis:**

1. Conteo físico (IKPF + ISEG + maestro materiales)
2. Three-way match OC ↔ recepción (Compras + Movimientos)
3. Aprobación retroactiva y concentración (Solped + empleados)
4. Calidad de datos (todos + diccionario)

### 5.4 Archivos en Caso 1

| Archivo | Uso |
|---------|-----|
| `info.txt` | Reglas y separadores |
| `Solped 2024-2025.csv` / `.xlsx` | Pipe `\|` en CSV |
| `Materiales Indirectos.csv` | Tab |
| `Proveedores.csv` | Tab |
| `Compras Materiales Indirectos 2024 2025.xlsx` | OC |
| `MovimientosInventario_IND.csv` | Mov. 101, etc. |
| `IKPF Cabecera…xlsx`, `ISEG…csv` | Inventario físico |
| `BSIK` / `BSAK` | CxP (cabeceras SAP; saltar líneas meta) |
| `Empleados Fabril.xlsx`, `USR02…xlsx` | Cruces personas |
| `DICCIONARIO DE DATOS.xlsx` | Metadatos |

---

## 6. Prompt listo para sesión Desktop

```
Lee primero:
- info.txt
- Analisis_Preliminar_PoC_FR001_LaFabril ver 29 may 2026.pdf
- DICCIONARIO DE DATOS.xlsx

Objetivo: Reproducir PoC-FR-001 y generar en salida/:
1) Hallazgos_Preliminares_PoC_FR001_LaFabril.xlsx (hojas alineadas al PDF)
2) Analisis_Preliminar_PoC_FR001_LaFabril.md (mismo outline que el PDF)
3) Opcional: dashboard HTML en salida/dashboard/

Reglas: carácter PRELIMINAR (no afirmar fraude); valorizar con precio_estandar/precio_variable;
respetar separadores de info.txt; BSIK/BSAK: saltar cabeceras SAP.

Análisis: (A1) conteo físico, (A2) three-way OC-recepción, (A3) solped/aprobaciones,
(A4) calidad datos (~17 hallazgos). Tabla resumen Análisis|Volumen|Hallazgo como p.2 del PDF.

Usa Python (pandas, openpyxl). No inventes cifras.
```

---

## 7. Cambios en este fork (localhost)

- `scripts/den-docker-up.mjs` — Docker Den + landing local (cross-platform)
- `packaging/docker/Dockerfile.landing`, `docker-compose.den-dev.yml`
- URLs locales: `ee/apps/*/openwork-urls.ts`, `apps/app/lib/den.ts`, `desktop/electron/main.mjs`
- `ee/apps/den-api` — redirect `/`, `OPENWORK_LANDING_URL`, dev auth
- `ee/apps/den-api/scripts/create-local-user.ts`
- `apps/desktop/scripts/dev-windows.mjs` — **Electron** (no Tauri) + PATH Bun/Cargo/npm
- `packages/email` — fix tipos para build landing en Docker

---

## 8. Publicar en GitLab

Ver `scripts/gitlab-create-and-push.ps1` y sección siguiente en el README del script.

**Proyecto sugerido:** `openwork-local-lafabril` (privado)

---

## 9. Comandos útiles

```powershell
# Stack cloud local
pnpm dev:local-docker

# Desktop
pnpm dev:windows

# Solo UI web (sin elegir carpeta local)
pnpm dev:ui

# Orchestrator CLI (sin ventana)
npm install -g openwork-orchestrator
openwork start --workspace "D:\...\Caso 1" --approval auto
```

---

*Última actualización: mayo 2026 — entorno La Fabril / Educastle.*
