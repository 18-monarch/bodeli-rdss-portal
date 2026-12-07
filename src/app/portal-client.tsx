"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { authClient } from "@/lib/auth-client";
import LanguageSwitcher from "@/components/language-switcher";
import { localizeNode, type Language } from "@/lib/i18n";
import type { MaterialCategory, MaterialInput } from "@/lib/materials";

type User = { email: string; displayName: string; role: "DIVISION_ADMIN" | "SDN_STAFF"; sdnId: string | null; sdnName: string | null; preferredLanguage: Language };
type Catalog = {
  projects: { id: string; name: string; budget_rupees: string }[];
  components: { id: string; project_id: string; name: string }[];
  sdns: { id: string; name: string }[];
};
type Overview = {
  range: { period: string; label: string };
  totals: { ts_count: number; amount_rupees: string };
  sdns: { id: string; name: string; ts_count: number; amount_rupees: string; work_line_count: number; feeder_count: number }[];
  materials: { sdn_id: string; sdn_name: string; category: string; unit: string; quantity: string; ts_count: number }[];
  components: { project_id: string; project_name: string; component_id: string; component_name: string; sdn_id: string; sdn_name: string; ts_count: number; amount_rupees: string; work_line_count: number }[];
};
type RecordItem = {
  id: string; sdn_id: string; sdn_name: string; ts_number: string; ts_date: string;
  amount_rupees: string; project_id: string; project_name: string; tc_capacity_text: string | null;
  tc_capacity_upper_kva: string | null; notes: string | null; confirmed_at: string;
  work_lines: { id: string; type: string; name: string; remarks: string | null }[];
  materials: { id: string; category: string; specification: string; quantity: string; unit: string; input_quantity: string | null; input_unit: string | null }[];
  components: { id: string; name: string; project_id: string }[];
};
type Staff = { id: string; official_email: string; display_name: string; role: string; sdn_id: string | null; sdn_name: string | null; is_active: boolean; must_change_password: boolean };
type Audit = { id: string; action: string; entity_type: string; entity_id: string; reason: string | null; created_at: string; actor_name: string; actor_email: string };
type WorkInput = { type: "FEEDER" | "WORK_LINE"; name: string; remarks: string };
type FormState = {
  sdnId: string; tsNumber: string; tsDate: string; amountRupees: string; projectId: string;
  tcCapacityText: string; notes: string;
};
type Period = "day" | "week" | "month" | "all";

