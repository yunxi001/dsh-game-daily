using System;
using System.ComponentModel;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class LinkedJob
{
    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        public BasicLimits Basic;
        public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr OpenJobObject(uint access, bool inherit, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int type, ref ExtendedLimits limits, int length);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool QueryInformationJobObject(IntPtr job, int type, IntPtr data, int length, IntPtr needed);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool DuplicateHandle(IntPtr source, IntPtr handle, IntPtr target, out IntPtr duplicate, uint access, bool inherit, uint options);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool Process32FirstW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool Process32NextW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref int length);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct ProcessEntry
    {
        public uint Size, Usage, Pid;
        public UIntPtr Heap;
        public uint Module, Threads, Parent;
        public int Priority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
    }

    public sealed class ProcessInfo
    {
        public uint pid { get; set; }
        public uint parent { get; set; }
        public string name { get; set; }
        public string path { get; set; }
        public string birth { get; set; }
        public double? createdAt { get; set; }
    }

    public static ProcessInfo[] Processes(bool includeIdentity)
    {
        IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
        Check(snapshot != new IntPtr(-1));
        try
        {
            var rows = new List<ProcessInfo>();
            var entry = new ProcessEntry { Size = (uint)Marshal.SizeOf(typeof(ProcessEntry)) };
            Check(Process32FirstW(snapshot, ref entry));
            do
            {
                var row = new ProcessInfo { pid = entry.Pid, parent = entry.Parent, name = entry.Name, path = "", birth = "" };
                if (includeIdentity)
                {
                    IntPtr process = OpenProcess(0x1000, false, (int)entry.Pid);
                    if (process != IntPtr.Zero)
                    {
                        try
                        {
                            long created, exited, kernel, user;
                            var image = new StringBuilder(32768);
                            int length = image.Capacity;
                            if (GetProcessTimes(process, out created, out exited, out kernel, out user) && QueryFullProcessImageName(process, 0, image, ref length))
                            {
                                var started = DateTime.FromFileTimeUtc(created);
                                row.birth = started.ToString("o");
                                row.createdAt = (started - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                                row.path = image.ToString();
                            }
                        }
                        finally { CloseHandle(process); }
                    }
                }
                rows.Add(row);
            } while (Process32NextW(snapshot, ref entry));
            Check(Marshal.GetLastWin32Error() == 18);
            return rows.ToArray();
        }
        finally { CloseHandle(snapshot); }
    }

    private static void Check(bool ok)
    {
        if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error());
    }

    public static void ContainWorker(string name, int ownerPid)
    {
        IntPtr owner = OpenProcess(0x0001 | 0x0040 | 0x0100, false, ownerPid);
        Check(owner != IntPtr.Zero);
        try
        {
            IntPtr job = CreateJobObject(IntPtr.Zero, name);
            int result = Marshal.GetLastWin32Error();
            Check(job != IntPtr.Zero);
            try
            {
                if (result == 183) throw new InvalidOperationException("联动进程容器已存在");
                var limits = new ExtendedLimits();
                // 最后一个句柄关闭时清理容器。不给子进程继承句柄或脱离容器的权利。
                limits.Basic.Flags = 0x2000;
                Check(SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(ExtendedLimits))));
                IntPtr ownerHandle;
                Check(DuplicateHandle(GetCurrentProcess(), job, owner, out ownerHandle, 0, false, 2));
                Check(AssignProcessToJobObject(job, owner));
            }
            finally { CloseHandle(job); }
        }
        finally { CloseHandle(owner); }
    }

    // null 仅表示 Windows 已找不到此容器。权限等其他错误交给调用方阻断。
    public static int[] Members(string name)
    {
        IntPtr job = OpenJobObject(4, false, name);
        if (job == IntPtr.Zero && Marshal.GetLastWin32Error() == 2) return null;
        Check(job != IntPtr.Zero);
        try
        {
            for (int size = 32; size <= 16384; size *= 2)
            {
                int length = 8 + size * IntPtr.Size;
                IntPtr data = Marshal.AllocHGlobal(length);
                try
                {
                    if (!QueryInformationJobObject(job, 3, data, length, IntPtr.Zero))
                    {
                        int error = Marshal.GetLastWin32Error();
                        if (error == 234) continue;
                        throw new Win32Exception(error);
                    }
                    int count = Marshal.ReadInt32(data, 4);
                    if (count != Marshal.ReadInt32(data) || count > size) continue;
                    var pids = new int[count];
                    for (int i = 0; i < count; i++) pids[i] = checked((int)Marshal.ReadIntPtr(data, 8 + i * IntPtr.Size).ToInt64());
                    return pids;
                }
                finally { Marshal.FreeHGlobal(data); }
            }
            throw new InvalidOperationException("联动进程容器成员清单不完整");
        }
        finally { CloseHandle(job); }
    }
}
