using Nexo.ProfileHost.Win32;

namespace Nexo.ProfileHost.Core;

/// <summary>
/// Motor central del Profile Manager Host.
/// Coordina perfiles registrados, correlaciones verificables de ventanas,
/// cambios manuales en modo unificado y recuperación ante fallos.
/// </summary>
public sealed class ProfileCoordinatorEngine
{
    private sealed class RuntimeProfileState
    {
        public required PersistedProfileRecord Record { get; init; }
        public bool IsConnected { get; set; }
        public uint? BrowserPid { get; set; }
        public int TabCount { get; set; }
        public bool HasFocusedWindow { get; set; }
        public List<ChromeWindowDescriptor> LastReportedWindows { get; set; } = [];
        public Dictionary<int, long> WindowBindings { get; set; } = [];
    }

    private readonly object _sync = new();
    private readonly IWindowController _windowController;
    private readonly WindowCorrelator _correlator;
    private readonly LocalStateStore _store;
    private readonly IAutostartManager _autostart;
    private readonly SanitizedLogger _logger;
    private readonly bool _requireAllowlist;

    private PersistedHostConfig _config;
    private readonly Dictionary<string, RuntimeProfileState> _profiles = new(StringComparer.Ordinal);
    private readonly Dictionary<long, SavedWindowPlacement> _hiddenWindows = new();
    private bool _temporaryShowAll;
    private DateTimeOffset? _lastRecoveryAtUtc;

    public event Action<HostStateSnapshot>? StateChanged;

    public ProfileCoordinatorEngine(
        IWindowController windowController,
        LocalStateStore store,
        IAutostartManager autostart,
        SanitizedLogger logger,
        bool requireAllowlist = true)
    {
        _windowController = windowController;
        _correlator = new WindowCorrelator(windowController);
        _store = store;
        _autostart = autostart;
        _logger = logger;
        _requireAllowlist = requireAllowlist;

        _config = _store.LoadConfig();
        foreach (var record in _config.Profiles.OrderBy(p => p.Order))
        {
            _profiles[record.InstallationId] = new RuntimeProfileState
            {
                Record = record,
                IsConnected = false
            };
        }

        // Si quedaron ventanas ocultas de una ejecución anterior interrumpida, recuperarlas de inmediato.
        RecoverFromPersistedSnapshotInternal("STARTUP_CRASH_RECOVERY");
    }

    public HostStateSnapshot GetSnapshot()
    {
        lock (_sync)
        {
            return BuildSnapshotLocked();
        }
    }

    public OutgoingEnvelope ProcessCommand(IncomingCommand command)
    {
        HostStateSnapshot? broadcastSnapshot = null;
        OutgoingEnvelope response;

        lock (_sync)
        {
            // Recargar lista blanca externa si el instalador registró un nuevo ID de extensión
            RefreshAuthorizedExtensionsLocked();
            var allowlist = new HashSet<string>(_config.AuthorizedExtensionIds, StringComparer.Ordinal);
            bool enforceAllowlist = _requireAllowlist && allowlist.Count > 0;

            var validation = ProtocolValidator.ValidateCommand(command, allowlist, enforceAllowlist);
            if (!validation.IsValid)
            {
                _logger.Warn("CMD_REJECTED", $"type={command.Type} code={validation.Code} inst={SanitizedLogger.RedactInstallationId(command.InstallationId)}");
                return new OutgoingEnvelope
                {
                    Type = "command_result",
                    RequestId = command.RequestId,
                    Ok = false,
                    Code = validation.Code,
                    Message = validation.Message
                };
            }

            response = command.Type switch
            {
                "ping" => OkResult(command.RequestId, "PONG", "Coordinador operativo.", includeSnapshot: true),
                "hello" => HandleHelloLocked(command),
                "get_status" => OkResult(command.RequestId, "STATUS_OK", "Estado actualizado.", includeSnapshot: true),
                "register_profile" => HandleRegisterProfileLocked(command),
                "unregister_profile" => HandleUnregisterProfileLocked(command),
                "sync_state" => HandleSyncStateLocked(command),
                "switch_profile" => HandleSwitchProfileLocked(command),
                "set_mode" => HandleSetModeLocked(command),
                "show_all_temporarily" => HandleShowAllTemporarilyLocked(command),
                "restore_all_windows" => HandleRestoreAllWindowsLocked(command.RequestId, "USER_RESTORE_ALL"),
                "update_profile_meta" => HandleUpdateProfileMetaLocked(command),
                "reorder_profiles" => HandleReorderProfilesLocked(command),
                "set_preferences" => HandleSetPreferencesLocked(command),
                _ => ErrorResult(command.RequestId, "UNKNOWN_COMMAND", "Comando no soportado.")
            };

            if (response.Ok && command.Type is not ("ping" or "get_status"))
            {
                broadcastSnapshot = response.Snapshot ?? BuildSnapshotLocked();
            }
        }

        if (broadcastSnapshot is not null)
        {
            StateChanged?.Invoke(broadcastSnapshot);
        }

        return response;
    }

