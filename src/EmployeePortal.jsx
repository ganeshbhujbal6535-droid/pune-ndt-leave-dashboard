import React, { useEffect, useState } from "react";
import { CalendarDays, LogOut, MapPin } from "lucide-react";

export default function EmployeePortal({ client, onSignOut }) {
  const [employee, setEmployee] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("attendance");
  const [exposures, setExposures] = useState("");
  const [notice, setNotice] = useState("");
  const [leave, setLeave] = useState({ leave_type: "CL", start_date: "", end_date: "", reason: "" });

  async function call(action, extra = {}) {
    const { data, error } = await client.functions.invoke("employee-portal", { body: { action, ...extra } });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || "Request failed");
    return data;
  }
  useEffect(() => {
    let alive = true;
    call("profile").then(d => { if (alive) setEmployee(d.employee); })
      .catch(e => { if (alive) setNotice(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [client]);

  function getGps() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("या Browser मध्ये GPS उपलब्ध नाही."));
      navigator.geolocation.getCurrentPosition(
        p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy_m: p.coords.accuracy }),
        e => reject(new Error(e.code === 1 ? "Location permission Allow करा." : e.code === 2 ? "GPS Location मिळाली नाही." : "GPS मिळवण्यासाठी वेळ संपला.")),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
      );
    });
  }
  async function mark(action) {
    if (action === "out" && (!/^\\d+$/.test(exposures) || exposures === "")) return setNotice("Total Exposure Count भरा.");
    setBusy(true); setNotice("");
    try {
      const gps = await getGps();
      const result = await call(action, action === "out" ? { ...gps, total_exposures: Number(exposures) } : gps);
      setNotice(result.message);
      if (action === "out") setExposures("");
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }
  async function submitLeave(e) {
    e.preventDefault(); setBusy(true); setNotice("");
    try {
      const result = await call("leave", leave);
      setNotice(result.message + " · " + result.request.request_number);
      setLeave({ leave_type: "CL", start_date: "", end_date: "", reason: "" });
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  const field = { padding: 12, border: "1px solid var(--border,#d8dee8)", borderRadius: 10, width: "100%", font: "inherit", background: "var(--surface,#fff)", color: "inherit" };
  return <main style={{ maxWidth: 760, margin: "0 auto", padding: 16 }}>
    <header className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <div><p className="eyebrow">PUNE NDT SERVICES · EMPLOYEE</p><h2>{loading ? "Loading..." : employee?.full_name || "Employee Dashboard"}</h2><small>{employee?.employee_code || ""}</small></div>
      <button className="secondary" onClick={onSignOut}><LogOut size={16}/> Sign out</button>
    </header>
    <nav style={{ display: "flex", gap: 8, margin: "14px 0" }}>
      <button className={tab === "attendance" ? "" : "secondary"} onClick={() => setTab("attendance")}>IN / OUT</button>
      <button className={tab === "leave" ? "" : "secondary"} onClick={() => setTab("leave")}><CalendarDays size={16}/> Leave Application</button>
    </nav>
    {notice && <section className="panel" role="status" style={{ marginBottom: 14 }}>{notice}</section>}
    {loading ? <section className="panel">Employee profile तपासत आहे...</section> : !employee ?
      <section className="panel"><h3>Access unavailable</h3><p>Verified mobile number Active Employee Master मध्ये एकाच कर्मचाऱ्याशी जोडलेला असावा. Owner शी संपर्क करा.</p></section> :
      tab === "attendance" ?
        <section className="panel" style={{ display: "grid", gap: 16 }}>
          <div><h2>Attendance</h2><p className="muted">IN / OUT करताना GPS Location आपोआप Capture होईल. WhatsApp वर Location पाठवायची गरज नाही.</p></div>
          <button disabled={busy} onClick={() => mark("in")} style={{ padding: 18, fontSize: 18 }}><MapPin/> {busy ? "Please wait..." : "IN · Capture GPS"}</button>
          <label>Total No. of Exposures<input style={field} type="number" min="0" step="1" inputMode="numeric" value={exposures} onChange={e => setExposures(e.target.value)} placeholder="Exposure count"/></label>
          <button disabled={busy} className="secondary" onClick={() => mark("out")} style={{ padding: 16, fontSize: 17 }}><MapPin/> {busy ? "Please wait..." : "OUT · Exposure + GPS"}</button>
        </section> :
        <section className="panel"><h2>Leave Application</h2><form onSubmit={submitLeave} style={{ display: "grid", gap: 12 }}>
          <label>Leave Type<select style={field} value={leave.leave_type} onChange={e => setLeave(p => ({ ...p, leave_type: e.target.value }))}><option>CL</option><option>SL</option><option>EL</option><option>Emergency</option></select></label>
          <label>From Date<input style={field} type="date" required value={leave.start_date} onChange={e => setLeave(p => ({ ...p, start_date: e.target.value }))}/></label>
          <label>To Date<input style={field} type="date" required min={leave.start_date || undefined} value={leave.end_date} onChange={e => setLeave(p => ({ ...p, end_date: e.target.value }))}/></label>
          <label>Reason<textarea style={{ ...field, minHeight: 90 }} required value={leave.reason} onChange={e => setLeave(p => ({ ...p, reason: e.target.value }))}/></label>
          <button disabled={busy}>{busy ? "Submitting..." : "Submit Leave Application"}</button>
        </form></section>}
  </main>;
}
