# Habitech Cronograma Móvil (React Native + Expo)

Aplicación móvil offline-first para llevar a la mano el **Cronograma de Obras** de **Constructora HABITECH SAS**, conectada a la **misma base de datos de Supabase** que la aplicación web (`constructora-habitech`).

## Funcionalidades incluidas

1. **Obras y Cronograma de Fases (`projects.phases`)**
   - Lista de obras con búsqueda, filtros por estado, avance físico global y alertas de fases vencidas.
   - Gestión completa de fases por obra: crear, editar fechas, eliminar, generar fases por defecto (`Obra Gris`, `Obra Blanca`, `Terminados`), marcar completadas con un toque y ajustar `%` de avance rápido (`0%`, `25%`, `50%`, `75%`, `100%`).
   - Recalcula automáticamente `projects.progress` y `projects.status` igual que la versión web.
2. **Diagrama de Gantt Multi-Obra (`projects.phases` y `projects.payment_plan`)**
   - Línea de tiempo interactiva con vista por **Fases** o por **Hitos**, escala **Semanal** o **Mensual**, línea roja de **Hoy** y edición rápida de fechas/estados al tocar una barra.
3. **Bitácora Fotográfica de Obra (`progress_logs`)**
   - Captura de fotos con cámara o galería directamente en obra.
   - Si no hay señal, las fotos se copian en almacenamiento persistente del dispositivo (`expo-file-system`) y se suben automáticamente al bucket `habitech-media` (con fallback Base64) cuando regresa el internet.
4. **Agenda de Citas y Visitas de Obra (`agenda`)**
   - Programación de visitas, comités, entregas y reuniones con filtros, estado completado y accesos directos de llamada y WhatsApp.
5. **Login por Correo + PIN de 4 dígitos (`users`)**
   - Valida contra la misma tabla `users` de Supabase y guarda la sesión y credenciales verificadas localmente para permitir abrir la app incluso sin conexión.

---

## Arquitectura Offline-First y Sincronización

- **Base de datos local (`SQLite` vía `expo-sqlite`):** Mantiene una réplica local de `projects`, `progress_logs`, `agenda_events` y una cola persistente `sync_queue`.
- **Escritura instantánea local:** Toda edición o creación escribe primero en SQLite y se refleja de inmediato en pantalla (sin depender de la señal).
- **Sincronización automática (`@react-native-community/netinfo`):**
  - Al detectar que regresa el internet (o al pulsar la barra superior de estado / deslizar hacia abajo), la app sube primero los cambios pendientes en `sync_queue` y luego descarga la versión más reciente de Supabase.
  - **Actualización quirúrgica de `projects`:** Al subir cambios de `phases` o de un hito, solo actualiza esos campos en Supabase sin sobrescribir `budget_items`, `contacts` ni recibos registrados desde la web.
  - **Protección contra timeouts (`57014`):** Descarga proyectos y bitácora en lotes pequeños y columnas ligeras de cronograma.

---

## Cómo ejecutar el proyecto

### 1. Requisitos previos
- **Node.js LTS (v20 o v22):** Si aún no lo tienes instalado en Windows, puedes instalarlo desde [nodejs.org](https://nodejs.org) o ejecutando en PowerShell:
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```
- App **Expo Go** instalada en tu celular (Android o iOS).

### 2. Instalar dependencias y arrancar
```powershell
cd "c:\Users\duvan\OneDrive\Escritorio\proyectosDEV\habitech-cronograma-mobile"
npm install
npx expo install --fix
npx expo start
```

Escanea el código QR con **Expo Go** (Android) o la Cámara (iOS).

### 3. Probar el modo sin conexión (Offline)
1. Inicia sesión con tu correo y PIN (por ejemplo el administrador configurado en Supabase) con internet activo para descargar la copia local inicial.
2. Activa el **Modo Avión** en el celular:
   - La barra superior cambiará a **"Sin internet · Usando copia local del celular"**.
   - Edita el `%` de una fase, crea una nueva fase, toma una foto en Bitácora o agenda una cita. Verás el contador de cambios pendientes.
3. Desactiva el **Modo Avión**:
   - La app detectará la reconexión automáticamente, subirá la cola a Supabase y actualizará la web de `constructora-habitech` en tiempo real.

### 4. Compilar APK para Android (Opcional con EAS)
```powershell
npm install -g eas-cli
eas login
eas build -p android --profile preview
```
