using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using Microsoft.Win32;
using Nexo.ProfileHost.Core;

namespace Nexo.ProfileHost.Coordinator;

/// <summary>
/// Contexto de Bandeja del Sistema de Windows (NotifyIcon).
/// Provee un mecanismo de recuperación independiente aunque Chrome o la extensión fallen.
/// </summary>
internal sealed class TrayApplicationContext : ApplicationContext
{
    private readonly ProfileCoordinatorEngine _engine;
    private readonly PipeServerHost _pipeServer;
    private readonly SanitizedLogger _logger;
    private readonly NotifyIcon _notifyIcon;
    private readonly ContextMenuStrip _menu;
    private readonly Control _uiDispatcher;
    private bool _disposed;

    public TrayApplicationContext(
        ProfileCoordinatorEngine engine,
        PipeServerHost pipeServer,
        SanitizedLogger logger)
    {
        _engine = engine;
        _pipeServer = pipeServer;
        _logger = logger;

        _uiDispatcher = new Control();
        _uiDispatcher.CreateControl();

        _menu = new ContextMenuStrip();
        _notifyIcon = new NotifyIcon
        {
            Icon = CreateTrayIcon(),
            Text = "Nexo — Gestor unificado de perfiles",
            ContextMenuStrip = _menu,
            Visible = true
        };

        _notifyIcon.DoubleClick += (_, _) =>
        {
            int restored = _engine.RestoreAllWindows("TRAY_DOUBLE_CLICK");
            ShowBalloon("Recuperación de ventanas",
                restored > 0
                    ? $"Se restauraron {restored} ventana(s) de Chrome."
                    : "Todas las ventanas administradas ya están visibles.");
        };

        _engine.StateChanged += OnStateChanged;
        SystemEvents.SessionEnding += OnWindowsSessionEnding;

        RebuildMenu(_engine.GetSnapshot());
        _pipeServer.Start();
        _logger.Info("COORDINATOR_STARTED", "tray=active");
    }

    private void OnStateChanged(HostStateSnapshot snapshot)
    {
        if (_disposed || _uiDispatcher.IsDisposed)
        {
            return;
        }

        try
        {
            if (_uiDispatcher.InvokeRequired)
            {
                _uiDispatcher.BeginInvoke(() => RebuildMenu(snapshot));
            }
            else
            {
                RebuildMenu(snapshot);
            }
        }
        catch
        {
            // Ignorar durante el cierre
        }
    }

