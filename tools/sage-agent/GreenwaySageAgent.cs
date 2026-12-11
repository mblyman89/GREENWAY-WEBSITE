/*
 * Greenway Sage Agent  (A3)  -  Windows tray app that lives on the Sage 50 server.
 *
 * What it does: every ~60 s it asks the Greenway back office (outbound HTTPS
 * only) for a batch the owner approved in Sage Bridge -> "7b Sage agent",
 * posts each entry into Sage 50 through Sage's own SDK (Sage.Peachtree.API),
 * and reports every entry's result back. Nothing posts unless approved.
 *
 * Built per Sage's SDK rules (see README.md for sources):
 *  - .NET Framework 4.x, compiled x86 (the SDK is 32-bit).
 *  - Sage.Peachtree.API.Resolver.AssemblyInitializer.Initialize() FIRST.
 *  - PeachtreeSession.Begin(appId) -> CompanyList() -> VerifyAccess/RequestAccess
 *    -> Open(company) ; Close + End when done.
 *  - Runs as the logged-in Windows user who approved it in Sage (not a service).
 *  - Factory lists need .Load() after .List().
 *  - The approval is tied to this exact .exe: every rebuild = approve again once.
 *
 * Build: build.bat (uses csc.exe that ships with Windows; no Visual Studio).
 */
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Sage.Peachtree.API;

