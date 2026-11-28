import { useState } from "react";
import type { AdminUser } from "../api.js";
import { Notice } from "../components/ui.js";

// Administrator view (F-01): platform access only, no financial data. Restyled per UI-specs.md v2.0.
export function Admin({ users, onChange }: { users: AdminUser[]; onChange: (user: AdminUser) => Promise<void> }) {
  const [error, setError] = useState(""); const [busyId, setBusyId] = useState<number | null>(null);
  async function toggle(user: AdminUser) {
    setBusyId(user.id); setError("");
    try { await onChange(user); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to change user status."); }
    finally { setBusyId(null); }
  }
  return <section aria-labelledby="admin-heading">
    <div className="page-header"><div><p className="eyebrow">ACCESS CONTROL</p><h1 id="admin-heading">User administration</h1><p className="text-secondary mb-0">Manage platform access. Financial accounts are not available to administrators.</p></div></div>
    <Notice error={error} />
    <div className="pm-card"><div className="table-responsive"><table className="table pm-table align-middle mb-0">
      <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Action</span></th></tr></thead>
      <tbody>{users.map((target) => <tr key={target.id}>
        <td>{target.name}</td><td>{target.email}</td><td><span className="badge-pill">{target.role}</span></td>
        <td><span className={`badge-pill ${target.enabled ? "badge-positive" : "badge-negative"}`}>{target.enabled ? "Enabled" : "Disabled"}</span></td>
        <td className="text-end"><button type="button" className={`btn btn-sm ${target.enabled ? "btn-danger-outline" : "btn-ghost"}`} disabled={busyId === target.id} onClick={() => void toggle(target)}>{target.enabled ? "Disable" : "Enable"} {target.name}</button></td>
      </tr>)}</tbody>
    </table></div></div>
  </section>;
}