    private void RebuildMenu(HostStateSnapshot snapshot)
    {
        if (_disposed)
        {
            return;
        }

        _menu.Items.Clear();

        string modeLabel = snapshot.Mode switch
        {
            WindowModes.Unified => snapshot.TemporaryShowAll ? "Unificado (mostrando todas)" : "Unificado",
            WindowModes.Traditional => "Tradicional",
            WindowModes.Recovery => "Recuperación",
            _ => snapshot.Mode
        };

        var header = new ToolStripMenuItem($"Nexo Perfiles · Modo: {modeLabel}")
        {
            Enabled = false
        };
        _menu.Items.Add(header);
        _menu.Items.Add(new ToolStripSeparator());

        if (snapshot.Profiles.Count == 0)
        {
            _menu.Items.Add(new ToolStripMenuItem("Sin perfiles registrados aún") { Enabled = false });
        }
        else
        {
            foreach (var profile in snapshot.Profiles)
            {
                string badge = profile.Status switch
                {
                    "active" => "●",
                    "inactive" => "○",
                    _ => "◌"
                };

                string itemText = $"{badge} {profile.Name} ({profile.TabCount} pestañas)";
                var item = new ToolStripMenuItem(itemText)
                {
                    Enabled = profile.Status != "disconnected",
                    Checked = profile.Status == "active"
                };

                string targetId = profile.InstallationId;
                item.Click += (_, _) =>
                {
                    var res = _engine.SwitchProfileFromTray(targetId);
                    if (!res.Ok)
                    {
                        ShowBalloon("No se pudo cambiar de perfil", res.Message);
                    }
                };
                _menu.Items.Add(item);
            }
        }

        _menu.Items.Add(new ToolStripSeparator());

        var restoreItem = new ToolStripMenuItem(
            snapshot.HiddenWindowsTotal > 0
                ? $"Restaurar todas las ventanas ({snapshot.HiddenWindowsTotal} ocultas)"
                : "Restaurar todas las ventanas (Recuperación)");
        restoreItem.Click += (_, _) =>
        {
            int restored = _engine.RestoreAllWindows("TRAY_MANUAL_RECOVERY");
            ShowBalloon("Recuperación de ventanas",
                restored > 0
                    ? $"Se restauraron {restored} ventana(s)."
                    : "Todas las ventanas administradas ya estaban visibles.");
        };
        _menu.Items.Add(restoreItem);

        var unifiedModeItem = new ToolStripMenuItem("Modo unificado (1 ventana visible)")
        {
            Checked = snapshot.Mode == WindowModes.Unified
        };
        unifiedModeItem.Click += (_, _) => _engine.SetModeFromTray(WindowModes.Unified);
        _menu.Items.Add(unifiedModeItem);

        var traditionalModeItem = new ToolStripMenuItem("Modo tradicional (múltiples ventanas)")
        {
            Checked = snapshot.Mode == WindowModes.Traditional
        };
        traditionalModeItem.Click += (_, _) => _engine.SetModeFromTray(WindowModes.Traditional);
        _menu.Items.Add(traditionalModeItem);

        _menu.Items.Add(new ToolStripSeparator());

        var exitItem = new ToolStripMenuItem("Salir (restaurar todas las ventanas)");
        exitItem.Click += (_, _) => ExitGracefully("TRAY_EXIT");
        _menu.Items.Add(exitItem);

        string tooltip = $"Nexo Perfiles · {snapshot.Profiles.Count} perfil(es) · {snapshot.HiddenWindowsTotal} oculta(s)";
        _notifyIcon.Text = tooltip.Length > 63 ? tooltip[..63] : tooltip;
    }

    private void OnWindowsSessionEnding(object? sender, SessionEndingEventArgs e)
    {
        _engine.RestoreAllWindows($"WINDOWS_SESSION_ENDING_{e.Reason}");
    }

    private void ShowBalloon(string title, string text)
    {
        try
        {
            _notifyIcon.BalloonTipTitle = title;
            _notifyIcon.BalloonTipText = text;
            _notifyIcon.ShowBalloonTip(2500);
        }
        catch
        {
            // Ignorar si las notificaciones de Windows están silenciadas
        }
    }

    public void ExitGracefully(string reason)
    {
        if (_disposed)
        {
            return;
        }

        _disposed = true;
        SystemEvents.SessionEnding -= OnWindowsSessionEnding;
        _engine.StateChanged -= OnStateChanged;

        try
        {
            _engine.RestoreAllWindows(reason);
        }
        catch
        {
            // Mejor esfuerzo
        }

        try
        {
            _pipeServer.DisposeAsync().AsTask().Wait(TimeSpan.FromSeconds(2));
        }
        catch
        {
            // Ignorar
        }

        _notifyIcon.Visible = false;
        _notifyIcon.Dispose();
        _menu.Dispose();
        _uiDispatcher.Dispose();

        _logger.Info("COORDINATOR_STOPPED", $"reason={reason}");
        ExitThread();
    }

    private static Icon CreateTrayIcon()
    {
        using var bitmap = new Bitmap(32, 32);
        using var g = Graphics.FromImage(bitmap);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.Clear(Color.Transparent);

        using var bgBrush = new SolidBrush(Color.FromArgb(37, 99, 235));
        g.FillEllipse(bgBrush, 2, 2, 28, 28);

        using var font = new Font("Segoe UI", 14, FontStyle.Bold, GraphicsUnit.Pixel);
        using var textBrush = new SolidBrush(Color.White);
        using var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        g.DrawString("N", font, textBrush, new RectangleF(2, 2, 28, 28), sf);

        IntPtr hIcon = bitmap.GetHicon();
        return Icon.FromHandle(hIcon);
    }
}
