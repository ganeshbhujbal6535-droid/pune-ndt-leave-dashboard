import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, LogOut, MapPin, RefreshCw } from "lucide-react";

export default function EmployeePortal({ client, onSignOut }) {
  const [employee, setEmployee] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("dashboard");
  const [summary, setSummary] = useState(null);
  const [exposures, setExposures] = useState("");
  const [notice, setNotice] = useState("");
  const [requests, setRequests] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [actuals, setActuals] = useState({});
  const [leave, setLeave] = useState({ leave_type: "CL", start_date: "", end_date: "", reason: "" });

  const call = useCallback(async (action, extra = {}) => {
    const { data, error } = await client.functions.invoke("employee-portal", { body: { action, ...extra } });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || "Request failed");
    return data;
  }, [client]);

  const loadSummary = useCallback(async () => { const data = await call("dashboard_summary"); setSummary(data.summary); }, [call]);

  const loadPrograms = useCallback(async () => {
    const data = await call("work_program_list");
    setPrograms(data.programs || []);
    const map = {};
    (data.submissions || []).forEach(x => { map[x.film_line_id] = x; });
    setActuals(map);
  }, [call]);

  const loadLeaves = useCallback(async () => {
    const data = await call("leave_list");
    setRequests(data.requests || []);
  }, [call]);

  useEffect(() => {
    let alive = true;
    call("profile").then(d => { if (alive) setEmployee(d.employee); })
      .catch(e => { if (alive) setNotice(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [call]);

  useEffect(() => {
    if (tab === "dashboard" && employee) loadSummary().catch(e => setNotice(e.message));
    if (tab === "leave" && employee) loadLeaves().catch(e => setNotice(e.message));
    if (tab === "work" && employee) loadPrograms().catch(e => setNotice(e.message));
  }, [tab, employee, loadSummary, loadLeaves, loadPrograms]);

  const totalDays = useMemo(() => {
    if (!leave.start_date || !leave.end_date || leave.end_date < leave.start_date) return 0;
    const a = new Date(leave.start_date + "T00:00:00");
    const b = new Date(leave.end_date + "T00:00:00");
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000) + 1;
  }, [leave.start_date, leave.end_date]);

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
    if (action === "out" && (exposures === "" || !/^\d+$/.test(exposures))) {
      setNotice("Total Exposure Count भरा.");
      return;
    }
    setBusy(true); setNotice("");
    try {
      const gps = await getGps();
      const result = await call(action, action === "out" ? { ...gps, total_exposures: Number(exposures) } : gps);
      setNotice(result.message);
      if (action === "out") setExposures("");
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  async function saveActual(program, line, submit) {
    setBusy(true); setNotice("");
    try {
      const result = await call("work_actual_save", { program_id: program.id, line_id: line.id, actual_quantity: Number(actuals[line.id]?.actual_quantity), submit });
      setActuals(p => ({ ...p, [line.id]: result.submission }));
      setNotice(result.message);
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  async function submitLeave(e) {
    e.preventDefault();
    if (!totalDays) return setNotice("From Date आणि To Date तपासा.");
    setBusy(true); setNotice("");
    try {
      const result = await call("leave", { ...leave, total_days: totalDays });
      setNotice(result.message + " · " + result.request.request_number);
      setLeave({ leave_type: "CL", start_date: "", end_date: "", reason: "" });
      await loadLeaves();
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }

  const field = { padding: 12, border: "1px solid var(--border,#d8dee8)", borderRadius: 10, width: "100%", font: "inherit", background: "var(--surface,#fff)", color: "inherit", boxSizing: "border-box" };
  const statusText = s => s === "Approved" ? "Approved · मंजूर" : s === "Rejected" ? "Rejected · नामंजूर" : "Pending · Owner Approval बाकी";
  const statusStyle = s => ({ display: "inline-block", padding: "5px 10px", borderRadius: 20, fontSize: 12, fontWeight: 700, background: s === "Approved" ? "#dcfce7" : s === "Rejected" ? "#fee2e2" : "#fef3c7", color: s === "Approved" ? "#166534" : s === "Rejected" ? "#991b1b" : "#92400e" });

  return <main style={{ maxWidth: 620, margin: "0 auto", padding: 14 }}>
    <header className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
      <div><p className="eyebrow">PUNE NDT SERVICES</p><h2 style={{ margin: "4px 0" }}>{loading ? "Loading..." : employee?.full_name || "Employee"}</h2><small>{employee?.employee_code || "Employee Dashboard"}</small></div>
      <button className="secondary" onClick={onSignOut}><LogOut size={16}/> Logout</button>
    </header>

    <nav style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, margin: "12px 0" }}>
      <button className={tab === "dashboard" ? "" : "secondary"} onClick={() => setTab("dashboard")}>Dashboard</button>
      <button className={tab === "attendance" ? "" : "secondary"} onClick={() => setTab("attendance")}>Attendance</button>
      <button className={tab === "leave" ? "" : "secondary"} onClick={() => setTab("leave")}><CalendarDays size={16}/> Leave</button>
      <button className={tab === "work" ? "" : "secondary"} onClick={() => setTab("work")}>My RT Work</button>
    </nav>

    {notice && <section className="panel" role="status" style={{ marginBottom: 12 }}>{notice}</section>}

    {loading ? <section className="panel">Loading...</section> : !employee ?
      <section className="panel"><h3>Login not linked</h3><p>हा मोबाईल नंबर Active Employee Master मध्ये एकाच कर्मचाऱ्याशी जोडलेला असावा. Owner शी संपर्क करा.</p></section> :
      tab === "dashboard" ?
        <section style={{ display: "grid", gap: 12 }}>
          <section className="panel">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
              <div><p className="eyebrow">EMPLOYEE SELF SERVICE</p><h2 style={{margin:"4px 0"}}>Welcome, {employee.full_name}</h2><small className="muted">{employee.employee_code} · {summary?.financial_year || "Leave & Work Overview"}</small></div>
              <button className="secondary" onClick={() => loadSummary().catch(e => setNotice(e.message))}><RefreshCw size={15}/> Refresh</button>
            </div>
          </section>
          <section className="panel">
            <h3 style={{marginTop:0}}>My Overview</h3>
            <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10}}>
              {[["Today's Attendance",summary?.today_attendance || "Not Marked"],["RT Work Assigned",summary?.assigned_programs ?? "—"],["Pending Leave",summary?.pending_leaves ?? "—"],["Open IN",summary?.open_in ? "IN Active" : "No Open IN"]].map(([label,value])=><div key={label} style={{padding:12,border:"1px solid var(--border,#ddd)",borderRadius:10}}><small className="muted">{label}</small><h3 style={{margin:"6px 0 0"}}>{value}</h3></div>)}
            </div>
          </section>
          <section className="panel">
            <h3 style={{marginTop:0}}>My Leave Balance</h3>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
              {(summary?.leave_balances || []).map(x=><div key={x.leave_type} style={{padding:10,border:"1px solid var(--border,#ddd)",borderRadius:10}}><b>{x.leave_type}</b><h3 style={{margin:"5px 0"}}>{x.balance}</h3><small className="muted">Available days</small></div>)}
            </div>
            {!(summary?.leave_balances || []).length && <p className="muted">Leave balance माहिती उपलब्ध नाही.</p>}
          </section>
          <section className="panel"><h3 style={{marginTop:0}}>Quick Actions</h3><div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}><button onClick={()=>setTab("attendance")}>Mark Attendance</button><button className="secondary" onClick={()=>setTab("leave")}>Apply Leave</button><button className="secondary" onClick={()=>setTab("work")}>View My RT Work</button></div></section>
        </section> :
      tab === "attendance" ?
        <section className="panel" style={{ display: "grid", gap: 14 }}>
          <h2 style={{ margin: 0 }}>Daily Attendance</h2>
          <button disabled={busy} onClick={() => mark("in")} style={{ minHeight: 58, fontSize: 18 }}><MapPin size={20}/> {busy ? "Please wait..." : "IN · Auto Location"}</button>
          <label style={{ display: "grid", gap: 6 }}>Total Exposure<input style={field} type="number" min="0" step="1" inputMode="numeric" value={exposures} onChange={e => setExposures(e.target.value)} placeholder="Enter total exposure"/></label>
          <button disabled={busy} className="secondary" onClick={() => mark("out")} style={{ minHeight: 58, fontSize: 18 }}><MapPin size={20}/> {busy ? "Please wait..." : "OUT · Auto Location"}</button>
          <small className="muted">IN आणि OUT करताना मोबाईल GPS Location आपोआप Capture होईल.</small>
        </section> :
      tab === "leave" ?
        <section style={{ display: "grid", gap: 12 }}>
          <section className="panel"><h2 style={{ marginTop: 0 }}>Leave Application</h2>
            <form onSubmit={submitLeave} style={{ display: "grid", gap: 10 }}>
              <label style={{ display: "grid", gap: 5 }}>Leave Type<select style={field} value={leave.leave_type} onChange={e => setLeave(p => ({ ...p, leave_type: e.target.value }))}><option>CL</option><option>SL</option><option>EL</option><option>Emergency</option></select></label>
              <label style={{ display: "grid", gap: 5 }}>From Date<input style={field} type="date" required value={leave.start_date} onChange={e => setLeave(p => ({ ...p, start_date: e.target.value, end_date: p.end_date && p.end_date < e.target.value ? "" : p.end_date }))}/></label>
              <label style={{ display: "grid", gap: 5 }}>To Date<input style={field} type="date" required min={leave.start_date || undefined} value={leave.end_date} onChange={e => setLeave(p => ({ ...p, end_date: e.target.value }))}/></label>
              <label style={{ display: "grid", gap: 5 }}>Total Days<input style={field} readOnly value={totalDays || ""} placeholder="Auto calculate"/></label>
              <label style={{ display: "grid", gap: 5 }}>Reason<textarea style={{ ...field, minHeight: 76 }} required value={leave.reason} onChange={e => setLeave(p => ({ ...p, reason: e.target.value }))} placeholder="Enter reason"/></label>
              <button disabled={busy || !totalDays || !leave.reason.trim()}>{busy ? "Submitting..." : "Submit Leave"}</button>
            </form>
          </section>
          <section className="panel"><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}><h3 style={{ margin: 0 }}>My Leave Status</h3><button className="secondary" onClick={() => loadLeaves().catch(e => setNotice(e.message))}><RefreshCw size={15}/> Refresh</button></div>
            {requests.length === 0 ? <p className="muted">अजून Leave Application नाही.</p> : requests.map(r => <article key={r.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border,#e5e7eb)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{r.leave_type} · {r.total_days} day(s)</strong><span style={statusStyle(r.status)}>{statusText(r.status)}</span></div>
              <div style={{ marginTop: 5 }}>{r.start_date} to {r.end_date}</div>
              <small className="muted">{r.reason}</small>
              {r.approval_remarks && <p style={{ margin: "6px 0 0" }}>Owner Remark: {r.approval_remarks}</p>}
            </article>)}
          </section>
        </section> :
      <section className="panel" style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h2>My RT Work Program</h2><button className="secondary" onClick={() => loadPrograms().catch(e => setNotice(e.message))}>Refresh</button></div>
        {programs.length === 0 ? <p className="muted">सध्या तुम्हाला RT Work Program Assign केलेला नाही.</p> : programs.map(program => <article key={program.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--border,#ddd)" }}>
          <h3>{program.program_number} · {program.program_date}</h3><div>{program.activity} · {program.equipment_serial_number}</div><small className="muted">Source: {program.source_activity_ci} Ci · {program.status}</small>
          {(program.work_program_film_lines || []).map(line => { const actual = actuals[line.id] || {}; const locked = actual.status === "Approved"; return <div key={line.id} style={{ border: "1px solid var(--border,#ddd)", borderRadius: 10, padding: 12, marginTop: 10 }}>
            <strong>{line.customers?.customer_name || "Company"} · {line.film_size}</strong><div className="muted">Plant Qty: {line.plant_quantity} · Planned Films: {line.planned_quantity}</div>
            <label>Actual Exposed Quantity<input style={field} type="number" min="0" disabled={locked || busy} value={actual.actual_quantity ?? ""} onChange={e => setActuals(p => ({ ...p, [line.id]: { ...p[line.id], actual_quantity: e.target.value } }))} /></label>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}><button className="secondary" disabled={locked || busy || actual.actual_quantity === undefined || actual.actual_quantity === ""} onClick={() => saveActual(program,line,false)}>Save Draft</button><button disabled={locked || busy || actual.actual_quantity === undefined || actual.actual_quantity === ""} onClick={() => saveActual(program,line,true)}>Submit for Approval</button></div>
            <small className="muted">Status: {actual.status || "Not Entered"}{locked ? " · Employee Edit Locked" : actual.status === "Pending" ? " · Edit allowed until approval" : ""}</small>{actual.owner_remarks && <small className="muted">Owner Remark: {actual.owner_remarks}</small>}
          </div>; })}
        </article>) }
      </section>}
  </main>;
}
