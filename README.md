# Kerno — Launcher de Reemplazo de Escritorio y Optimizador para Windows 11

**Kerno** es un launcher minimalista y suite de optimización nativa para laptops con **Windows 11**, construido con **Tauri v2 (Rust + React + TypeScript + Tailwind CSS)** y estética **Fluent / Mica oscuro**.

---

## Características principales

### 1. Modo Launcher (Reemplazo temporal seguro de `explorer.exe`)
- **Suspensión limpia de `explorer.exe`:** usa el cierre suave oficial (`WM_USER + 436` sobre `Shell_TrayWnd`), por lo que Winlogon no reinicia el escritorio en bucle y `AutoRestartShell` nunca queda corrupto.
- **Huella ultra-baja (~5 MB RAM):** al abrir una app o juego en Modo Launcher, Kerno destruye su ventana WebView2 y deja activo únicamente el proceso vigilante en Rust. Al cerrarse la app, el launcher reaparece automáticamente.
- **Multitarea y controles integrados:** barra superior con reloj, batería (AC/DC), Wi-Fi, volumen (Core Audio), brillo de laptop (WMI), cambiador de ventanas abiertas (`EnumWindows`) y menú de energía (Volver a Windows, Suspender, Reiniciar, Apagar).
- **Arranque directo seguro:** Tarea Programada opcional (`KernoStartupShell`) con **bypass manteniendo `Shift`** al iniciar sesión.
- **Red de seguridad garantizada:**
  - `Ctrl + Shift + Space`: despierta Kerno en cualquier momento mientras usas otra app.
  - `Ctrl + Alt + Shift + E`: atajo de emergencia que restaura `explorer.exe` y cualquier servicio pausado al instante.
  - Panic hook / guard en Rust: si Kerno se cierra inesperadamente, relanza `explorer.exe` automáticamente.
  - Rescate CLI: `kerno.exe --restore-explorer` o `scripts/restore-explorer.ps1`.

### 2. Catálogo de Aplicaciones y Perfiles por App
- Auto-escaneo de **Menú Inicio**, **Steam**, **Epic Games**, **Xbox / UWP** y **GOG**, más alta manual de `.exe`/`.lnk`.
- Favoritos, búsqueda instantánea (atajo `/`) y perfil por aplicación: limpiar RAM antes de abrir, sobrescritura temporal de energía (`Turbo` / `Equilibrado` / `Eco`), pausa de servicios opcionales y descarga de WebView2.

### 3. Optimizador de RAM (Agresivo, Seguro y Reversible)
- Recorte de Working Sets (`EmptyWorkingSet`) omitiendo procesos críticos del sistema + purga de **Standby List** (`NtSetSystemInformation` con `SeProfileSingleProcessPrivilege`).
- Gestor de inicio de Windows no destructivo (usa las claves nativas `StartupApproved\Run`).
- Pausa temporal reversible de servicios opcionales (`SysMain`, `Spooler`, `WSearch`, Xbox, telemetría, updaters) con respaldo JSON y restauración en 1 clic.

### 4. Optimizador de Almacenamiento
- **Limpiador con vista previa + Limpieza Rápida en 1 clic:** temporales de usuario y Windows, cachés de navegadores (solo caché; nunca cookies, sesiones ni contraseñas), shader cache (DirectX/NVIDIA/AMD/Intel), Discord/Steam/npm/pip, volcados de error y Papelera.
- **Limpieza de sistema Windows:** caché de Windows Update (`SoftwareDistribution\Download`), Optimización de entrega, WinSxS vía DISM (`/StartComponentCleanup`) y `Windows.old`, con opción de crear **Punto de Restauración** previo.
- **Analizador visual de espacio:** recorrido paralelo multinúcleo con navegación por carpetas y lista de archivos más grandes.
- **Buscador de duplicados (SHA-256 en 3 fases):** limitado a carpetas de usuario elegidas, protege al menos 1 copia por grupo y envía a la Papelera por defecto.

### 5. Energía y Control Térmico Mixto (Enchufada vs Batería)
- Cambio automático cada 3 segundos al enchufar o desenchufar el cargador.
- Perfiles editables para **AC** y **Batería**: Plan de Windows, límite máximo de CPU (`PROCTHROTTLEMAX`) y control de **Turbo Boost** (`PERFBOOSTMODE`) para bajar temperatura y ruido en batería.

### 6. Permisos y Respaldos
- **Elevación silenciosa segura:** instalación en 1 clic de la Tarea Programada `KernoElevated` (`HighestAvailable`) para evitar ventanas UAC repetitivas.
- **Snapshots locales JSON** en `%APPDATA%\Kerno\snapshots` con restauración en 1 clic.
- **Punto de Restauración de Windows** integrado (`Checkpoint-Computer`).

---

## Cómo compilar e instalar en Windows 11

### Opción A — GitHub Actions (Automático en la nube)
1. Sube este proyecto a un repositorio de GitHub.
2. El workflow `.github/workflows/build-windows.yml` compilará automáticamente en `windows-latest` los instaladores `.exe` (NSIS) y `.msi` y los publicará en la pestaña **Actions → Artifacts** (y en **Releases** al crear un tag `v1.0.0`).

### Opción B — Compilación local en tu laptop Windows 11
Requisitos: [Node.js 22+](https://nodejs.org/), [Rust (`rustup`)](https://rustup.rs/) y **Visual Studio Build Tools** (carga de trabajo *Desarrollo para el escritorio con C++*).

```powershell
# Compilar instaladores .exe (NSIS) y .msi:
.\scripts\build-windows.ps1

# O ejecutar en modo desarrollo:
.\scripts\dev-windows.ps1
```

### Previsualización en Modo Simulación (cualquier SO)
```bash
npm install
npm run dev
```
Al abrir `http://127.0.0.1:1420` en un navegador, Kerno activa automáticamente el **Modo Simulación interactivo** para probar toda la interfaz, purga de RAM, limpieza de espacio, analizador, duplicados, cambio AC/Batería y Modo Launcher.