    /// <summary>
    /// Cambio manual invocado directamente desde la Bandeja del Sistema de Windows.
    /// </summary>
    public OutgoingEnvelope SwitchProfileFromTray(string targetInstallationId)
    {
        HostStateSnapshot? snapshot = null;
        OutgoingEnvelope result;

        lock (_sync)
        {
            result = ExecuteManualSwitchLocked(null, targetInstallationId, requestId: null);
            if (result.Ok)
            {
                snapshot = result.Snapshot ?? BuildSnapshotLocked();
            }
        }

        if (snapshot is not null)
        {
            StateChanged?.Invoke(snapshot);
        }

        return result;
    }

    public OutgoingEnvelope SetModeFromTray(string mode)
    {
        HostStateSnapshot? snapshot = null;
        OutgoingEnvelope result;

        lock (_sync)
        {
            if (!WindowModes.IsValid(mode))
            {
                return ErrorResult(null, "INVALID_MODE", "Modo inválido.");
            }

            result = ApplyModeLocked(mode, requestId: null);
            snapshot = result.Snapshot ?? BuildSnapshotLocked();
        }

        if (snapshot is not null)
        {
            StateChanged?.Invoke(snapshot);
        }

        return result;
    }

    public int RestoreAllWindows(string reason)
    {
        HostStateSnapshot snapshot;
        int restoredCount;

        lock (_sync)
        {
            restoredCount = RestoreAllManagedWindowsLocked(reason);
            snapshot = BuildSnapshotLocked();
        }

        StateChanged?.Invoke(snapshot);
        return restoredCount;
    }

    /// <summary>
    /// Maneja la desconexión de un cliente de extensión (cierre de perfil, caída o deshabilitación).
    /// Garantiza que nunca queden ventanas ocultas sin ninguna ventana visible.
    /// </summary>
    public void HandleClientDisconnected(string installationId)
    {
        if (string.IsNullOrWhiteSpace(installationId))
        {
            return;
        }

        HostStateSnapshot? snapshot = null;
        lock (_sync)
        {
            if (!_profiles.TryGetValue(installationId, out var profile))
            {
                return;
            }

            profile.IsConnected = false;
            profile.HasFocusedWindow = false;
            profile.Record.LastSeenAtUtc = DateTimeOffset.UtcNow;

            _logger.Info("CLIENT_DISCONNECTED", $"inst={SanitizedLogger.RedactInstallationId(installationId)}");

            // Si el perfil desconectado tenía ventanas ocultas todavía vivas, restaurarlas para no dejarlas huérfanas.
            bool hadHiddenForProfile = false;
            foreach (long hwnd in profile.WindowBindings.Values.ToList())
            {
                if (_hiddenWindows.Remove(hwnd, out var saved))
                {
                    hadHiddenForProfile = true;
                    _windowController.RestoreVisibilityOnly(hwnd, saved);
                }
            }

            // Si el perfil desconectado era el perfil activo visible y existen ventanas ocultas de otros perfiles,
            // recuperar todas para no dejar al usuario con 0 ventanas visibles.
            bool wasActive = string.Equals(_config.ActiveProfileId, installationId, StringComparison.Ordinal);
            bool anyOtherVisible = _profiles.Values.Any(p =>
                p.Record.InstallationId != installationId
                && p.IsConnected
                && p.WindowBindings.Values.Any(h => _windowController.IsWindowVisible(h)));

            if ((wasActive && !anyOtherVisible && _hiddenWindows.Count > 0) || hadHiddenForProfile)
            {
                RestoreAllManagedWindowsLocked("DISCONNECT_SAFETY_RECOVERY");
            }
            else
            {
                PersistManagedWindowsLocked();
            }

            _store.SaveConfig(_config);
            snapshot = BuildSnapshotLocked();
        }

        if (snapshot is not null)
        {
            StateChanged?.Invoke(snapshot);
        }
    }

