using System.Runtime.InteropServices;
using System.Text;

namespace Nexo.ChromeLauncher;

/// <summary>
/// Administra la creación nativa de accesos directos (.lnk) con AppUserModelID
/// y el registro de la Jump List de Windows (clic derecho -> "Nuevo Nexo").
/// </summary>
internal static class ShellShortcutAndJumpList
{
    private static readonly Guid ClsidShellLink = new("00021401-0000-0000-C000-000000000046");
    private static readonly Guid ClsidDestinationList = new("77F10CF0-3DB5-4966-B520-B7C54FD35ED6");
    private static readonly Guid ClsidEnumerableObjectCollection = new("2D3468C1-36A7-43B6-AC24-D3F02FD9607A");
    private static readonly Guid ClsidTaskbarList = new("56FDF344-FD6D-11d0-958A-006097C9A090");
    private static readonly Guid IidPropertyStore = new("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");

    private static readonly PropertyKey PkeyAppUserModelRelaunchCommand = new()
    {
        Fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
        Pid = 2
    };

    private static readonly PropertyKey PkeyAppUserModelRelaunchIconResource = new()
    {
        Fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
        Pid = 3
    };

    private static readonly PropertyKey PkeyAppUserModelRelaunchDisplayName = new()
    {
        Fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
        Pid = 4
    };

    private static readonly PropertyKey PkeyAppUserModelId = new()
    {
        Fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
        Pid = 5
    };

    private static readonly PropertyKey PkeyTitle = new()
    {
        Fmtid = new Guid("F29F85E0-4FF9-1068-AB91-08002B27B3D9"),
        Pid = 2
    };

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    private struct PropertyKey
    {
        public Guid Fmtid;
        public uint Pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PropVariant
    {
        public ushort Vt;
        public ushort Reserved1;
        public ushort Reserved2;
        public ushort Reserved3;
        public IntPtr Ptr;
        public IntPtr Ptr2;

        public static PropVariant FromString(string value) => new()
        {
            Vt = 31, // VT_LPWSTR
            Ptr = Marshal.StringToCoTaskMemUni(value)
        };
    }

    [ComImport]
    [Guid("000214F9-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cchMaxPath, IntPtr pfd, uint fFlags);
        void GetIDList(out IntPtr ppidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cchMaxName);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cchMaxPath);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cchMaxPath);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
        void GetHotkey(out short pwHotkey);
        void SetHotkey(short wHotkey);
        void GetShowCmd(out int piShowCmd);
        void SetShowCmd(int iShowCmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cchIconPath, out int piIcon);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, uint dwReserved);
        void Resolve(IntPtr hwnd, uint fFlags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
    }