const categories: { value: MaterialCategory; label: string }[] = [
  { value: "HT_OVERHEAD", label: "HT Overhead Conductor" },
  { value: "DODP", label: "DODP" },
  { value: "HT_ABC", label: "HT ABC" },
  { value: "LT_ABC_CONVERSION", label: "LT ABC Conversion" },
  { value: "LT_LINE_NEW_AUG", label: "LT Line New / Augmentation" },
];
const todayIST = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const currentISOWeek = (dateText: string) => {
  const date = new Date(dateText + "T00:00:00Z");
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const firstDay = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDay + 3);
  return 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86400000));
};
const localeFor = (language: Language) => language === "hi" ? "hi-IN" : language === "gu" ? "gu-IN" : "en-IN";
const money = (value: string | number, language: Language) => new Intl.NumberFormat(localeFor(language), { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value || 0));
const number = (value: string | number, language: Language) => new Intl.NumberFormat(localeFor(language), { maximumFractionDigits: 2 }).format(Number(value || 0));
const humanDate = (value: string, language: Language) => value ? new Date(value).toLocaleDateString(localeFor(language), { day: "2-digit", month: "short", year: "numeric" }) : "—";
const humanDateTime = (value: string, language: Language) => value ? new Date(value).toLocaleString(localeFor(language), { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const categoryName = (value: string) => categories.find((item) => item.value === value)?.label || value.replaceAll("_", " ");

export default function PortalClient({ initialUser }: { initialUser: User }) {
  const [tab, setTab] = useState("Dashboard");
  const [user] = useState(initialUser);
  const [language, setLanguage] = useState<Language>(initialUser.preferredLanguage || "en");
  const [period, setPeriod] = useState<Period>("all");
  const [date, setDate] = useState(todayIST());
  const [year, setYear] = useState(Number(todayIST().slice(0, 4)));
  const [week, setWeek] = useState(currentISOWeek(todayIST()));
  const [month, setMonth] = useState(Number(todayIST().slice(5, 7)));
  const [overview, setOverview] = useState<Overview | null>(null);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [catalog, setCatalog] = useState<Catalog>({ projects: [], components: [], sdns: [] });
  const [staff, setStaff] = useState<Staff[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<RecordItem | null>(null);
  const [attachments, setAttachments] = useState<{ id: string; file_name: string; mime_type: string; byte_size: number }[]>([]);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [adminReason, setAdminReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [newStaff, setNewStaff] = useState({ email: "", displayName: "", sdnId: "" });
  const [issuedCredential, setIssuedCredential] = useState<{ email: string; password: string } | null>(null);
  const [form, setForm] = useState<FormState>({
    sdnId: initialUser.sdnId || "", tsNumber: "", tsDate: todayIST(), amountRupees: "",
    projectId: "", tcCapacityText: "", notes: "",
  });
  const [componentIds, setComponentIds] = useState<string[]>([]);
  const [workLines, setWorkLines] = useState<WorkInput[]>([
    { type: "FEEDER", name: "", remarks: "" },
    { type: "WORK_LINE", name: "", remarks: "" },
  ]);
  const [materials, setMaterials] = useState<MaterialInput[]>([]);

  const isAdmin = user.role === "DIVISION_ADMIN";
  const activeComponents = useMemo(
    () => catalog.components.filter((item) => item.project_id === form.projectId),
    [catalog.components, form.projectId],
  );

  const queryString = useCallback(() => {
    const params = new URLSearchParams({ period });
    if (period === "day") params.set("date", date);
    if (period === "week") { params.set("year", String(year)); params.set("week", String(week)); }
    if (period === "month") { params.set("year", String(year)); params.set("month", String(month)); }
    return params.toString();
  }, [period, date, year, week, month]);

  const refresh = useCallback(async () => {
    try {
      const [catalogResponse, overviewResponse, registerResponse] = await Promise.all([
        fetch("/api/catalog", { cache: "no-store" }),
        fetch("/api/overview?" + queryString(), { cache: "no-store" }),
        fetch("/api/ts?" + queryString() + "&search=" + encodeURIComponent(search), { cache: "no-store" }),
      ]);
      if (catalogResponse.status === 401 || overviewResponse.status === 401 || registerResponse.status === 401) {
        window.location.assign("/login"); return;
      }
      if (!catalogResponse.ok || !overviewResponse.ok || !registerResponse.ok) throw new Error("Some portal data could not be refreshed.");
      const [catalogJson, overviewJson, registerJson] = await Promise.all([
        catalogResponse.json(), overviewResponse.json(), registerResponse.json(),
      ]);
      setCatalog(catalogJson);
      setOverview(overviewJson);
      setRecords(registerJson.records || []);
      if (!form.projectId && catalogJson.projects?.length) setForm((old) => ({ ...old, projectId: catalogJson.projects[0].id }));
      if (isAdmin && tab === "Staff Access") {
        const res = await fetch("/api/admin/access", { cache: "no-store" });
        if (res.ok) setStaff((await res.json()).users || []);
      }
      if (isAdmin && tab === "Audit Log") {
        const res = await fetch("/api/audit", { cache: "no-store" });
        if (res.ok) setAudit((await res.json()).audit || []);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "A temporary connection issue occurred.");
    } finally {
      setLoading(false);
    }
  }, [queryString, search, isAdmin, tab, form.projectId]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (selected) {
      setEditAmount(String(selected.amount_rupees));
      setEditDate(String(selected.ts_date).slice(0, 10));
      setEditNotes(selected.notes || "");
      setAdminReason("");
      fetch("/api/ts/" + selected.id + "/attachments", { cache: "no-store" })
        .then((res) => res.ok ? res.json() : { attachments: [] })
        .then((json) => setAttachments(json.attachments || []))
        .catch(() => setAttachments([]));
    } else {
      setAttachments([]);
      setUploadFile(null);
    }
  }, [selected]);

  function notify(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(""), 3500);
  }

  async function changeLanguage(nextLanguage: Language) {
    if (nextLanguage === language) return;
    try {
      const response = await fetch("/api/account/language", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: nextLanguage }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || "Language preference could not be saved.");
      setLanguage(nextLanguage);
      notify("Language preference saved.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Language preference could not be saved.");
    }
  }

  async function logout() {
    await authClient.signOut();
    window.location.assign("/login");
  }

  function setFormValue<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((old) => ({ ...old, [key]: value }));
    if (key === "projectId") setComponentIds([]);
  }

  function updateWork(index: number, patch: Partial<WorkInput>) {
    setWorkLines((old) => old.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  function updateMaterial(index: number, patch: Partial<MaterialInput>) {
    setMaterials((old) => old.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  async function saveTs() {
    setBusy(true); setError("");
    try {
      const payload = {
        ...form,
        amountRupees: Number(form.amountRupees),
        componentIds,
        workLines,
        materials: materials.filter((item) => item.specification.trim() && Number(item.quantity) > 0),
      };
      const response = await fetch("/api/ts", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "TS could not be saved.");
      setConfirmOpen(false);
      setForm({ sdnId: user.sdnId || "", tsNumber: "", tsDate: todayIST(), amountRupees: "", projectId: catalog.projects[0]?.id || "", tcCapacityText: "", notes: "" });
      setComponentIds([]);
      setWorkLines([{ type: "FEEDER", name: "", remarks: "" }, { type: "WORK_LINE", name: "", remarks: "" }]);
      setMaterials([]);
      setTab("TS Register");
      notify("TS " + json.record.ts_number + " confirmed and saved.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "TS could not be saved.");
      setConfirmOpen(false);
    } finally { setBusy(false); }
  }

  async function exportExcel() {
    const response = await fetch("/api/reports/export?" + queryString());
    if (!response.ok) {
      const json = await response.json().catch(() => ({}));
      notify(json.error || "Excel export failed.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const disposition = response.headers.get("Content-Disposition") || "";
    const downloadName = /filename="([^"]+)"/i.exec(disposition)?.[1] || "Bodeli_RDSS_Report.xlsx";
    link.download = downloadName;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }

  async function uploadAttachment() {
    if (!selected || !uploadFile) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", uploadFile);
      const response = await fetch("/api/ts/" + selected.id + "/attachments", { method: "POST", body: formData });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Upload failed.");
      setAttachments((old) => [json.attachment, ...old]);
      setUploadFile(null);
      notify("TS copy attached.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Attachment could not be uploaded.");
    } finally { setBusy(false); }
  }

  async function adminEdit() {
    if (!selected) return;
    setBusy(true);
    try {
      const response = await fetch("/api/ts/" + selected.id, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountRupees: Number(editAmount), tsDate: editDate, notes: editNotes, reason: adminReason }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Correction failed.");
      setSelected(null); notify("Correction saved with an audit entry."); await refresh();
    } catch (err) { notify(err instanceof Error ? err.message : "Correction failed."); }
    finally { setBusy(false); }
  }

  async function adminDelete() {
    if (!selected) return;
    if (adminReason.trim().length < 5) { notify("Enter a deletion reason (at least 5 characters)."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/ts/" + selected.id, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: adminReason }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Delete failed.");
      setSelected(null); notify("TS entry soft-deleted and audit-logged."); await refresh();
    } catch (err) { notify(err instanceof Error ? err.message : "Delete failed."); }
    finally { setBusy(false); }
  }

  async function addStaff(event: React.FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      const response = await fetch("/api/admin/access", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(newStaff),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Access could not be granted.");
      setNewStaff({ email: "", displayName: "", sdnId: "" });
      setIssuedCredential({ email: json.user.official_email, password: json.temporaryPassword });
      notify("Access updated. Copy the temporary password and share it securely.");
      await refresh();
    } catch (err) { notify(err instanceof Error ? err.message : "Access could not be granted."); }
    finally { setBusy(false); }
  }

  async function resetStaffPassword(item: Staff) {
    if (!item.sdn_id) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: item.official_email, displayName: item.display_name, sdnId: item.sdn_id }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Credential reset failed.");
      setIssuedCredential({ email: json.user.official_email, password: json.temporaryPassword });
      notify("A new temporary password was issued. Share it securely.");
      await refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Credential reset failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyTemporaryPassword() {
    if (!issuedCredential) return;
    try {
      await navigator.clipboard.writeText(issuedCredential.password);
      notify("Temporary password copied.");
    } catch {
      notify("Clipboard access was blocked. Select and copy the password manually.");
    }
  }

  async function toggleStaff(item: Staff) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/access", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.is_active }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Access could not be changed.");
      notify(item.is_active ? "Staff access revoked." : "Staff access re-enabled.");
      await refresh();
    } catch (err) { notify(err instanceof Error ? err.message : "Access update failed."); }
    finally { setBusy(false); }
  }

  const navItems = ["Dashboard", "New TS", "TS Register", "Reports", ...(isAdmin ? ["Staff Access", "Audit Log"] : [])];
  const totalAmount = overview?.totals.amount_rupees || "0";
  const maxCount = Math.max(1, ...(overview?.sdns.map((item) => Number(item.ts_count)) || [1]));
  const sdnSummary = overview?.sdns || [];
  const componentSummaries = useMemo(() => {
    const groups = new Map<string, {
      project_id: string;
      project_name: string;
      component_id: string;
      component_name: string;
      rows: Overview["components"];
      ts_count: number;
      amount_rupees: number;
      work_line_count: number;
    }>();
    for (const item of overview?.components || []) {
      const key = item.project_id + ":" + item.component_id;
      let group = groups.get(key);
      if (!group) {
        group = {
          project_id: item.project_id,
          project_name: item.project_name,
          component_id: item.component_id,
          component_name: item.component_name,
          rows: [],
          ts_count: 0,
          amount_rupees: 0,
          work_line_count: 0,
        };
        groups.set(key, group);
      }
      group.rows.push(item);
      group.ts_count += Number(item.ts_count || 0);
      group.amount_rupees += Number(item.amount_rupees || 0);
      group.work_line_count += Number(item.work_line_count || 0);
    }
    return Array.from(groups.values());
  }, [overview?.components]);

  return localizeNode((
    <main className="app-shell" lang={language}>
      <header className="topbar">
        <div className="top-brand">
          <div className="brand-mark">B</div>
          <div><strong>Bodeli RDSS Portal</strong><small>DIVISION PROGRESS WORKSPACE</small></div>
        </div>
        <div className="top-actions">
          <span className="role-chip">{isAdmin ? "DIVISION ADMIN" : user.sdnName?.toUpperCase() + " SDN"}</span>
          <div className="user-meta"><strong>{user.displayName}</strong><span>{user.email}</span></div>
          <LanguageSwitcher language={language} onChange={(next) => void changeLanguage(next)} />
          <button className="logout-btn" onClick={logout}>Sign out</button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="side-label">WORKSPACE</div>
          <nav className="nav-list">
            {navItems.map((item) => (
              <button key={item} className={"nav-btn " + (tab === item ? "active" : "")} onClick={() => setTab(item)}>
                <span className="nav-dot" />{item}
              </button>
            ))}
          </nav>
          <div className="sidebar-note">
            <strong>Live portal data</strong><br />
            Confirmed TS entries refresh automatically. Only Division Admin can correct or soft-delete saved records.
          </div>
        </aside>

        <section className="main-content">
          <div className="page-heading">
            <div>
              <h1>{tab === "Dashboard" ? (isAdmin ? "Cumulative Summary" : "My SDN Summary") : tab}</h1>
              <p>{tab === "Dashboard" ? (isAdmin ? "Division-wide progress and SDN-wise performance for " : "Your SDN's progress for ") + (overview?.range.label || "the selected period") + "." :
                tab === "New TS" ? "Enter a TS record, review all details, then confirm and save." :
                tab === "TS Register" ? "Confirmed entries available to your role and SDN access." :
                tab === "Reports" ? "Export period-filtered register and cumulative summaries." :
                tab === "Staff Access" ? "Grant, reassign or revoke access for SDN staff." : "Administrative record of changes and access actions."}</p>
            </div>
            <div className="heading-actions">
              {tab !== "New TS" && <button className="ghost-btn" onClick={() => void refresh()}>↻ Refresh</button>}
              {(tab === "Dashboard" || tab === "Reports") && <button className="primary-small" onClick={() => void exportExcel()}>↓ {isAdmin ? "Download Division Excel" : "Download My SDN Excel"}</button>}
            </div>
          </div>

          <div className="filter-bar">
            <div className="period-switch">
              {(["day", "week", "month", "all"] as Period[]).map((item) => (
                <button key={item} className={period === item ? "selected" : ""} onClick={() => setPeriod(item)}>
                  {item === "all" ? "All Time" : item[0].toUpperCase() + item.slice(1)}
                </button>
              ))}
            </div>
            {period === "day" && <label className="filter-control">Date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
            {period === "week" && <>
              <label className="filter-control">Year <input type="number" min="2020" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value))} /></label>
              <label className="filter-control">ISO Week <input type="number" min="1" max="53" value={week} onChange={(e) => setWeek(Math.max(1, Math.min(53, Number(e.target.value))))} /></label>
            </>}
            {period === "month" && <>
              <label className="filter-control">Year <input type="number" min="2020" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value))} /></label>
              <label className="filter-control">Month <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(Date.UTC(2020, i, 1)).toLocaleDateString(localeFor(language), { month: "long", timeZone: "UTC" })}</option>)}</select></label>
            </>}
            <span className="inline-note">All reporting periods use confirmation time in IST.</span>
          </div>

          {error && <p className="notice error-notice">{error}</p>}
          {toast && <p className="notice success-notice">{toast}</p>}

          {tab === "Dashboard" && (
            <>
              <div className="metric-grid">
                <div className="metric-card"><div className="metric-label">Confirmed TS Records</div><div className="metric-value">{number(overview?.totals.ts_count || 0, language)}</div><div className="metric-sub">{isAdmin ? "Across the division" : "Within your assigned SDN"}</div></div>
                <div className="metric-card"><div className="metric-label">Total TS Amount</div><div className="metric-value">{money(totalAmount, language)}</div><div className="metric-sub">{overview?.range.label || "All time"}</div></div>
                <div className="metric-card"><div className="metric-label">{isAdmin ? "Active SDNs" : "Assigned SDN"}</div><div className="metric-value" style={{ fontSize: isAdmin ? undefined : 21 }}>{isAdmin ? sdnSummary.length : (user.sdnName || "—")}</div><div className="metric-sub">{isAdmin ? "One shared portal" : "Your reporting scope"}</div></div>
                <div className="metric-card"><div className="metric-label">Project Components</div><div className="metric-value">{catalog.components.length}</div><div className="metric-sub">Across both RDSS projects</div></div>
              </div>

              <div className="panel">
                <div className="panel-head"><div><h2>{isAdmin ? "SDN-wise TS Progress" : "Your SDN TS Progress"}</h2><p>{isAdmin ? "Division-wide aggregate summary; individual TS details remain restricted by SDN access." : "Only your assigned SDN's aggregate data is shown."}</p></div><span className="panel-kicker">CUMULATIVE</span></div>
                <div className="table-wrap"><table><thead><tr><th>SDN</th><th>TS Count</th><th>Total Amount</th><th>Feeders</th><th>Work Lines</th><th>Relative Activity</th></tr></thead>
                  <tbody>{sdnSummary.map((item) => <tr key={item.id}>
                    <td className="table-primary">{item.name}</td><td>{number(item.ts_count, language)}</td><td className="amount">{money(item.amount_rupees, language)}</td>
                    <td>{number(item.feeder_count, language)}</td><td>{number(item.work_line_count, language)}</td>
                    <td><div className="bar-track"><div className="bar-fill" style={{ width: (Number(item.ts_count) / maxCount * 100) + "%" }} /></div></td>
                  </tr>)}</tbody></table></div>
                {!sdnSummary.length && <div className="empty-state">No SDN summary available.</div>}
              </div>

              <div className="panel">
                <div className="panel-head"><div><h2>{isAdmin ? "Material Cumulative Summary" : "My SDN Material Summary"}</h2><p>Normalized quantity totals. DODP is counted in Nos.; line materials in km.</p></div></div>
                <div className="table-wrap"><table><thead><tr><th>SDN</th><th>Material</th><th>Quantity</th><th>Unit</th><th>TS Count</th></tr></thead>
                  <tbody>{(overview?.materials || []).map((item, i) => <tr key={item.sdn_id + item.category + i}><td>{item.sdn_name}</td><td className="table-primary">{categoryName(item.category)}</td><td>{number(item.quantity, language)}</td><td>{item.unit}</td><td>{item.ts_count}</td></tr>)}</tbody></table></div>
                {!(overview?.materials.length) && <div className="empty-state">Material totals will appear once TS records are confirmed.</div>}
              </div>

              <div className="panel">
                <div className="panel-head"><div><h2>RDSS Project Component Summary</h2><p>Each linked TS is counted under its selected component. The full amount is shown as a linked amount, not split between components.</p></div></div>
                <div className="table-wrap"><table><thead><tr><th>Project</th><th>Component</th><th>SDN</th><th>TS Count</th><th>Linked TS Amount</th><th>Work Line Count</th></tr></thead>
                  <tbody>{componentSummaries.flatMap((group) => [
                    ...group.rows.map((item) => <tr key={group.component_id + "-" + item.sdn_id}>
                      <td>{group.project_name}</td><td className="table-primary">{group.component_name}</td><td>{item.sdn_name}</td>
                      <td>{number(item.ts_count, language)}</td><td className="amount">{money(item.amount_rupees, language)}</td><td>{number(item.work_line_count, language)}</td>
                    </tr>),
                    isAdmin ? <tr className="total-row" key={group.component_id + "-division-total"}>
                      <td>{group.project_name}</td><td className="table-primary">{group.component_name}</td><td className="table-primary">Division Total</td>
                      <td>{number(group.ts_count, language)}</td><td className="amount">{money(group.amount_rupees, language)}</td><td>{number(group.work_line_count, language)}</td>
                    </tr> : null,
                  ])}</tbody></table></div>
                <p className="inline-note">{isAdmin ? "A TS linked to multiple components contributes its full amount to each linked component. Component linked-amount totals are not additive; use SDN TS Amount for the unique division-wide TS amount." : "A TS linked to multiple components contributes its full amount to each linked component. Component linked-amount totals are not additive; use SDN TS Amount for the unique TS amount within your SDN."}</p>
              </div>
            </>
          )}

          {tab === "New TS" && (
            <div className="panel">
              <div className="panel-head"><div><h2>New TS Registration</h2><p>Fields marked required must be completed before confirmation.</p></div><span className="status-chip">REVIEW BEFORE SAVE</span></div>
              <div className="form-grid">
                <div className="field"><label>SDN *</label>
                  {isAdmin ? <select value={form.sdnId} onChange={(e) => setFormValue("sdnId", e.target.value)}><option value="">Select SDN</option>{catalog.sdns.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> : <input value={user.sdnName || ""} readOnly />}
                </div>
                <div className="field"><label>TS Number *</label><input value={form.tsNumber} onChange={(e) => setFormValue("tsNumber", e.target.value)} placeholder="Enter TS number" /></div>
                <div className="field"><label>TS Date *</label><input type="date" value={form.tsDate} onChange={(e) => setFormValue("tsDate", e.target.value)} /></div>
                <div className="field"><label>Amount (₹) *</label><input type="number" min="0" step="0.01" value={form.amountRupees} onChange={(e) => setFormValue("amountRupees", e.target.value)} placeholder="Amount in rupees" /></div>
                <div className="field full"><label>RDSS Project *</label><select value={form.projectId} onChange={(e) => setFormValue("projectId", e.target.value)}><option value="">Select project</option>{catalog.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
                <div className="field full"><label>Project Components</label><small>Select every component linked to this TS.</small>
                  <div className="component-grid">{activeComponents.map((c) => <label className="component-option" key={c.id}><input type="checkbox" checked={componentIds.includes(c.id)} onChange={(e) => setComponentIds((old) => e.target.checked ? [...old, c.id] : old.filter((id) => id !== c.id))} />{c.name}</label>)}</div>
                  {!activeComponents.length && <small>Select an RDSS project to see its components.</small>}
                </div>
                <div className="field"><label>TC Capacity (kVA)</label><input value={form.tcCapacityText} onChange={(e) => setFormValue("tcCapacityText", e.target.value)} placeholder="e.g. 25 To 63" /><small>Keep the exact text; cumulative capacity uses the upper value.</small></div>
                <div className="field"><label>Notes</label><input value={form.notes} onChange={(e) => setFormValue("notes", e.target.value)} placeholder="Optional remarks" /></div>
              </div>

              <div className="subsection">
                <div className="subsection-head"><h3>Feeders and Work Lines</h3><button className="outline-btn" onClick={() => setWorkLines((old) => [...old, { type: "WORK_LINE", name: "", remarks: "" }])}>+ Add row</button></div>
                {workLines.map((item, index) => <div className="repeat-row" key={index}>
                  <select value={item.type} onChange={(e) => updateWork(index, { type: e.target.value as WorkInput["type"] })}><option value="FEEDER">Feeder</option><option value="WORK_LINE">Work Line</option></select>
                  <input value={item.name} onChange={(e) => updateWork(index, { name: e.target.value })} placeholder={item.type === "FEEDER" ? "Feeder name" : "Work line name"} />
                  <button className="remove-btn" onClick={() => setWorkLines((old) => old.filter((_, i) => i !== index))}>×</button>
                </div>)}
              </div>

              <div className="subsection">
                <div className="subsection-head"><h3>Materials</h3><button className="outline-btn" onClick={() => setMaterials((old) => [...old, { category: "HT_ABC", specification: "", quantity: 1, inputUnit: "km" }])}>+ Add material</button></div>
                {materials.map((item, index) => <div className="repeat-row" key={index}>
                  <select value={item.category} onChange={(e) => updateMaterial(index, { category: e.target.value as MaterialCategory, inputUnit: e.target.value === "DODP" ? "Nos." : "km" })}>{categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                  <input value={item.specification} onChange={(e) => updateMaterial(index, { specification: e.target.value })} placeholder="Specification / size" />
                  <button className="remove-btn" onClick={() => setMaterials((old) => old.filter((_, i) => i !== index))}>×</button>
                  <input type="number" min="0.001" step="0.001" value={item.quantity} onChange={(e) => updateMaterial(index, { quantity: Number(e.target.value) })} aria-label="Material quantity" />
                  <select value={item.category === "DODP" ? "Nos." : item.inputUnit} disabled={item.category === "DODP"} onChange={(e) => updateMaterial(index, { inputUnit: e.target.value as MaterialInput["inputUnit"] })}><option value="km">km</option><option value="m">metres</option><option value="Nos.">Nos.</option></select>
                </div>)}
                <p className="inline-note">Metres are converted to km on save (750 m → 0.750 km). DODP is stored in Nos. Original input quantity and unit are retained.</p>
              </div>
              <div className="form-actions"><button className="primary-small" onClick={() => {
                if (!form.sdnId || !form.tsNumber.trim() || !form.tsDate || !form.amountRupees || !form.projectId) { setError("Complete SDN, TS number, TS date, amount and project first."); return; }
                if (materials.some((m) => m.specification.trim() && (!m.quantity || m.quantity <= 0))) { setError("Material quantities must be greater than zero."); return; }
                setError(""); setConfirmOpen(true);
              }}>Review and Confirm →</button></div>
            </div>
          )}

          {tab === "TS Register" && (
            <div className="panel">
              <div className="panel-head"><div><h2>Confirmed TS Register</h2><p>{isAdmin ? "Division-wide register with administrative controls." : "Only records belonging to your assigned SDN are shown."}</p></div><span className="panel-kicker">{records.length} RECORDS</span></div>
              <div className="field" style={{ maxWidth: 360, marginBottom: 14 }}><label>Search TS number or SDN</label><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search register…" /></div>
              <div className="table-wrap"><table><thead><tr><th>TS Number</th><th>TS Date</th>{isAdmin && <th>SDN</th>}<th>Project</th><th>Amount</th><th>Components</th><th>Confirmed</th></tr></thead>
                <tbody>{records.map((item) => <tr key={item.id}>
                  <td><button className="row-link" onClick={() => setSelected(item)}>{item.ts_number}</button></td><td>{humanDate(item.ts_date, language)}</td>
                  {isAdmin && <td>{item.sdn_name}</td>}<td>{item.project_name}</td><td className="amount">{money(item.amount_rupees, language)}</td>
                  <td>{item.components?.length || 0}</td><td>{humanDateTime(item.confirmed_at, language)}</td>
                </tr>)}</tbody></table></div>
              {!records.length && <div className="empty-state">No confirmed TS entries in this period. New registrations will appear here after confirmation.</div>}
            </div>
          )}

          {tab === "Reports" && (
            <>
              <div className="metric-grid">
                <div className="metric-card"><div className="metric-label">Selected Period</div><div className="metric-value" style={{ fontSize: 21 }}>{overview?.range.label || "—"}</div><div className="metric-sub">IST confirmation time</div></div>
                <div className="metric-card"><div className="metric-label">TS Count</div><div className="metric-value">{number(overview?.totals.ts_count || 0, language)}</div><div className="metric-sub">{isAdmin ? "Division aggregate" : "Your SDN aggregate"}</div></div>
                <div className="metric-card"><div className="metric-label">Total Amount</div><div className="metric-value">{money(totalAmount, language)}</div><div className="metric-sub">Confirmed TS amount</div></div>
                <div className="metric-card"><div className="metric-label">Material Types</div><div className="metric-value">{new Set((overview?.materials || []).map((m) => m.category)).size}</div><div className="metric-sub">With recorded quantity</div></div>
              </div>
              <div className="panel">
                <div className="panel-head"><div><h2>{isAdmin ? "Download Division Excel" : "Download My SDN Excel"}</h2><p>{isAdmin ? "Complete four-sheet division workbook for the selected Day / Week / Month / All Time period." : "Four-sheet workbook restricted to " + (user.sdnName || "your assigned SDN") + " for the selected period. No other SDN data or division totals are included."}</p></div><button className="primary-small" onClick={() => void exportExcel()}>↓ {isAdmin ? "Download Division Excel" : "Download My SDN Excel"}</button></div>
                <div className="detail-grid">
                  <div className="detail-item"><span>Sheet 01</span><strong>TS Register</strong><p>TS number, date, amount, feeders, work lines, components and materials.</p></div>
                  <div className="detail-item"><span>Sheet 02</span><strong>SDN TS Amount</strong><p>{isAdmin ? "All SDNs' TS counts and total TS amounts." : "Your SDN's TS count and total TS amount only."}</p></div>
                  <div className="detail-item"><span>Sheet 03</span><strong>SDN Material</strong><p>{isAdmin ? "Material category totals and units for every SDN." : "Your SDN's material category totals and units only."}</p></div>
                  <div className="detail-item"><span>Sheet 04</span><strong>Project Components</strong><p>{isAdmin ? "Every SDN's component-wise TS count, linked amount and work-line count, plus Division Totals." : "Your SDN's component-wise TS counts, linked amounts and work-line counts. No Division Totals."}</p></div>
                </div>
                <p className="inline-note">{isAdmin ? "Division Admin receives all four worksheets for the entire division, including every SDN and Division Totals." : "All four worksheets are restricted to " + (user.sdnName || "your assigned SDN") + ". Other SDNs' records, summaries and totals are excluded from this download."}</p>
              </div>
            </>
          )}

          {tab === "Staff Access" && isAdmin && (
            <>
              <div className="panel">
                <div className="panel-head"><div><h2>Grant SDN Staff Access</h2><p>Approved office email addresses only. Multiple staff may be assigned to one SDN.</p></div></div>
                <form className="staff-form" onSubmit={addStaff}>
                  <div className="field"><label>Official email</label><input type="email" value={newStaff.email} onChange={(e) => setNewStaff((old) => ({ ...old, email: e.target.value }))} placeholder="staff@gebmail.com" required /></div>
                  <div className="field"><label>Staff name</label><input value={newStaff.displayName} onChange={(e) => setNewStaff((old) => ({ ...old, displayName: e.target.value }))} placeholder="Full name" required /></div>
                  <div className="field"><label>Assigned SDN</label><select value={newStaff.sdnId} onChange={(e) => setNewStaff((old) => ({ ...old, sdnId: e.target.value }))} required><option value="">Select SDN</option>{catalog.sdns.map((sdn) => <option key={sdn.id} value={sdn.id}>{sdn.name}</option>)}</select></div>
                  <button className="primary-small" disabled={busy}>Create / Reset Access</button>
                </form>
                {issuedCredential && (
                  <div className="credential-card">
                    <div><strong>Temporary password issued</strong><p>{issuedCredential.email} must replace it after the first sign-in.</p></div>
                    <code>{issuedCredential.password}</code>
                    <div className="credential-actions">
                      <button className="primary-small" onClick={() => void copyTemporaryPassword()}>Copy password</button>
                      <button className="outline-btn" onClick={() => setIssuedCredential(null)}>Dismiss</button>
                    </div>
                  </div>
                )}
                <p className="inline-note">The temporary password is shown only once. Share it with the staff member through a separate secure channel.</p>
              </div>
              <div className="panel">
                <div className="panel-head"><div><h2>Staff Directory</h2><p>Revoke access without deleting the identity or its historical audit trail.</p></div></div>
                <div className="table-wrap"><table><thead><tr><th>Name</th><th>Official Email</th><th>SDN</th><th>Access</th><th>Password Setup</th><th>Action</th></tr></thead><tbody>
                  {staff.map((item) => <tr key={item.id}><td className="table-primary">{item.display_name}</td><td>{item.official_email}</td><td>{item.sdn_name || "Division"}</td><td><span className={item.is_active ? "status-chip" : "badge-off"}>{item.is_active ? "ACTIVE" : "REVOKED"}</span></td><td>{item.must_change_password ? <span className="badge-muted">FIRST SIGN-IN PENDING</span> : <span className="status-chip">SET</span>}</td><td>{item.role === "SDN_STAFF" && <><button className="row-link" onClick={() => void resetStaffPassword(item)}>Reset password</button><button className="row-link" onClick={() => void toggleStaff(item)}>{item.is_active ? "Revoke" : "Re-enable"}</button></>}</td></tr>)}
                </tbody></table></div>
              </div>
            </>
          )}

          {tab === "Audit Log" && isAdmin && (
            <div className="panel">
              <div className="panel-head"><div><h2>Audit History</h2><p>Administrative edits, soft deletions, new TS registrations and access changes.</p></div></div>
              <div className="table-wrap"><table><thead><tr><th>Time (IST)</th><th>Actor</th><th>Action</th><th>Entity</th><th>Reason</th></tr></thead><tbody>
                {audit.map((item) => <tr key={item.id}><td>{humanDateTime(item.created_at, language)}</td><td>{item.actor_name}<br /><span className="muted">{item.actor_email}</span></td><td className="table-primary">{item.action}</td><td>{item.entity_type} · {item.entity_id.slice(0, 8)}</td><td>{item.reason || "—"}</td></tr>)}
              </tbody></table></div>
              {!audit.length && <div className="empty-state">No audit actions have been recorded yet.</div>}
            </div>
          )}
          <div className="footer-note">BODELI RDSS PORTAL · AUTO REFRESH EVERY 2 SEC</div>
        </section>
      </div>

      {confirmOpen && <div className="modal-backdrop"><div className="modal">
        <button className="modal-close" onClick={() => setConfirmOpen(false)}>×</button>
        <p className="eyebrow">FINAL REVIEW</p><h2>Confirm TS registration</h2>
        <p>This record becomes immediately visible to your SDN and Division Admin after saving. SDN Staff cannot edit or delete it afterward.</p>
        <div className="detail-grid">
          <div className="detail-item"><span>SDN</span><strong>{catalog.sdns.find((s) => s.id === form.sdnId)?.name || form.sdnId}</strong></div>
          <div className="detail-item"><span>TS Number</span><strong>{form.tsNumber}</strong></div>
          <div className="detail-item"><span>TS Date</span><strong>{humanDate(form.tsDate, language)}</strong></div>
          <div className="detail-item"><span>Amount</span><strong>{money(form.amountRupees, language)}</strong></div>
          <div className="detail-item"><span>Project</span><strong>{catalog.projects.find((p) => p.id === form.projectId)?.name || "—"}</strong></div>
          <div className="detail-item"><span>Components selected</span><strong>{componentIds.length}</strong></div>
        </div>
        <div className="modal-actions"><button className="outline-btn" onClick={() => setConfirmOpen(false)}>Back to edit</button><button className="primary-small" disabled={busy} onClick={() => void saveTs()}>{busy ? "Saving…" : "Confirm & Save TS"}</button></div>
      </div></div>}

      {selected && <div className="modal-backdrop"><div className="modal">
        <button className="modal-close" onClick={() => setSelected(null)}>×</button>
        <p className="eyebrow">CONFIRMED TS RECORD</p><h2>{selected.ts_number}</h2>
        <p>{selected.sdn_name} · {selected.project_name} · Confirmed {humanDateTime(selected.confirmed_at, language)}</p>
        <div className="detail-grid">
          <div className="detail-item"><span>TS Date</span><strong>{humanDate(selected.ts_date, language)}</strong></div>
          <div className="detail-item"><span>Amount</span><strong>{money(selected.amount_rupees, language)}</strong></div>
          <div className="detail-item"><span>TC Capacity</span><strong>{selected.tc_capacity_text || "—"}</strong></div>
          <div className="detail-item"><span>Components</span><strong>{selected.components?.length || 0}</strong></div>
        </div>
        <div className="subsection"><div className="subsection-head"><h3>Feeders and Work Lines</h3></div>
          {selected.work_lines?.length ? selected.work_lines.map((line) => <p key={line.id} className="inline-note"><strong>{line.type === "FEEDER" ? "Feeder" : "Work line"}:</strong> {line.name} {line.remarks || ""}</p>) : <p className="inline-note">No feeder or work-line details saved.</p>}
        </div>
        <div className="subsection"><div className="subsection-head"><h3>Materials</h3></div>
          {selected.materials?.length ? selected.materials.map((item) => <p key={item.id} className="inline-note">{categoryName(item.category)} · {item.specification} · {number(item.quantity, language)} {item.unit}</p>) : <p className="inline-note">No materials saved.</p>}
        </div>
        <div className="subsection"><div className="subsection-head"><h3>Attached TS Copies</h3><span className="badge-muted">PDF / JPG / PNG · 4 MB max</span></div>
          {attachments.map((item) => <p key={item.id} className="inline-note"><a href={"/api/attachments/" + item.id} target="_blank" rel="noreferrer">{item.file_name}</a> · {Math.round(item.byte_size / 1024)} KB</p>)}
          <div className="upload-row"><input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} /><button className="outline-btn" disabled={!uploadFile || busy} onClick={() => void uploadAttachment()}>Upload copy</button></div>
        </div>
        {isAdmin && <>
          <div className="subsection"><div className="subsection-head"><h3>Division Admin correction</h3><span className="badge-muted">Reason required</span></div>
            <div className="form-grid">
              <div className="field"><label>TS Date</label><input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} /></div>
              <div className="field"><label>Amount (₹)</label><input type="number" min="0" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} /></div>
              <div className="field full"><label>Notes</label><textarea value={editNotes} onChange={(e) => setEditNotes(e.target.value)} /></div>
              <div className="field full"><label>Correction / deletion reason</label><textarea value={adminReason} onChange={(e) => setAdminReason(e.target.value)} placeholder="Explain why this confirmed record needs correction or deletion." /></div>
            </div>
            <div className="modal-actions"><button className="danger-btn" disabled={busy || adminReason.trim().length < 5} onClick={() => void adminDelete()}>Soft Delete</button><button className="primary-small" disabled={busy || adminReason.trim().length < 5} onClick={() => void adminEdit()}>Save Correction</button></div>
          </div>
        </>}
        <div className="modal-actions"><button className="outline-btn" onClick={() => setSelected(null)}>Close</button></div>
      </div></div>}
    </main>
  ), language);
}