[assembly: AssemblyTitle("Greenway Sage Agent")]
[assembly: AssemblyProduct("Greenway Sage Agent")]
[assembly: AssemblyCompany("Greenway Marijuana")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace GreenwaySageAgent
{
    internal static class Program
    {
        public const string Version = "1.0.0";

        [STAThread]
        private static void Main()
        {
            bool created;
            using (var mutex = new Mutex(true, "Global\\GreenwaySageAgent", out created))
            {
                if (!created) { MessageBox.Show("Greenway Sage Agent is already running (see the tray icon).", "Greenway Sage Agent"); return; }
                try { Sage.Peachtree.API.Resolver.AssemblyInitializer.Initialize(); }
                catch (Exception ex) { Log.Write("AssemblyInitializer failed: " + ex.Message + " (is Sage 50 installed on this machine?)"); }
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                Application.EnableVisualStyles();
                Application.Run(new TrayApp());
            }
        }
    }

    // ------------------------------------------------------------------ config + log
    internal static class Paths
    {
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "GreenwaySageAgent");
        public static string Config { get { return Path.Combine(Dir, "config.json"); } }
        public static string LogFile { get { return Path.Combine(Dir, "log.txt"); } }
        public static string Ledger { get { return Path.Combine(Dir, "posted.txt"); } }
        static Paths() { Directory.CreateDirectory(Dir); }
    }

    internal static class Log
    {
        private static readonly object Gate = new object();
        public static void Write(string msg)
        {
            lock (Gate)
            {
                try
                {
                    var f = new FileInfo(Paths.LogFile);
                    if (f.Exists && f.Length > 2000000) { File.Copy(f.FullName, f.FullName + ".old", true); f.Delete(); }
                    File.AppendAllText(Paths.LogFile, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + msg + Environment.NewLine);
                }
                catch { }
            }
        }
    }

    internal class Config
    {
        public string Origin = "";
        public string KeyProtected = ""; // DPAPI (this Windows user only), base64
        public string AppId = "";
        public string Company = "";
        public int PollSeconds = 60;

        public string Key
        {
            get
            {
                if (string.IsNullOrEmpty(KeyProtected)) return "";
                try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(KeyProtected), null, DataProtectionScope.CurrentUser)); }
                catch { return ""; }
            }
            set { KeyProtected = Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(value), null, DataProtectionScope.CurrentUser)); }
        }

        public static Config Load()
        {
            try
            {
                if (!File.Exists(Paths.Config)) return new Config();
                var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(Paths.Config));
                var c = new Config();
                object v;
                if (d.TryGetValue("origin", out v)) c.Origin = Convert.ToString(v);
                if (d.TryGetValue("keyProtected", out v)) c.KeyProtected = Convert.ToString(v);
                if (d.TryGetValue("appId", out v)) c.AppId = Convert.ToString(v);
                if (d.TryGetValue("company", out v)) c.Company = Convert.ToString(v);
                if (d.TryGetValue("pollSeconds", out v)) c.PollSeconds = Math.Max(30, Convert.ToInt32(v));
                return c;
            }
            catch (Exception ex) { Log.Write("config.json unreadable: " + ex.Message); return new Config(); }
        }

        public void Save()
        {
            var d = new Dictionary<string, object> { { "origin", Origin }, { "keyProtected", KeyProtected }, { "appId", AppId }, { "company", Company }, { "pollSeconds", PollSeconds } };
            File.WriteAllText(Paths.Config, new JavaScriptSerializer().Serialize(d));
        }

        /// <summary>"GWSAGE1.https://host.example.com.KEY" -> origin + key.</summary>
        public bool ApplyPairingCode(string code)
        {
            code = (code ?? "").Trim();
            if (!code.StartsWith("GWSAGE1.")) return false;
            string rest = code.Substring(8);
            int dot = rest.LastIndexOf('.');
            if (dot < 9) return false;
            string origin = rest.Substring(0, dot), key = rest.Substring(dot + 1);
            if (!origin.StartsWith("https://") || key.Length < 43) return false;
            Origin = origin.TrimEnd('/');
            Key = key;
            return true;
        }
    }

    internal static class Json
    {
        /// <summary>JavaScriptSerializer gives arrays as ArrayList/object[]; normalize to a list of objects.</summary>
        public static List<Dictionary<string, object>> Items(object v)
        {
            var list = new List<Dictionary<string, object>>();
            var en = v as System.Collections.IEnumerable;
            if (en != null) foreach (object o in en) { var d = o as Dictionary<string, object>; if (d != null) list.Add(d); }
            return list;
        }
    }

    // ------------------------------------------------------------------ back office HTTP
    internal static class Api
    {
        public static Dictionary<string, object> Post(Config cfg, string path, object body)
        {
            var req = (HttpWebRequest)WebRequest.Create(cfg.Origin + path);
            req.Method = "POST";
            req.ContentType = "application/json";
            req.Timeout = 60000;
            req.Headers["Authorization"] = "Bearer " + cfg.Key;
            byte[] bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Serialize(body));
            using (var s = req.GetRequestStream()) s.Write(bytes, 0, bytes.Length);
            try
            {
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var r = new StreamReader(resp.GetResponseStream())) return Parse(r.ReadToEnd());
            }
            catch (WebException wex)
            {
                var er = wex.Response as HttpWebResponse;
                if (er == null) throw;
                string text;
                using (var r = new StreamReader(er.GetResponseStream())) text = r.ReadToEnd();
                throw new InvalidOperationException("Back office answered " + (int)er.StatusCode + ": " + text);
            }
        }

        private static Dictionary<string, object> Parse(string json)
        {
            return new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<Dictionary<string, object>>(json);
        }
    }

    // ------------------------------------------------------------------ Sage SDK
    internal class SageLink : IDisposable
    {
        private PeachtreeSession _session;
        private Company _company;
        private Dictionary<string, Account> _accounts;
        private Dictionary<string, Customer> _customers;
        public string CompanyName = "";

        public void Open(Config cfg)
        {
            if (string.IsNullOrEmpty(cfg.AppId)) throw new InvalidOperationException("No Sage application ID in Settings. Paste the ID Sage emailed you.");
            _session = new PeachtreeSession();
            _session.Begin(cfg.AppId);
            CompanyIdentifierList list = _session.CompanyList();
            CompanyIdentifier target = null;
            var names = new List<string>();
            foreach (CompanyIdentifier c in list)
            {
                names.Add(c.CompanyName);
                if (string.Equals(c.CompanyName.Trim(), (cfg.Company ?? "").Trim(), StringComparison.OrdinalIgnoreCase)) target = c;
            }
            if (target == null && list.Count == 1 && string.IsNullOrEmpty(cfg.Company)) target = list[0];
            if (target == null) throw new InvalidOperationException("Sage company \"" + cfg.Company + "\" not found. Companies on this machine: " + string.Join(", ", names.ToArray()));

            AuthorizationResult auth = _session.VerifyAccess(target);
            if (auth != AuthorizationResult.Granted) auth = _session.RequestAccess(target);
            if (auth != AuthorizationResult.Granted) throw new InvalidOperationException(AuthMessage(auth, target.CompanyName));
            _company = _session.Open(target);
            CompanyName = target.CompanyName;
        }

        public static string AuthMessage(AuthorizationResult auth, string company)
        {
            switch (auth)
            {
                case AuthorizationResult.Pending:
                    return "Sage authorization pending for \"" + company + "\": in Sage do File > Close Company, reopen it as an administrator, choose Always Allow Access for Greenway Sage Agent, then Check Sage access.";
                case AuthorizationResult.Denied:
                    return "Sage authorization denied for \"" + company + "\": Maintain > Users > Set Up Security, SDK Data Access = Full; Options > Global > Sage Partners = Medium; then approve again.";
                default:
                    return "Sage authorization not granted (" + auth + ") for \"" + company + "\". Close and reopen the company in Sage as an administrator and approve Greenway Sage Agent.";
            }
        }

        private Account AccountById(string id)
        {
            if (_accounts == null)
            {
                _accounts = new Dictionary<string, Account>(StringComparer.OrdinalIgnoreCase);
                AccountList list = _company.Factories.AccountFactory.List();
                list.Load();
                foreach (Account a in list) if (!string.IsNullOrEmpty(a.ID) && !_accounts.ContainsKey(a.ID)) _accounts[a.ID] = a;
            }
            Account found;
            if (_accounts.TryGetValue((id ?? "").Trim(), out found)) return found;
            throw new InvalidOperationException("Sage account \"" + id + "\" was not found in the chart of accounts.");
        }

        private Customer CustomerById(string id)
        {
            if (_customers == null)
            {
                _customers = new Dictionary<string, Customer>(StringComparer.OrdinalIgnoreCase);
                CustomerList list = _company.Factories.CustomerFactory.List();
                list.Load();
                foreach (Customer c in list) if (!string.IsNullOrEmpty(c.ID) && !_customers.ContainsKey(c.ID)) _customers[c.ID] = c;
            }
            Customer found;
            if (_customers.TryGetValue((id ?? "").Trim(), out found)) return found;
            throw new InvalidOperationException("Sage customer \"" + id + "\" was not found (Maintain > Customers/Prospects).");
        }

        private static DateTime Day(object v) { return DateTime.ParseExact(Convert.ToString(v), "yyyy-MM-dd", CultureInfo.InvariantCulture); }
        private static decimal Dec(object v) { return Convert.ToDecimal(v, CultureInfo.InvariantCulture); }
        private static string Str(Dictionary<string, object> d, string k, int max)
        {
            object v; string s = d.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : "";
            return s.Length > max ? s.Substring(0, max) : s;
        }

        public void PostJournal(Dictionary<string, object> e)
        {
            GeneralJournalEntry gje = _company.Factories.GeneralJournalEntryFactory.Create();
            gje.Date = Day(e["date"]);
            gje.ReferenceNumber = Str(e, "reference", 20);
            foreach (Dictionary<string, object> l in Json.Items(e["lines"]))
            {
                GeneralJournalEntryLine line = gje.AddLine();
                line.AccountReference = AccountById(Str(l, "account", 15)).Key;
                line.Description = Str(l, "description", 160);
                line.Amount = Dec(l["amount"]); // + debit / - credit (same as the import file)
            }
            gje.Save();
        }

        public void PostReceipt(Dictionary<string, object> e)
        {
            Receipt rc = _company.Factories.ReceiptFactory.Create();
            rc.CustomerReference = CustomerById(Str(e, "customerId", 20)).Key;
            rc.AccountReference = AccountById(Str(e, "cashAccount", 15)).Key;
            rc.Date = Day(e["date"]);
            rc.ReferenceNumber = Str(e, "reference", 20);
            string method = Str(e, "paymentMethod", 20);
            if (method.Length > 0) rc.PaymentMethod = method;
            foreach (Dictionary<string, object> l in Json.Items(e["lines"]))
            {
                ReceiptSalesLine line = rc.AddSalesLine();
                line.AccountReference = AccountById(Str(l, "account", 15)).Key;
                line.Description = Str(l, "description", 160);
                line.Quantity = Dec(l["quantity"]);
                line.UnitPrice = Dec(l["unitPrice"]);
                line.SalesTaxType = Convert.ToInt32(l["taxType"], CultureInfo.InvariantCulture);
                line.Amount = Dec(l["sdkAmount"]); // set LAST so quantity/price never recalculates it
            }
            decimal expected = Dec(e["total"]);
            if (Math.Abs(rc.Amount - expected) > 0.005m)
                throw new InvalidOperationException("Total mismatch: Sage computed " + rc.Amount.ToString("0.00", CultureInfo.InvariantCulture) + " but the batch says " + expected.ToString("0.00", CultureInfo.InvariantCulture) + " (Sage likely added sales tax from the customer's tax code). Not saved.");
            rc.Save();
        }

        public static string Friendly(Exception ex)
        {
            if (ex is TargetInvocationException && ex.InnerException != null) ex = ex.InnerException;
            string n = ex.GetType().Name;
            if (n == "ValidationException") return "Sage rejected the data (ValidationException): " + ex.Message;
            if (n == "RecordInUseException") return "Record in use in Sage (RecordInUseException): close that window in Sage. " + ex.Message;
            if (n.Contains("License")) return "No Sage license free (" + n + "): " + ex.Message;
            if (n.Contains("ExclusiveAccess") || n.Contains("SharedAccess")) return "Company locked (" + n + "): finish the single-user task in Sage. " + ex.Message;
            if (n.Contains("ApplicationIdentifier")) return "Sage application ID problem (" + n + "): " + ex.Message;
            if (n == "InadequatePermissionException") return "Sage user lacks SDK Data Access (InadequatePermissionException): " + ex.Message;
            return ex is InvalidOperationException ? ex.Message : n + ": " + ex.Message;
        }

        public void Dispose()
        {
            try { if (_company != null && !_company.IsClosed) _session.Close(_company); } catch { }
            try { if (_session != null) { _session.End(); _session.Dispose(); } } catch { }
            _company = null; _session = null; _accounts = null; _customers = null;
        }
    }

    // ------------------------------------------------------------------ worker (one STA thread does ALL Sage work)
    internal class Worker
    {
        private readonly AutoResetEvent _wake = new AutoResetEvent(false);
        private volatile bool _checkAccess;
        private volatile bool _stop;
        public volatile string Status = "Starting...";
        public bool SageOk;
        public event Action<string, bool> Notify;
        private Dictionary<string, object> _lastSage;

        public void Start()
        {
            var t = new Thread(Loop) { IsBackground = true, Name = "SageWorker" };
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
        }
        public void PostNow() { _wake.Set(); }
        public void CheckAccess() { _checkAccess = true; _wake.Set(); }
        public void Stop() { _stop = true; _wake.Set(); }

        private void Loop()
        {
            int backoff = 0;
            while (!_stop)
            {
                Config cfg = Config.Load();
                int wait = cfg.PollSeconds;
                try
                {
                    if (string.IsNullOrEmpty(cfg.Origin) || string.IsNullOrEmpty(cfg.Key)) { Status = "Not paired: open Settings and paste the pairing code."; }
                    else
                    {
                        if (_checkAccess || _lastSage == null) { _checkAccess = false; ProbeSage(cfg); }
                        var answer = Api.Post(cfg, "/api/sage-agent/next", new Dictionary<string, object> { { "version", Program.Version }, { "status", _lastSage } });
                        backoff = 0;
                        object job;
                        if (answer.TryGetValue("job", out job) && job is Dictionary<string, object>) { RunJob(cfg, (Dictionary<string, object>)job); wait = 5; }
                        else Status = "Idle - " + (SageOk ? "Sage OK" : "Sage NOT ready") + " - checked " + DateTime.Now.ToString("t");
                    }
                }
                catch (Exception ex)
                {
                    backoff = Math.Min(backoff == 0 ? 60 : backoff * 2, 600);
                    wait = backoff;
                    Status = "Cannot reach the back office (retry in " + wait + " s): " + ex.Message;
                    Log.Write(Status);
                }
                _wake.WaitOne(TimeSpan.FromSeconds(wait));
            }
        }

        private void ProbeSage(Config cfg)
        {
            using (var sage = new SageLink())
            {
                try
                {
                    sage.Open(cfg);
                    SageOk = true;
                    _lastSage = new Dictionary<string, object> { { "ok", true }, { "company", sage.CompanyName }, { "message", "Connected" } };
                    Log.Write("Sage access OK: " + sage.CompanyName);
                    Fire("Sage access OK: " + sage.CompanyName, false);
                }
                catch (Exception ex)
                {
                    SageOk = false;
                    string m = SageLink.Friendly(ex);
                    _lastSage = new Dictionary<string, object> { { "ok", false }, { "company", cfg.Company }, { "message", m } };
                    Log.Write("Sage access FAILED: " + m);
                    Fire(m, true);
                }
            }
        }

        private static HashSet<string> LoadLedger()
        {
            var set = new HashSet<string>();
            if (File.Exists(Paths.Ledger)) foreach (var l in File.ReadAllLines(Paths.Ledger)) set.Add(l.Trim());
            return set;
        }

        private void RunJob(Config cfg, Dictionary<string, object> job)
        {
            string id = Convert.ToString(job["id"]);
            string kind = Convert.ToString(job["kind"]);
            var entries = Json.Items(job["entries"]);
            var ledger = LoadLedger();
            var results = new List<Dictionary<string, object>>();
            Status = "Posting batch (" + entries.Count + " entries)...";
            Log.Write("Job " + id + " (" + kind + ", " + entries.Count + " entries) claimed");
            using (var sage = new SageLink())
            {
                try { sage.Open(cfg); SageOk = true; }
                catch (Exception ex)
                {
                    SageOk = false;
                    string m = SageLink.Friendly(ex);
                    _lastSage = new Dictionary<string, object> { { "ok", false }, { "company", cfg.Company }, { "message", m } };
                    Log.Write("Job " + id + " fatal: " + m);
                    Api.Post(cfg, "/api/sage-agent/report", new Dictionary<string, object> { { "jobId", id }, { "fatal", m } });
                    Fire("Batch not posted: " + m, true);
                    return;
                }
                int ok = 0, bad = 0;
                foreach (Dictionary<string, object> e in entries)
                {
                    int i = Convert.ToInt32(e["i"]);
                    string key = id + ":" + i;
                    // Already in Sage (server says so, or this PC saved it before a lost report): never post twice.
                    if ((e.ContainsKey("done") && Convert.ToBoolean(e["done"])) || ledger.Contains(key)) { results.Add(R(i, true, null)); ok++; continue; }
                    try
                    {
                        if (kind == "journal") sage.PostJournal(e); else sage.PostReceipt(e);
                        File.AppendAllText(Paths.Ledger, key + Environment.NewLine);
                        results.Add(R(i, true, null)); ok++;
                    }
                    catch (Exception ex)
                    {
                        string m = SageLink.Friendly(ex);
                        Log.Write("Job " + id + " entry #" + (i + 1) + " (" + Convert.ToString(e["reference"]) + " " + Convert.ToString(e["date"]) + "): " + m);
                        results.Add(R(i, false, m)); bad++;
                    }
                }
                _lastSage = new Dictionary<string, object> { { "ok", true }, { "company", sage.CompanyName }, { "message", "Connected" } };
                Api.Post(cfg, "/api/sage-agent/report", new Dictionary<string, object> { { "jobId", id }, { "results", results } });
                string summary = "Batch done: " + ok + " posted" + (bad > 0 ? ", " + bad + " failed (see Sage Bridge > Sage agent)" : "");
                Log.Write("Job " + id + " " + summary);
                Status = summary;
                Fire(summary, bad > 0);
            }
        }

        private static Dictionary<string, object> R(int i, bool ok, string err)
        {
            var d = new Dictionary<string, object> { { "i", i }, { "ok", ok } };
            if (err != null) d["error"] = err;
            return d;
        }

        private void Fire(string msg, bool warn) { var h = Notify; if (h != null) h(msg, warn); }
    }

    // ------------------------------------------------------------------ tray UI
    internal class TrayApp : ApplicationContext
    {
        private readonly NotifyIcon _icon;
        private readonly Worker _worker = new Worker();
        private readonly SynchronizationContext _ui;
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

        public TrayApp()
        {
            _ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
            var menu = new ContextMenuStrip();
            menu.Items.Add("Status", null, delegate { MessageBox.Show(_worker.Status, "Greenway Sage Agent " + Program.Version); });
            menu.Items.Add("Check Sage access", null, delegate { _worker.CheckAccess(); Balloon("Checking Sage access... (if Sage asks, choose Always Allow)", false); });
            menu.Items.Add("Post approved batches now", null, delegate { _worker.PostNow(); });
            menu.Items.Add("Settings...", null, delegate { new SettingsForm().ShowDialog(); _worker.CheckAccess(); });
            menu.Items.Add("Open log", null, delegate { try { System.Diagnostics.Process.Start("notepad.exe", Paths.LogFile); } catch { } });
            var auto = new ToolStripMenuItem("Start when I sign in") { Checked = AutoStart() };
            auto.Click += delegate { SetAutoStart(!auto.Checked); auto.Checked = AutoStart(); };
            menu.Items.Add(auto);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit", null, delegate { _worker.Stop(); _icon.Visible = false; ExitThread(); });
            _icon = new NotifyIcon { Icon = SystemIcons.Application, Text = "Greenway Sage Agent", ContextMenuStrip = menu, Visible = true };
            _icon.DoubleClick += delegate { MessageBox.Show(_worker.Status, "Greenway Sage Agent " + Program.Version); };
            _worker.Notify += (m, w) => _ui.Post(_ => Balloon(m, w), null);
            Log.Write("Agent " + Program.Version + " started as " + Environment.UserDomainName + "\\" + Environment.UserName);
            if (string.IsNullOrEmpty(Config.Load().Origin)) new SettingsForm().ShowDialog();
            _worker.Start();
        }

        private void Balloon(string text, bool warn)
        {
            _icon.ShowBalloonTip(8000, "Greenway Sage Agent", text.Length > 250 ? text.Substring(0, 250) : text, warn ? ToolTipIcon.Warning : ToolTipIcon.Info);
        }

        private static bool AutoStart()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue("GreenwaySageAgent") != null;
        }
        private static void SetAutoStart(bool on)
        {
            using (var k = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (on) k.SetValue("GreenwaySageAgent", "\"" + Application.ExecutablePath + "\"");
                else k.DeleteValue("GreenwaySageAgent", false);
            }
        }
    }

    internal class SettingsForm : Form
    {
        public SettingsForm()
        {
            Config cfg = Config.Load();
            Text = "Greenway Sage Agent - Settings";
            Width = 620; Height = 330; FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            int y = 15;
            var pairing = Field("Pairing code (from Sage Bridge > 7b Sage agent; leave blank to keep)", "", ref y);
            var appId = Field("Sage application ID (from Sage's SDK email)", cfg.AppId, ref y);
            var company = Field("Sage company name (exactly as Sage shows it)", cfg.Company, ref y);
            var paired = new Label { Left = 15, Top = y, Width = 580, Text = string.IsNullOrEmpty(cfg.Origin) ? "Not paired yet." : "Paired with " + cfg.Origin };
            Controls.Add(paired); y += 30;
            var list = new Button { Left = 15, Top = y, Width = 180, Text = "List Sage companies" };
            list.Click += delegate
            {
                try
                {
                    var s = new PeachtreeSession();
                    var names = new List<string>();
                    try
                    {
                        s.Begin(appId.Text.Trim());
                        foreach (CompanyIdentifier c in s.CompanyList()) names.Add(c.CompanyName);
                    }
                    finally { try { s.End(); s.Dispose(); } catch { } }
                    MessageBox.Show(names.Count == 0 ? "No companies found." : string.Join(Environment.NewLine, names.ToArray()), "Sage companies on this machine");
                }
                catch (Exception ex) { MessageBox.Show(SageLink.Friendly(ex), "Could not list companies"); }
            };
            var save = new Button { Left = 420, Top = y, Width = 80, Text = "Save" };
            save.Click += delegate
            {
                if (pairing.Text.Trim().Length > 0 && !cfg.ApplyPairingCode(pairing.Text)) { MessageBox.Show("That pairing code is not valid. Copy the whole code starting with GWSAGE1."); return; }
                cfg.AppId = appId.Text.Trim();
                cfg.Company = company.Text.Trim();
                cfg.Save();
                Log.Write("Settings saved (company \"" + cfg.Company + "\", paired with " + cfg.Origin + ")");
                Close();
            };
            var cancel = new Button { Left = 510, Top = y, Width = 80, Text = "Cancel" };
            cancel.Click += delegate { Close(); };
            Controls.Add(list); Controls.Add(save); Controls.Add(cancel);
        }

        private TextBox Field(string label, string value, ref int y)
        {
            Controls.Add(new Label { Left = 15, Top = y, Width = 580, Text = label });
            var t = new TextBox { Left = 15, Top = y + 20, Width = 575, Text = value };
            Controls.Add(t);
            y += 55;
            return t;
        }
    }
}
