using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

static class MeloPlayer
{
    const string Url = "http://localhost:5173/";

    static bool IsReady()
    {
        var request = WebRequest.CreateHttp(Url);
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.Timeout = request.ReadWriteTimeout = 800;
        try
        {
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
            {
                var buffer = new char[4096];
                int count = reader.ReadBlock(buffer, 0, buffer.Length);
                return new string(buffer, 0, count).Contains("<title>Melo Player</title>");
            }
        }
        catch (WebException ex)
        {
            if (ex.Response != null) ex.Response.Close();
            return false;
        }
        catch (IOException) { return false; }
    }

    static void OpenPlayer()
    {
        Process.Start(new ProcessStartInfo(Url) { UseShellExecute = true });
    }

    static void RunTray(Process server)
    {
        using (var menu = new ContextMenuStrip())
        using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
        using (var tray = new NotifyIcon { Text = "Melo Player", Icon = icon, ContextMenuStrip = menu })
        using (var timer = new System.Windows.Forms.Timer { Interval = 1000 })
        {
            menu.Items.Add("打开播放器", null, delegate { OpenPlayer(); });
            menu.Items.Add("退出并停止服务", null, delegate { Application.ExitThread(); });
            tray.DoubleClick += delegate { OpenPlayer(); };
            tray.Visible = true;
            timer.Tick += delegate { if (server.HasExited) Application.ExitThread(); };
            timer.Start();
            Application.Run();
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        bool background = Array.IndexOf(args, "--background") >= 0;
        Process server = null;
        try
        {
            using (var gate = new Mutex(false, @"Local\MeloPlayer.Start.5173"))
            {
                try { if (!gate.WaitOne(30000)) throw new TimeoutException("播放器启动超时。"); }
                catch (AbandonedMutexException) { }
                try
                {
                    if (!IsReady())
                    {
                        var root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
                        const string vite = @"node_modules\vite\bin\vite.js";
                        if (!File.Exists(Path.Combine(root, vite)))
                            throw new FileNotFoundException("请将 EXE 保留在项目 scripts 目录，并在项目根目录运行 npm ci。");
                        server = Process.Start(new ProcessStartInfo("node.exe", vite + " --port 5173 --strictPort")
                        {
                            WorkingDirectory = root,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        });
                        var elapsed = Stopwatch.StartNew();
                        while (!IsReady())
                        {
                            if (server.WaitForExit(150) || elapsed.ElapsedMilliseconds > 20000)
                                throw new Exception("启动失败。请检查 Node.js 和项目依赖，确认端口 5173 可用。");
                        }
                    }
                }
                finally { gate.ReleaseMutex(); }
            }
            if (!background) OpenPlayer();
            if (server != null) RunTray(server);
            return 0;
        }
        catch (Exception ex)
        {
            if (!background) MessageBox.Show(ex.Message, "Melo Player", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally
        {
            if (server != null)
            {
                try { if (!server.HasExited) server.Kill(); }
                catch (InvalidOperationException) { }
                server.Dispose();
            }
        }
    }
}