    public static int RecoverStandaloneFromDisk(string? customDataDirectory = null)
    {
        var store = new LocalStateStore(customDataDirectory);
        var logger = new SanitizedLogger(store.DataDirectory);
        var controller = new Win32WindowController();
        var snapshot = store.LoadManagedWindows();

        int restored = 0;
        foreach (var saved in snapshot.HiddenWindows)
        {
            var result = controller.RestoreVisibilityOnly(saved.Hwnd, saved);
            if (result.Success)
            {
                restored++;
            }
        }

        store.SaveManagedWindows([]);
        logger.Info("STANDALONE_RECOVERY", $"restored={restored} total={snapshot.HiddenWindows.Count}");
        return restored;
    }

    private OutgoingEnvelope HandleHelloLocked(IncomingCommand cmd)
    {
        if (_profiles.TryGetValue(cmd.InstallationId, out var profile))
        {
            profile.IsConnected = true;
            if (cmd.BrowserPid.HasValue && cmd.BrowserPid.Value > 0)
            {
                profile.BrowserPid = cmd.BrowserPid;
            }

            profile.Record.LastSeenAtUtc = DateTimeOffset.UtcNow;
            _store.SaveConfig(_config);
        }

        _logger.Info("CLIENT_HELLO", $"inst={SanitizedLogger.RedactInstallationId(cmd.InstallationId)} pid={cmd.BrowserPid ?? 0}");
        return OkResult(cmd.RequestId, "HELLO_OK", "Conexión verificada.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleRegisterProfileLocked(IncomingCommand cmd)
    {
        string name = ProtocolValidator.SanitizeProfileName(cmd.Name);
        string color = ProtocolValidator.IsValidHexColor(cmd.Color) ? cmd.Color! : "#2563eb";
        string avatar = ProtocolValidator.SanitizeAvatar(cmd.Avatar);

        if (!_profiles.TryGetValue(cmd.InstallationId, out var runtime))
        {
            var record = new PersistedProfileRecord
            {
                InstallationId = cmd.InstallationId,
                Name = name,
                Color = color,
                Avatar = avatar,
                Order = _profiles.Count,
                CreatedAtUtc = DateTimeOffset.UtcNow,
                LastSeenAtUtc = DateTimeOffset.UtcNow
            };
            _config.Profiles.Add(record);
            runtime = new RuntimeProfileState
            {
                Record = record,
                IsConnected = true
            };
            _profiles[cmd.InstallationId] = runtime;
        }
        else
        {
            runtime.Record.Name = name;
            runtime.Record.Color = color;
            runtime.Record.Avatar = avatar;
            runtime.Record.LastSeenAtUtc = DateTimeOffset.UtcNow;
            runtime.IsConnected = true;
        }

        UpdateProfileRuntimeStateLocked(runtime, cmd);

        if (string.IsNullOrWhiteSpace(_config.ActiveProfileId) || runtime.HasFocusedWindow)
        {
            _config.ActiveProfileId = cmd.InstallationId;
        }

        _store.SaveConfig(_config);
        _logger.Info("PROFILE_REGISTERED", $"inst={SanitizedLogger.RedactInstallationId(cmd.InstallationId)} bound={runtime.WindowBindings.Count}");
        return OkResult(cmd.RequestId, "PROFILE_REGISTERED", "Perfil registrado correctamente.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleUnregisterProfileLocked(IncomingCommand cmd)
    {
        string targetId = !string.IsNullOrWhiteSpace(cmd.TargetInstallationId)
            ? cmd.TargetInstallationId!
            : cmd.InstallationId;

        if (!_profiles.TryGetValue(targetId, out var runtime))
        {
            return ErrorResult(cmd.RequestId, "PROFILE_NOT_FOUND", "El perfil no está registrado.");
        }

        // Restaurar cualquier ventana oculta de este perfil antes de quitarlo del gestor
        foreach (long hwnd in runtime.WindowBindings.Values)
        {
            if (_hiddenWindows.Remove(hwnd, out var saved))
            {
                _windowController.RestoreVisibilityOnly(hwnd, saved);
            }
        }

        _profiles.Remove(targetId);
        _config.Profiles.RemoveAll(p => p.InstallationId == targetId);
        ReindexOrdersLocked();

        if (_config.ActiveProfileId == targetId)
        {
            _config.ActiveProfileId = _profiles.Values
                .OrderBy(p => p.Record.Order)
                .FirstOrDefault(p => p.IsConnected)?.Record.InstallationId;
        }

        PersistManagedWindowsLocked();
        _store.SaveConfig(_config);
        _logger.Info("PROFILE_UNREGISTERED", $"inst={SanitizedLogger.RedactInstallationId(targetId)}");
        return OkResult(cmd.RequestId, "PROFILE_UNREGISTERED", "Perfil eliminado del gestor y ventanas restauradas.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleSyncStateLocked(IncomingCommand cmd)
    {
        if (!_profiles.TryGetValue(cmd.InstallationId, out var runtime))
        {
            // No registrar implícitamente ni ocultar perfiles que el usuario no ha registrado explícitamente
            return OkResult(cmd.RequestId, "UNREGISTERED_IGNORED", "Perfil no registrado explícitamente.", includeSnapshot: true);
        }

        runtime.IsConnected = true;
        runtime.Record.LastSeenAtUtc = DateTimeOffset.UtcNow;
        UpdateProfileRuntimeStateLocked(runtime, cmd);

        // Regla estricta: sync_state (notificaciones, pestañas nuevas, actividad en segundo plano)
        // JAMÁS cambia automáticamente el perfil activo ni oculta ventanas de otros perfiles.
        if (_config.StartupBehavior == StartupBehaviors.ApplyUnified
            && _config.Enabled
            && _config.Mode == WindowModes.Unified
            && !_temporaryShowAll
            && string.IsNullOrWhiteSpace(_config.ActiveProfileId)
            && runtime.HasFocusedWindow)
        {
            _config.ActiveProfileId = runtime.Record.InstallationId;
        }

        _store.SaveConfig(_config);
        return OkResult(cmd.RequestId, "SYNC_OK", "Estado sincronizado.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleSwitchProfileLocked(IncomingCommand cmd)
    {
        return ExecuteManualSwitchLocked(cmd.InstallationId, cmd.TargetInstallationId!, cmd.RequestId);
    }

    private OutgoingEnvelope ExecuteManualSwitchLocked(string? sourceInstallationId, string targetInstallationId, string? requestId)
    {
        if (!_profiles.TryGetValue(targetInstallationId, out var target))
        {
            return ErrorResult(requestId, "TARGET_NOT_FOUND", "El perfil solicitado no está registrado.");
        }

        PruneInvalidBindingsLocked(target);

        if (!target.IsConnected || target.WindowBindings.Count == 0)
        {
            return ErrorResult(
                requestId,
                "TARGET_WINDOW_UNAVAILABLE",
                "La ventana del perfil seleccionado no está conectada o aún no ha sido vinculada. Ábrela o enfócala una vez para vincularla.");
        }

        // Paso 1 y 2: Restaurar y activar la ventana del perfil objetivo ANTES de ocultar cualquier otra ventana.
        var targetHwnds = target.WindowBindings.Values.Distinct().ToList();
        long primaryTargetHwnd = targetHwnds[0];

        bool anyTargetRestoredVisible = false;
        WindowOperationResult? primaryResult = null;

        for (int i = 0; i < targetHwnds.Count; i++)
        {
            long hwnd = targetHwnds[i];
            _hiddenWindows.TryGetValue(hwnd, out var saved);

            var res = i == 0
                ? _windowController.RestoreAndActivateWindow(hwnd, saved)
                : _windowController.RestoreVisibilityOnly(hwnd, saved);

            if (i == 0)
            {
                primaryResult = res;
            }

            if (res.Success && _windowController.IsWindowVisible(hwnd))
            {
                anyTargetRestoredVisible = true;
                _hiddenWindows.Remove(hwnd);
            }
        }

        // Garantía de seguridad UX: si la ventana destino no pudo mostrarse, JAMÁS ocultar la ventana origen.
        if (!anyTargetRestoredVisible)
        {
            _logger.Warn("SWITCH_ABORTED_TARGET_INVISIBLE", $"target={SanitizedLogger.RedactInstallationId(targetInstallationId)}");
            return ErrorResult(
                requestId,
                "TARGET_RESTORE_FAILED",
                "No fue posible mostrar la ventana del perfil destino; se mantuvieron visibles las ventanas actuales por seguridad.");
        }

        // Al cambiar manualmente de perfil, si estaba activo "mostrar todas temporalmente", vuelve a respetarse el modo configurado.
        _temporaryShowAll = false;

        // Paso 3: En Modo Unificado (y con gestor habilitado), ocultar las ventanas registradas de los demás perfiles.
        int hiddenCount = 0;
        if (_config.Enabled && _config.Mode == WindowModes.Unified)
        {
            foreach (var other in _profiles.Values)
            {
                if (other.Record.InstallationId == targetInstallationId)
                {
                    continue;
                }

                PruneInvalidBindingsLocked(other);
                foreach (long otherHwnd in other.WindowBindings.Values.Distinct())
                {
                    if (otherHwnd == primaryTargetHwnd || targetHwnds.Contains(otherHwnd))
                    {
                        continue;
                    }

                    if (!_windowController.IsWindowVisible(otherHwnd))
                    {
                        continue;
                    }

                    var hideRes = _windowController.HideWindow(otherHwnd);
                    if (hideRes.Success && hideRes.SavedPlacement is not null)
                    {
                        _hiddenWindows[otherHwnd] = hideRes.SavedPlacement;
                        hiddenCount++;
                    }
                }
            }
        }

        _config.ActiveProfileId = targetInstallationId;
        PersistManagedWindowsLocked();
        _store.SaveConfig(_config);

        string code = primaryResult?.Code == "RESTORED_WITHOUT_FOCUS"
            ? "SWITCHED_WITHOUT_FOCUS"
            : "SWITCHED";

        string message = code == "SWITCHED_WITHOUT_FOCUS"
            ? $"Perfil '{target.Record.Name}' mostrado; Windows retuvo el foco anterior."
            : $"Perfil activo cambiado a '{target.Record.Name}'.";

        _logger.Info("PROFILE_SWITCHED", $"from={SanitizedLogger.RedactInstallationId(sourceInstallationId)} to={SanitizedLogger.RedactInstallationId(targetInstallationId)} hidden={hiddenCount} code={code}");
        return OkResult(requestId, code, message, includeSnapshot: true);
    }

    private OutgoingEnvelope HandleSetModeLocked(IncomingCommand cmd)
    {
        return ApplyModeLocked(cmd.Mode!, cmd.RequestId);
    }

    private OutgoingEnvelope ApplyModeLocked(string mode, string? requestId)
    {
        _config.Mode = mode;
        _temporaryShowAll = false;

        if (mode is WindowModes.Traditional or WindowModes.Recovery)
        {
            RestoreAllManagedWindowsLocked($"MODE_{mode.ToUpperInvariant()}");
        }
        else if (mode == WindowModes.Unified && _config.Enabled && !string.IsNullOrWhiteSpace(_config.ActiveProfileId))
        {
            // Aplicar modo unificado manteniendo visible el perfil activo
            if (_profiles.TryGetValue(_config.ActiveProfileId, out var active) && active.IsConnected && active.WindowBindings.Count > 0)
            {
                return ExecuteManualSwitchLocked(null, _config.ActiveProfileId, requestId);
            }
        }

        _store.SaveConfig(_config);
        _logger.Info("MODE_CHANGED", $"mode={mode}");
        return OkResult(requestId, "MODE_UPDATED", $"Modo actualizado a '{mode}'.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleShowAllTemporarilyLocked(IncomingCommand cmd)
    {
        _temporaryShowAll = true;
        int restored = RestoreAllManagedWindowsLocked("SHOW_ALL_TEMPORARILY");
        return OkResult(
            cmd.RequestId,
            "SHOWING_ALL_TEMPORARILY",
            restored > 0
                ? $"Se muestran temporalmente todas las ventanas ({restored} restauradas)."
                : "Todas las ventanas administradas ya están visibles.",
            includeSnapshot: true);
    }

    private OutgoingEnvelope HandleRestoreAllWindowsLocked(string? requestId, string reason)
    {
        _temporaryShowAll = false;
        int restored = RestoreAllManagedWindowsLocked(reason);
        return OkResult(
            requestId,
            "ALL_WINDOWS_RESTORED",
            restored > 0
                ? $"Recuperación completada: {restored} ventana(s) restauradas."
                : "No había ventanas ocultas pendientes de recuperar.",
            includeSnapshot: true);
    }

    private OutgoingEnvelope HandleUpdateProfileMetaLocked(IncomingCommand cmd)
    {
        string targetId = !string.IsNullOrWhiteSpace(cmd.TargetInstallationId)
            ? cmd.TargetInstallationId!
            : cmd.InstallationId;

        if (!_profiles.TryGetValue(targetId, out var runtime))
        {
            return ErrorResult(cmd.RequestId, "PROFILE_NOT_FOUND", "Perfil no encontrado.");
        }

        if (!string.IsNullOrWhiteSpace(cmd.Name))
        {
            runtime.Record.Name = ProtocolValidator.SanitizeProfileName(cmd.Name);
        }

        if (ProtocolValidator.IsValidHexColor(cmd.Color))
        {
            runtime.Record.Color = cmd.Color!;
        }

        if (!string.IsNullOrWhiteSpace(cmd.Avatar))
        {
            runtime.Record.Avatar = ProtocolValidator.SanitizeAvatar(cmd.Avatar);
        }

        _store.SaveConfig(_config);
        return OkResult(cmd.RequestId, "PROFILE_UPDATED", "Metadatos del perfil actualizados.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleReorderProfilesLocked(IncomingCommand cmd)
    {
        if (cmd.OrderedInstallationIds is null || cmd.OrderedInstallationIds.Count == 0)
        {
            return ErrorResult(cmd.RequestId, "INVALID_ORDER", "Lista de orden vacía.");
        }

        int index = 0;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (string id in cmd.OrderedInstallationIds)
        {
            if (_profiles.TryGetValue(id, out var profile) && seen.Add(id))
            {
                profile.Record.Order = index++;
            }
        }

        foreach (var remaining in _profiles.Values.OrderBy(p => p.Record.Order))
        {
            if (seen.Add(remaining.Record.InstallationId))
            {
                remaining.Record.Order = index++;
            }
        }

        _config.Profiles = _profiles.Values.OrderBy(p => p.Record.Order).Select(p => p.Record).ToList();
        _store.SaveConfig(_config);
        return OkResult(cmd.RequestId, "PROFILES_REORDERED", "Orden de perfiles actualizado.", includeSnapshot: true);
    }

    private OutgoingEnvelope HandleSetPreferencesLocked(IncomingCommand cmd)
    {
        if (cmd.Enabled.HasValue)
        {
            _config.Enabled = cmd.Enabled.Value;
            if (!_config.Enabled)
            {
                // Al desactivar el gestor, restaurar inmediatamente todas las ventanas ocultas.
                RestoreAllManagedWindowsLocked("MANAGER_DISABLED");
            }
        }

        if (!string.IsNullOrWhiteSpace(cmd.StartupBehavior) && StartupBehaviors.IsValid(cmd.StartupBehavior))
        {
            _config.StartupBehavior = cmd.StartupBehavior;
            if (_config.StartupBehavior == StartupBehaviors.Traditional)
            {
                _config.Mode = WindowModes.Traditional;
                RestoreAllManagedWindowsLocked("STARTUP_BEHAVIOR_TRADITIONAL");
            }
        }

        if (cmd.WindowsAutostart.HasValue)
        {
            _autostart.SetEnabled(cmd.WindowsAutostart.Value);
        }

        _store.SaveConfig(_config);
        return OkResult(cmd.RequestId, "PREFERENCES_UPDATED", "Preferencias guardadas.", includeSnapshot: true);
    }

    private void UpdateProfileRuntimeStateLocked(RuntimeProfileState runtime, IncomingCommand cmd)
    {
        if (cmd.BrowserPid.HasValue && cmd.BrowserPid.Value > 0)
        {
            runtime.BrowserPid = cmd.BrowserPid;
        }

        if (cmd.TabCount.HasValue && cmd.TabCount.Value >= 0)
        {
            runtime.TabCount = cmd.TabCount.Value;
        }

        if (cmd.ActiveTabId.HasValue)
        {
            runtime.Record.LastActiveTabId = cmd.ActiveTabId.Value;
        }

        if (cmd.IsFocused.HasValue)
        {
            runtime.HasFocusedWindow = cmd.IsFocused.Value;
        }

        if (cmd.Windows is not null)
        {
            runtime.LastReportedWindows = cmd.Windows;
            if (!cmd.TabCount.HasValue)
            {
                runtime.TabCount = cmd.Windows.Sum(w => Math.Max(0, w.TabCount));
            }

            runtime.HasFocusedWindow = cmd.Windows.Any(w => w.Focused);

            var claimedByOthers = new HashSet<long>();
            foreach (var other in _profiles.Values)
            {
                if (other.Record.InstallationId == runtime.Record.InstallationId)
                {
                    continue;
                }

                PruneInvalidBindingsLocked(other);
                foreach (long h in other.WindowBindings.Values)
                {
                    claimedByOthers.Add(h);
                }
            }

            runtime.WindowBindings = _correlator.CorrelateProfileWindows(
                runtime.BrowserPid,
                cmd.Windows,
                runtime.WindowBindings,
                claimedByOthers);
        }
    }

    private int RestoreAllManagedWindowsLocked(string reason)
    {
        int restored = 0;

        // 1. Restaurar todas las ventanas registradas actualmente como ocultas en memoria
        foreach (var (hwnd, saved) in _hiddenWindows.ToList())
        {
            var res = _windowController.RestoreVisibilityOnly(hwnd, saved);
            if (res.Success)
            {
                restored++;
            }

            _hiddenWindows.Remove(hwnd);
        }

        // 2. Verificar también cualquier ventana enlazada que siguiera oculta
        foreach (var profile in _profiles.Values)
        {
            foreach (long hwnd in profile.WindowBindings.Values.Distinct())
            {
                if (_windowController.IsValidBrowserWindow(hwnd) && !_windowController.IsWindowVisible(hwnd))
                {
                    var res = _windowController.RestoreVisibilityOnly(hwnd, null);
                    if (res.Success)
                    {
                        restored++;
                    }
                }
            }
        }

        // 3. Asegurar limpieza del archivo de recuperación en disco
        var persisted = _store.LoadManagedWindows();
        foreach (var saved in persisted.HiddenWindows)
        {
            if (_windowController.IsValidBrowserWindow(saved.Hwnd) && !_windowController.IsWindowVisible(saved.Hwnd))
            {
                var res = _windowController.RestoreVisibilityOnly(saved.Hwnd, saved);
                if (res.Success)
                {
                    restored++;
                }
            }
        }

        PersistManagedWindowsLocked();
        _lastRecoveryAtUtc = DateTimeOffset.UtcNow;
        _logger.Info("RESTORE_ALL", $"reason={reason} restored={restored}");
        return restored;
    }

    private void RecoverFromPersistedSnapshotInternal(string reason)
    {
        var persisted = _store.LoadManagedWindows();
        if (persisted.HiddenWindows.Count == 0)
        {
            return;
        }

        int restored = 0;
        foreach (var saved in persisted.HiddenWindows)
        {
            var res = _windowController.RestoreVisibilityOnly(saved.Hwnd, saved);
            if (res.Success)
            {
                restored++;
            }
        }

        _store.SaveManagedWindows([]);
        _lastRecoveryAtUtc = DateTimeOffset.UtcNow;
        _logger.Info("CRASH_RECOVERY", $"reason={reason} restored={restored} total={persisted.HiddenWindows.Count}");
    }

    private void PruneInvalidBindingsLocked(RuntimeProfileState profile)
    {
        foreach (var key in profile.WindowBindings.Keys.ToList())
        {
            long hwnd = profile.WindowBindings[key];
            if (!_windowController.IsValidBrowserWindow(hwnd))
            {
                profile.WindowBindings.Remove(key);
                _hiddenWindows.Remove(hwnd);
            }
        }
    }

    private void RefreshAuthorizedExtensionsLocked()
    {
        foreach (string extId in _store.LoadExternalAuthorizedExtensions())
        {
            if (!_config.AuthorizedExtensionIds.Contains(extId, StringComparer.Ordinal))
            {
                _config.AuthorizedExtensionIds.Add(extId);
            }
        }
    }

    private void ReindexOrdersLocked()
    {
        int i = 0;
        foreach (var profile in _profiles.Values.OrderBy(p => p.Record.Order))
        {
            profile.Record.Order = i++;
        }
    }

    private void PersistManagedWindowsLocked()
    {
        _store.SaveManagedWindows(_hiddenWindows.Values.ToList());
    }

    private HostStateSnapshot BuildSnapshotLocked()
    {
        var views = new List<ProfilePublicView>();
        foreach (var profile in _profiles.Values.OrderBy(p => p.Record.Order))
        {
            PruneInvalidBindingsLocked(profile);
            int hiddenForProfile = profile.WindowBindings.Values.Count(h => _hiddenWindows.ContainsKey(h));
            string status = !profile.IsConnected
                ? "disconnected"
                : string.Equals(_config.ActiveProfileId, profile.Record.InstallationId, StringComparison.Ordinal)
                    ? "active"
                    : "inactive";

            views.Add(new ProfilePublicView
            {
                InstallationId = profile.Record.InstallationId,
                Name = profile.Record.Name,
                Color = profile.Record.Color,
                Avatar = profile.Record.Avatar,
                Order = profile.Record.Order,
                TabCount = profile.TabCount,
                WindowCount = profile.LastReportedWindows.Count,
                BoundWindowCount = profile.WindowBindings.Count,
                HiddenWindowCount = hiddenForProfile,
                Status = status,
                LastActiveTabId = profile.Record.LastActiveTabId,
                LastSeenAtUtc = profile.Record.LastSeenAtUtc
            });
        }

        return new HostStateSnapshot
        {
            HostVersion = ProfileManagerConstants.HostVersion,
            Connected = true,
            PipeSecured = true,
            Enabled = _config.Enabled,
            Mode = _config.Mode,
            TemporaryShowAll = _temporaryShowAll,
            ActiveProfileId = _config.ActiveProfileId,
            StartupBehavior = _config.StartupBehavior,
            WindowsAutostart = _autostart.IsEnabled(),
            HiddenWindowsTotal = _hiddenWindows.Count,
            LastRecoveryAtUtc = _lastRecoveryAtUtc,
            Profiles = views
        };
    }

    private OutgoingEnvelope OkResult(string? requestId, string code, string message, bool includeSnapshot) =>
        new()
        {
            Type = "command_result",
            RequestId = requestId,
            Ok = true,
            Code = code,
            Message = message,
            Snapshot = includeSnapshot ? BuildSnapshotLocked() : null
        };

    private static OutgoingEnvelope ErrorResult(string? requestId, string code, string message) =>
        new()
        {
            Type = "command_result",
            RequestId = requestId,
            Ok = false,
            Code = code,
            Message = message
        };
}