    [ComImport]
    [Guid("0000010B-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPersistFile
    {
        void GetClassID(out Guid pClassID);
        [PreserveSig] int IsDirty();
        void Load([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, uint dwMode);
        void Save([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, [MarshalAs(UnmanagedType.Bool)] bool fRemember);
        void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string pszFileName);
        void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string ppszFileName);
    }

    [ComImport]
    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint cProps);
        [PreserveSig] int GetAt(uint iProp, out PropertyKey pkey);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant pv);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant pv);
        [PreserveSig] int Commit();
    }

    [ComImport]
    [Guid("92CA9DCD-5622-4BBA-A805-5E9F541BD8C9")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IObjectArray
    {
        void GetCount(out uint cObjects);
        void GetAt(uint iIndex, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppvObject);
    }

    [ComImport]
    [Guid("5632B1A4-E38A-400A-928A-D4CD63230295")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IObjectCollection
    {
        void GetCount(out uint cObjects);
        void GetAt(uint iIndex, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppvObject);
        void AddObject([MarshalAs(UnmanagedType.Interface)] object pvObject);
        void AddFromArray([MarshalAs(UnmanagedType.Interface)] IObjectArray poaSource);
        void RemoveObject(uint uiIndex);
        void Clear();
    }

    [ComImport]
    [Guid("6332DEBF-87B5-4670-90C0-5E57B408A49E")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICustomDestinationList
    {
        void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string pszAppID);
        void BeginList(out uint cMaxSlots, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppvObject);
        void AppendCategory([MarshalAs(UnmanagedType.LPWStr)] string pszCategory, [MarshalAs(UnmanagedType.Interface)] IObjectArray poa);
        void AppendKnownCategory(int category);
        void AddUserTasks([MarshalAs(UnmanagedType.Interface)] IObjectArray poa);
        void CommitList();
        void GetRemovedDestinations(ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppvObject);
        void DeleteList([MarshalAs(UnmanagedType.LPWStr)] string pszAppID);
        void AbortList();
    }

    [ComImport]
    [Guid("56FDF342-FD6D-11d0-958A-006097C9A090")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ITaskbarList
    {
        [PreserveSig] int HrInit();
        [PreserveSig] int AddTab(IntPtr hwnd);
        [PreserveSig] int DeleteTab(IntPtr hwnd);
        [PreserveSig] int ActivateTab(IntPtr hwnd);
        [PreserveSig] int SetActiveAlt(IntPtr hwnd);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    [DllImport("shell32.dll")]
    private static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid riid, out IPropertyStore ppv);

    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref PropVariant pvar);

    public static string GetShortcutAppUserModelId(string profileDirectory)
    {
        string token = ProfileWindowMatcher.NormalizeProfileToken(profileDirectory);
        return $"Nexo.ChromeLauncher.{token}";
    }

    public static void ApplyCurrentProcessAppUserModelId(string profileDirectory)
    {
        try
        {
            SetCurrentProcessExplicitAppUserModelID(GetShortcutAppUserModelId(profileDirectory));
        }
        catch
        {
            // Ignorar si Windows no permite asignar el AppUserModelID en este contexto
        }
    }

    public static void CreateShortcutWithAppId(
        string shortcutPath,
        string targetPath,
        string arguments,
        string workingDirectory,
        string iconPath,
        string description,
        string appUserModelId)
    {
        object? linkObj = null;
        try
        {
            Type? linkType = Type.GetTypeFromCLSID(ClsidShellLink);
            if (linkType is null)
            {
                throw new InvalidOperationException("No se pudo inicializar IShellLinkW.");
            }

            linkObj = Activator.CreateInstance(linkType);
            var link = (IShellLinkW)linkObj!;

            link.SetPath(targetPath);
            link.SetArguments(arguments);
            link.SetWorkingDirectory(workingDirectory);
            link.SetDescription(description);
            if (!string.IsNullOrWhiteSpace(iconPath))
            {
                link.SetIconLocation(iconPath, 0);
            }

            var propStore = (IPropertyStore)linkObj!;
            SetStringProperty(propStore, PkeyAppUserModelId, appUserModelId);
            propStore.Commit();

            string? parentDir = Path.GetDirectoryName(shortcutPath);
            if (!string.IsNullOrEmpty(parentDir))
            {
                Directory.CreateDirectory(parentDir);
            }

            var persist = (IPersistFile)linkObj!;
            persist.Save(shortcutPath, true);
        }
        finally
        {
            if (linkObj is not null)
            {
                Marshal.ReleaseComObject(linkObj);
            }
        }
    }

    /// <summary>
    /// Registra la tarea "Nuevo Nexo" en la Jump List de Windows (clic derecho en barra de tareas).
    /// </summary>
    public static bool RegisterJumpList(
        string profileDirectory,
        string launcherExePath,
        string iconPath)
    {
        string appId = GetShortcutAppUserModelId(profileDirectory);
        object? destListObj = null;
        object? collectionObj = null;
        object? taskLinkObj = null;
        object? removedObj = null;

        try
        {
            SetCurrentProcessExplicitAppUserModelID(appId);

            Type? destListType = Type.GetTypeFromCLSID(ClsidDestinationList);
            Type? collectionType = Type.GetTypeFromCLSID(ClsidEnumerableObjectCollection);
            Type? linkType = Type.GetTypeFromCLSID(ClsidShellLink);
            if (destListType is null || collectionType is null || linkType is null)
            {
                return false;
            }

            destListObj = Activator.CreateInstance(destListType);
            var destList = (ICustomDestinationList)destListObj!;
            destList.SetAppID(appId);

            Guid iidObjectArray = typeof(IObjectArray).GUID;
            destList.BeginList(out _, ref iidObjectArray, out removedObj);

            collectionObj = Activator.CreateInstance(collectionType);
            var collection = (IObjectCollection)collectionObj!;

            taskLinkObj = Activator.CreateInstance(linkType);
            var taskLink = (IShellLinkW)taskLinkObj!;
            taskLink.SetPath(launcherExePath);
            taskLink.SetArguments($"--profile \"{profileDirectory}\" --new-window");
            taskLink.SetWorkingDirectory(Path.GetDirectoryName(launcherExePath) ?? string.Empty);
            taskLink.SetDescription("Abrir una nueva ventana independiente de Nexo Chrome");
            if (!string.IsNullOrWhiteSpace(iconPath) && File.Exists(iconPath))
            {
                taskLink.SetIconLocation(iconPath, 0);
            }
            else
            {
                taskLink.SetIconLocation(launcherExePath, 0);
            }

            var taskProps = (IPropertyStore)taskLinkObj!;
            SetStringProperty(taskProps, PkeyTitle, "Nuevo Nexo");
            taskProps.Commit();

            collection.AddObject(taskLink);
            destList.AddUserTasks((IObjectArray)collection);
            destList.CommitList();
            return true;
        }
        catch
        {
            return false;
        }
        finally
        {
            if (taskLinkObj is not null) Marshal.ReleaseComObject(taskLinkObj);
            if (collectionObj is not null) Marshal.ReleaseComObject(collectionObj);
            if (removedObj is not null) Marshal.ReleaseComObject(removedObj);
            if (destListObj is not null) Marshal.ReleaseComObject(destListObj);
        }
    }

    /// <summary>
    /// Asigna a la ventana real de Chrome el mismo AppUserModelID, icono y comando de relanzamiento
    /// que el acceso directo "Nexo Chrome", y refresca la barra de tareas de Windows para que
    /// aparezca un ÚNICO icono (el de Nexo) en lugar de un icono duplicado de Chrome.
    /// </summary>
    public static bool ApplyWindowTaskbarIdentity(
        long hwndValue,
        string profileDirectory,
        string launcherExePath,
        string iconPath,
        string displayName = "Nexo Chrome")
    {
        if (hwndValue == 0)
        {
            return false;
        }

        string appId = GetShortcutAppUserModelId(profileDirectory);
        string relaunchCommand = $"\"{launcherExePath}\" --profile \"{profileDirectory}\"";
        string iconResource = (!string.IsNullOrWhiteSpace(iconPath) && File.Exists(iconPath) ? iconPath : launcherExePath) + ",0";

        IntPtr hwnd = new(hwndValue);
        IPropertyStore? store = null;
        object? taskbarObj = null;

        try
        {
            Guid iid = IidPropertyStore;
            int hr = SHGetPropertyStoreForWindow(hwnd, ref iid, out store);
            if (hr != 0 || store is null)
            {
                return false;
            }

            SetStringProperty(store, PkeyAppUserModelId, appId);
            SetStringProperty(store, PkeyAppUserModelRelaunchCommand, relaunchCommand);
            SetStringProperty(store, PkeyAppUserModelRelaunchIconResource, iconResource);
            SetStringProperty(store, PkeyAppUserModelRelaunchDisplayName, displayName);
            store.Commit();

            // Refrescar el botón en la barra de tareas sin ocultar ni parpadear la ventana
            Type? taskbarType = Type.GetTypeFromCLSID(ClsidTaskbarList);
            if (taskbarType is not null)
            {
                taskbarObj = Activator.CreateInstance(taskbarType);
                if (taskbarObj is ITaskbarList taskbar)
                {
                    taskbar.HrInit();
                    taskbar.DeleteTab(hwnd);
                    taskbar.AddTab(hwnd);
                    taskbar.ActivateTab(hwnd);
                }
            }

            return true;
        }
        catch
        {
            return false;
        }
        finally
        {
            if (taskbarObj is not null) Marshal.ReleaseComObject(taskbarObj);
            if (store is not null) Marshal.ReleaseComObject(store);
        }
    }

    private static void SetStringProperty(IPropertyStore store, PropertyKey key, string value)
    {
        var pv = PropVariant.FromString(value);
        try
        {
            store.SetValue(ref key, ref pv);
        }
        finally
        {
            PropVariantClear(ref pv);
        }
    }
}
