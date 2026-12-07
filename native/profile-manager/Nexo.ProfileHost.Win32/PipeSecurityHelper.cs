using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Principal;

namespace Nexo.ProfileHost.Win32;

/// <summary>
/// Helpers de seguridad para Named Pipes locales restringidos estrictamente
/// al SID del usuario actual de Windows, sin puertos de red ni permisos de administrador.
/// </summary>
public static class PipeSecurityHelper
{
    public const int DefaultBufferSize = 65536;

    /// <summary>
    /// Construye un nombre de pipe único aislado por SID de usuario local.
    /// </summary>
    public static string BuildUserScopedPipeName(string baseName = "nexo-profile-manager-v1")
    {
        string sid = GetCurrentUserSid();
        string safeSid = sid.Replace('-', '_');
        return $"{baseName}-{safeSid}";
    }

    /// <summary>
    /// Crea una instancia de servidor Named Pipe con PipeOptions.CurrentUserOnly
    /// (ACL del kernel restringida exclusivamente al usuario actual).
    /// </summary>
    public static NamedPipeServerStream CreateSecureServer(string pipeName, int maxInstances = NamedPipeServerStream.MaxAllowedServerInstances)
    {
        return new NamedPipeServerStream(
            pipeName,
            PipeDirection.InOut,
            maxInstances,
            PipeTransmissionMode.Byte,
            PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly,
            DefaultBufferSize,
            DefaultBufferSize);
    }

    /// <summary>
    /// Crea un cliente Named Pipe local (solo máquina local ".", mismo usuario).
    /// </summary>
    public static NamedPipeClientStream CreateSecureClient(string pipeName)
    {
        return new NamedPipeClientStream(
            ".",
            pipeName,
            PipeDirection.InOut,
            PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
    }

    /// <summary>
    /// Verifica defensa en profundidad comprobando que el proceso conectado al pipe
    /// pertenezca al mismo SID de usuario de Windows que el Coordinador.
    /// </summary>
    public static bool VerifyClientBelongsToCurrentUser(NamedPipeServerStream server, out uint clientPid)
    {
        clientPid = 0;
        if (!server.IsConnected)
        {
            return false;
        }

        if (!NativeMethods.GetNamedPipeClientProcessId(server.SafePipeHandle.DangerousGetHandle(), out clientPid) || clientPid == 0)
        {
            return false;
        }

        string? clientSid = TryGetProcessOwnerSid(clientPid);
        string currentSid = GetCurrentUserSid();
        return !string.IsNullOrEmpty(clientSid)
            && string.Equals(clientSid, currentSid, StringComparison.OrdinalIgnoreCase);
    }

    public static string GetCurrentUserSid()
    {
        using var identity = WindowsIdentity.GetCurrent();
        return identity.User?.Value ?? Environment.UserName;
    }

    public static string? TryGetProcessOwnerSid(uint processId)
    {
        IntPtr process = NativeMethods.OpenProcess(NativeMethods.ProcessQueryLimitedInformation, false, processId);
        if (process == IntPtr.Zero)
        {
            return null;
        }

        IntPtr token = IntPtr.Zero;
        IntPtr buffer = IntPtr.Zero;
        IntPtr sidStrPtr = IntPtr.Zero;
        try
        {
            if (!NativeMethods.OpenProcessToken(process, NativeMethods.TokenQuery, out token))
            {
                return null;
            }

            NativeMethods.GetTokenInformation(token, NativeMethods.TokenUser, IntPtr.Zero, 0, out uint needed);
            if (needed == 0)
            {
                return null;
            }

            buffer = Marshal.AllocHGlobal((int)needed);
            if (!NativeMethods.GetTokenInformation(token, NativeMethods.TokenUser, buffer, needed, out _))
            {
                return null;
            }

            var tokenUser = Marshal.PtrToStructure<NativeMethods.TokenUserStruct>(buffer);
            if (!NativeMethods.ConvertSidToStringSid(tokenUser.User.Sid, out sidStrPtr))
            {
                return null;
            }

            return Marshal.PtrToStringUni(sidStrPtr);
        }
        finally
        {
            if (sidStrPtr != IntPtr.Zero)
            {
                NativeMethods.LocalFree(sidStrPtr);
            }

            if (buffer != IntPtr.Zero)
            {
                Marshal.FreeHGlobal(buffer);
            }

            if (token != IntPtr.Zero)
            {
                NativeMethods.CloseHandle(token);
            }

            NativeMethods.CloseHandle(process);
        }
    }
}
