import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { waterRequest, uploadComplaintImage } from "../../api/waterApi"
import PortalShell from "../../components/mana/PortalShell"
import { useAuth } from "../../context/AuthContext"

const categories = [
    "No Water Supply",
    "Water Leakage",
    "Contaminated Water",
    "Low Water Pressure",
    "Irregular Water Supply"
]
const statuses = ["Pending", "Acknowledged", "In Progress", "Resolved", "Rejected"]

function usePortalData(path, token, refreshKey = 0, enabled = true) {
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState("")

    const reload = useCallback(async () => {
        setLoading(true)
        setError("")
        try {
            const result = await waterRequest(path, { token })
            setData(result.data)
        } catch (requestError) {
            setError(requestError.message || "Unable to load data")
        } finally {
            setLoading(false)
        }
    }, [path, token])

    useEffect(() => {
        let cancelled = false
        if (!enabled) return () => { cancelled = true }
        waterRequest(path, { token })
            .then(result => {
                if (cancelled) return
                setData(result.data)
                setError("")
                setLoading(false)
            })
            .catch(requestError => {
                if (cancelled) return
                setError(requestError.message || "Unable to load data")
                setLoading(false)
            })
        return () => { cancelled = true }
    }, [enabled, path, refreshKey, token])
    return { data, loading, error, reload }
}

function LoadingOrError({ loading, error, children }) {
    if (loading) return <div className="portal-message">Loading service information…</div>
    if (error) return <div className="portal-message error-message" role="alert">{error}</div>
    return children
}

function StatCard({ label, value, note, tone = "" }) {
    return (
        <div className={`stat-card ${tone}`}>
            <span className="stat-label">{label}</span>
            <strong>{value ?? "—"}</strong>
            <span className="stat-note">{note}</span>
        </div>
    )
}

function StatusPill({ status }) {
    const className = String(status || "Unknown").toLowerCase().replaceAll(" ", "-")
    return <span className={`status-pill status-${className}`}>{status || "No data"}</span>
}

function ComplaintRow({ complaint, onClick }) {
    return (
        <button type="button" className="complaint-row" onClick={onClick}>
            <div className="complaint-row-main">
                <span className={`priority-mark priority-${complaint.priority?.toLowerCase() || "normal"}`} />
                <div>
                    <strong>{complaint.category}</strong>
                    <small>{complaint.ward?.wardId || "Unassigned"} · {complaint.location}</small>
                </div>
            </div>
            <div className="complaint-row-meta">
                {complaint.sensorVerified && <span className="verified-tag">SENSOR VERIFIED</span>}
                <StatusPill status={complaint.status} />
                <small>{new Date(complaint.createdAt).toLocaleDateString()}</small>
            </div>
        </button>
    )
}

export function DashboardPage({ kind = "citizen" }) {
    const { token, user } = useAuth()
    const navigate = useNavigate()
    const { data, loading, error } = usePortalData("/dashboard", token)
    const titles = {
        citizen: ["Your water service dashboard", "CITIZEN WORKSPACE"],
        authority: ["Ward response overview", "WATER AUTHORITY"],
        admin: ["Water governance overview", "GOVERNMENT ADMIN"]
    }

    return (
        <PortalShell title={titles[kind][0]} eyebrow={titles[kind][1]}>
            <LoadingOrError loading={loading} error={error}>
                <div className="welcome-band">
                    <div>
                        <span className="welcome-kicker">GOOD DAY, {user?.fullName?.split(" ")[0]?.toUpperCase() || "WELCOME"}</span>
                        <h2>{kind === "citizen" ? "Stay informed about water in your ward." : kind === "authority" ? "Prioritize the issues that need your team." : "A clearer view of service conditions across wards."}</h2>
                        <p>{kind === "citizen" ? "Report a water issue, follow its progress, and check the latest ward updates." : "This overview reflects complaints and water status recorded in the system."}</p>
                    </div>
                    {kind === "citizen" && <Link className="button-light" to="/citizen/complaints/new">Report an issue <span>→</span></Link>}
                </div>
                <div className="stats-grid">
                    <StatCard label={kind === "citizen" ? "MY COMPLAINTS" : "TOTAL COMPLAINTS"} value={data?.total} note="Recorded in the system" />
                    <StatCard label="NEEDS ATTENTION" value={data?.pending} note="Pending or in progress" tone="stat-amber" />
                    <StatCard label="RESOLVED" value={data?.resolved} note="Marked as resolved" tone="stat-teal" />
                    {kind !== "citizen" && <StatCard label="CRITICAL ACTIVE" value={data?.critical} note="Contamination priority" tone="stat-red" />}
                </div>

                <div className="section-heading">
                    <div><span className="page-eyebrow">LATEST ACTIVITY</span><h2>Recent complaints</h2></div>
                    <Link to={kind === "citizen" ? "/citizen/complaints" : `/${kind}/complaints`} className="text-link">View all <span>↗</span></Link>
                </div>
                <div className="surface-card complaint-list">
                    {data?.recentComplaints?.length ? data.recentComplaints.map(item =>
                    <ComplaintRow key={item._id} complaint={item} onClick={() => navigate(kind === "citizen" ? "/citizen/complaints" : `/${kind}/complaints`)} />
                    ) : <div className="empty-state"><strong>No complaints recorded yet</strong><p>New water service reports will appear here.</p></div>}
                </div>

                {kind !== "citizen" && (
                    <>
                        <div className="section-heading section-heading-spaced">
                            <div><span className="page-eyebrow">WARD SNAPSHOT</span><h2>Water service at a glance</h2></div>
                            <Link to={kind === "admin" ? "/admin/wards" : "/authority/wards"} className="text-link">Ward monitoring <span>↗</span></Link>
                        </div>
                        <div className="ward-card-grid">
                            {data?.wardStats?.length ? data.wardStats.map(({ ward, complaintCount, waterStatus }) => (
                                <div className="ward-card" key={ward._id}>
                                    <div><span>{ward.wardId}</span><StatusPill status={waterStatus?.supplyStatus || "No data"} /></div>
                                    <strong>{ward.name}</strong>
                                    <small>{complaintCount} complaint{complaintCount === 1 ? "" : "s"} · TDS {waterStatus?.tdsPpm ?? "—"} ppm</small>
                                </div>
                            )) : <div className="empty-state"><strong>No wards assigned</strong><p>Ask an administrator to configure wards and assignments.</p></div>}
                        </div>
                    </>
                )}
            </LoadingOrError>
        </PortalShell>
    )
}

export function NewComplaintPage() {
    const { token } = useAuth()
    const [form, setForm] = useState({ category: categories[0], location: "", description: "" })
    const [locationCoordinates, setLocationCoordinates] = useState(null)
    const [locationMessage, setLocationMessage] = useState("")
    const [detectingLocation, setDetectingLocation] = useState(false)
    const [files, setFiles] = useState([])
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")
    const [success, setSuccess] = useState("")

    const updateField = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }))
    const detectLocation = () => {
        if (!navigator.geolocation) {
            setLocationMessage("Location detection is not supported by this browser. Enter an address instead.")
            return
        }

        setDetectingLocation(true)
        setLocationMessage("Requesting your current location…")
        navigator.geolocation.getCurrentPosition(
            position => {
                setLocationCoordinates({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude
                })
                setLocationMessage("Current location captured.")
                setDetectingLocation(false)
            },
            locationError => {
                const messages = {
                    1: "Location permission was denied. Enter an address instead.",
                    2: "Your location could not be determined. Try again or enter an address.",
                    3: "Location detection timed out. Try again or enter an address."
                }
                setLocationMessage(messages[locationError.code] || "Unable to detect location. Enter an address instead.")
                setDetectingLocation(false)
            },
            { enableHighAccuracy: true, timeout: 10000 }
        )
    }

    const submit = async event => {
        event.preventDefault()
        setError("")
        setSuccess("")
        setBusy(true)
        try {
            const imageUrls = []
            for (const file of files) imageUrls.push(await uploadComplaintImage(file, token))
            const location = form.location.trim() || (
                locationCoordinates
                    ? `GPS coordinates: ${locationCoordinates.latitude}, ${locationCoordinates.longitude}`
                    : ""
            )
            await waterRequest("/complaints", {
                token,
                method: "POST",
                body: JSON.stringify({ ...form, location, locationCoordinates, imageUrls })
            })
            setSuccess("Your complaint has been submitted. You can follow updates in My complaints.")
            setForm({ category: categories[0], location: "", description: "" })
            setLocationCoordinates(null)
            setLocationMessage("")
            setFiles([])
            event.target.reset()
        } catch (requestError) {
            setError(requestError.message || "Unable to submit complaint")
        } finally {
            setBusy(false)
        }
    }

    return (
        <PortalShell title="Submit a water complaint" eyebrow="CITIZEN SERVICES">
            <div className="form-page-intro"><p>Tell us what is happening. An administrator will route reports without a known ward.</p><span>Fields marked * are required</span></div>
            <div className="surface-card form-card">
                <form className="portal-form" onSubmit={submit}>
                    <label>Issue category *<select name="category" value={form.category} onChange={updateField}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
                    <label>Address or landmark {!locationCoordinates && "*"}<input name="location" value={form.location} onChange={updateField} required={!locationCoordinates} maxLength={300} placeholder="Street, landmark, or nearby address" />
                        <span className="field-note">Enter an address, or use GPS below. No ward selection is needed.</span>
                    </label>
                    <div className="location-detection">
                        <button className="location-detect-button" type="button" onClick={detectLocation} disabled={detectingLocation}>
                            {detectingLocation ? "Detecting location…" : locationCoordinates ? "Refresh current location" : "Use my current location"}
                        </button>
                        {locationCoordinates && <span className="field-note">GPS: {locationCoordinates.latitude.toFixed(6)}, {locationCoordinates.longitude.toFixed(6)}</span>}
                        {locationMessage && <span className="field-note" role="status">{locationMessage}</span>}
                    </div>
                    <label>Description *<textarea name="description" value={form.description} onChange={updateField} required minLength={10} maxLength={2000} rows={5} placeholder="Describe the issue, when it began, and who is affected." /><small className="field-note">Please include at least 10 characters and avoid sharing personal information.</small></label>
                    <label>Photos <span className="optional-label">OPTIONAL · UP TO 3 IMAGES</span><input type="file" accept="image/*" multiple onChange={event => {
                        const selected = Array.from(event.target.files || [])
                        if (selected.length > 3) setError("You can attach up to three images.")
                        else if (selected.some(file => file.size > 10 * 1024 * 1024)) setError("Each image must be smaller than 10 MB.")
                        else { setError(""); setFiles(selected) }
                    }} /><small className="field-note">Images are uploaded through the existing Cloudinary service. Submission works without photos.</small></label>
                    {error && <div className="form-error" role="alert">{error}</div>}
                    {success && <div className="form-success" role="status">{success}</div>}
                    <div className="form-actions"><Link to="/citizen/dashboard" className="text-link">Cancel</Link><button className="button-primary" disabled={busy}>{busy ? "Submitting…" : "Submit complaint"} <span>→</span></button></div>
                </form>
            </div>
        </PortalShell>
    )
}

export function MyComplaintsPage({ authority = false }) {
    const { token, user } = useAuth()
    const isAdmin = user?.role === "admin"
    const [filters, setFilters] = useState({ wardId: "", category: "", status: "", priority: "" })
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString()
    const path = `/complaints${query ? `?${query}` : ""}`
    const { data: complaints, loading, error, reload } = usePortalData(path, token)
    const { data: wards } = usePortalData("/wards", token, 0, authority)
    const [selected, setSelected] = useState("")
    const [notes, setNotes] = useState("")
    const [nextStatus, setNextStatus] = useState("")
    const [actionError, setActionError] = useState("")
    const [assignmentMessage, setAssignmentMessage] = useState("")
    const [assigningWard, setAssigningWard] = useState(false)
    const [saving, setSaving] = useState(false)
    const currentComplaint = complaints?.find(item => item._id === selected)

    const saveStatus = async event => {
        event.preventDefault()
        setSaving(true)
        setActionError("")
        try {
            await waterRequest(`/complaints/${selected}`, {
                token,
                method: "PATCH",
                body: JSON.stringify({ status: nextStatus, resolutionNotes: notes })
            })
            setSelected("")
            setNotes("")
            await reload()
        } catch (requestError) {
            setActionError(requestError.message || "Unable to update complaint")
        } finally {
            setSaving(false)
        }
    }

    const assignWard = async wardId => {
        setAssigningWard(true)
        setActionError("")
        setAssignmentMessage("")
        try {
            await waterRequest(`/complaints/${selected}/ward`, {
                token,
                method: "PATCH",
                body: JSON.stringify({ wardId })
            })
            setAssignmentMessage("Complaint assigned to the selected ward.")
            await reload()
        } catch (requestError) {
            setActionError(requestError.message || "Unable to assign complaint to ward")
        } finally {
            setAssigningWard(false)
        }
    }

    const updateFilter = event => setFilters(current => ({ ...current, [event.target.name]: event.target.value }))
    return (
        <PortalShell title={authority ? "Complaint management" : "My complaints"} eyebrow={authority ? "WARD RESPONSE DESK" : "CITIZEN SERVICES"}>
            <div className="list-toolbar">
                <p>{authority ? "Review issues in your assigned wards and record resolution updates." : "Follow the status and history of your water service reports."}</p>
                <div className="filter-row">
                    {authority && <select name="wardId" value={filters.wardId} onChange={updateFilter}><option value="">All wards</option>{(wards || []).map(ward => <option key={ward._id} value={ward.wardId}>{ward.wardId}</option>)}</select>}
                    {authority && <select name="category" value={filters.category} onChange={updateFilter}><option value="">All categories</option>{categories.map(item => <option key={item}>{item}</option>)}</select>}
                    {authority && <select name="priority" value={filters.priority} onChange={updateFilter}><option value="">All priorities</option>{["Critical", "High", "Normal"].map(item => <option key={item}>{item}</option>)}</select>}
                    <select name="status" value={filters.status} onChange={updateFilter}><option value="">All statuses</option>{statuses.map(item => <option key={item}>{item}</option>)}</select>
                </div>
            </div>
            <LoadingOrError loading={loading} error={error}>
                <div className="surface-card complaint-list">
                    {complaints?.length ? complaints.map(item => <ComplaintRow key={item._id} complaint={item} onClick={() => {
                        setSelected(item._id)
                        setNextStatus(item.status)
                        setNotes(item.resolutionNotes || "")
                        setActionError("")
                        setAssignmentMessage("")
                    }} />) : <div className="empty-state"><strong>No complaints match this view</strong><p>New reports and status updates will appear here.</p></div>}
                </div>
            </LoadingOrError>
            {currentComplaint && (
                <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelected("") }}>
                    <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="complaint-detail-title">
                        <button className="modal-close" onClick={() => setSelected("")} aria-label="Close details">×</button>
                        <span className="page-eyebrow">{currentComplaint.ward?.wardId || "UNASSIGNED"} · {currentComplaint.priority} PRIORITY</span>
                        <h2 id="complaint-detail-title">{currentComplaint.category}</h2>
                        <p className="detail-location">{currentComplaint.location}</p>
                        <p className="detail-description">{currentComplaint.description}</p>
                        {currentComplaint.sensorVerified && <div className="form-success">Sensor-Verified · linked to ward sensor readings</div>}
                        {!!currentComplaint.imageUrls?.length && <div className="image-preview-list">{currentComplaint.imageUrls.map(url => <a key={url} href={url} target="_blank" rel="noreferrer">View attached image ↗</a>)}</div>}
                        {isAdmin && <div className="complaint-ward-assignment">
                            <label>Route complaint to ward<select value={currentComplaint.ward?._id || ""} disabled={assigningWard || !wards?.length} onChange={event => {
                                if (event.target.value) assignWard(event.target.value)
                            }}>
                                <option value="" disabled>{wards?.length ? "Select a ward" : "Create a ward first"}</option>
                                {(wards || []).map(ward => <option key={ward._id} value={ward._id}>{ward.wardId} — {ward.name}</option>)}
                            </select></label>
                            {assignmentMessage && <div className="form-success" role="status">{assignmentMessage}</div>}
                        </div>}
                        <div className="history-list"><h3>Complaint history</h3>{(currentComplaint.statusHistory || []).map((item, index) => <div key={`${item.updatedAt}-${index}`}><span className="history-dot" /><p><strong>{item.status}</strong><small>{item.note} · {new Date(item.updatedAt).toLocaleString()}</small></p></div>)}</div>
                        {authority && <form className="portal-form status-update-form" onSubmit={saveStatus}>
                            <h3>Update complaint</h3>
                            <label>Status<select value={nextStatus} onChange={event => setNextStatus(event.target.value)}>{statuses.map(item => <option key={item}>{item}</option>)}</select></label>
                            <label>Resolution / update notes<textarea value={notes} onChange={event => setNotes(event.target.value)} maxLength={2000} rows={3} placeholder="Add an update visible in the complaint history" /></label>
                            {actionError && <div className="form-error">{actionError}</div>}
                            <button className="button-primary" disabled={saving}>{saving ? "Saving…" : "Save update"} <span>→</span></button>
                        </form>}
                    </section>
                </div>
            )}
        </PortalShell>
    )
}

export function WaterStatusPage() {
    const { token } = useAuth()
    const { data: wards, loading, error } = usePortalData("/wards", token)
    return (
        <PortalShell title="Ward water status" eyebrow="SUPPLY & QUALITY">
            <div className="page-lead"><p>Latest available ward readings and service status. Sensor-originated records are labelled; no data is not treated as a normal reading.</p><span className="live-label"><i /> LATEST REPORTED STATUS</span></div>
            <LoadingOrError loading={loading} error={error}>
                <div className="water-status-grid">
                    {wards?.length ? wards.map(ward => {
                        const status = ward.waterStatus
                        return <article className="water-status-card" key={ward._id}>
                            <div className="water-card-heading"><div><span className="ward-code">{ward.wardId}</span><h2>{ward.name}</h2></div><StatusPill status={status?.supplyStatus || "No data"} /></div>
                            <div className="reading-pair"><div><small>FLOW RATE</small><strong>{status?.flowLpm ?? "—"} <em>L/min</em></strong></div><div><small>TDS LEVEL</small><strong>{status?.tdsPpm ?? "—"} <em>ppm</em></strong></div></div>
                            <div className="quality-line"><span>Water quality</span><StatusPill status={status?.qualityStatus || "No data"} /></div>
                            <div className="status-source">Source: {status?.source === "simulated" ? "Simulated demonstration reading" : status?.source === "esp32" ? "ESP32 sensor reading" : "No sensor reading recorded"}{status?.updatedAt && <span> · Updated {new Date(status.updatedAt).toLocaleString()}</span>}</div>
                        </article>
                    }) : <div className="empty-state"><strong>No wards configured</strong><p>Ward service status will appear after government administrators configure wards.</p></div>}
                </div>
            </LoadingOrError>
        </PortalShell>
    )
}

export function WardMonitoringPage({ admin = false }) {
    const { token } = useAuth()
    const [refresh, setRefresh] = useState(0)
    const { data: wards, loading, error } = usePortalData("/wards", token, refresh)
    const { data: authorities, loading: authoritiesLoading } = usePortalData("/authorities", token, 0, admin)
    const [wardId, setWardId] = useState("")
    const [name, setName] = useState("")
    const [actionError, setActionError] = useState("")
    const [busyWard, setBusyWard] = useState("")
    const [creating, setCreating] = useState(false)

    const createWard = async event => {
        event.preventDefault()
        setCreating(true)
        setActionError("")
        try {
            await waterRequest("/wards", { token, method: "POST", body: JSON.stringify({ wardId, name }) })
            setWardId("")
            setName("")
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to create ward")
        } finally {
            setCreating(false)
        }
    }

    const assignAuthority = async (ward, authorityId) => {
        setBusyWard(ward._id)
        setActionError("")
        try {
            await waterRequest(`/wards/${ward.wardId}/authority`, {
                token,
                method: "PUT",
                body: JSON.stringify({ authorityId: authorityId || null })
            })
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to assign authority")
        } finally {
            setBusyWard("")
        }
    }

    return (
        <PortalShell title="Ward monitoring" eyebrow={admin ? "GOVERNMENT ADMIN / WARDS" : "WATER AUTHORITY / WARDS"}>
            <div className="page-lead"><p>Monitor ward-level complaints, supply flow, and available water quality readings.</p></div>
            {admin && <div className="surface-card create-ward-card">
                <div><span className="page-eyebrow">WARD CONFIGURATION</span><h2>Add a service ward</h2></div>
                <form className="ward-create-form" onSubmit={createWard}>
                    <label>Ward ID<input value={wardId} onChange={event => setWardId(event.target.value)} required placeholder="e.g. W12" /></label>
                    <label>Ward name<input value={name} onChange={event => setName(event.target.value)} required placeholder="Ward name" /></label>
                    <button className="button-primary" disabled={creating}>{creating ? "Adding…" : "Add ward"} <span>+</span></button>
                </form>
                {actionError && <div className="form-error">{actionError}</div>}
            </div>}
            {actionError && !admin && <div className="form-error">{actionError}</div>}
            <LoadingOrError loading={loading} error={error}>
                <div className="ward-monitor-list">
                    {wards?.length ? wards.map(ward => <article className="ward-monitor-card" key={ward._id}>
                        <div className="ward-monitor-title"><span className="ward-code">{ward.wardId}</span><div><h2>{ward.name}</h2><small>{ward.waterStatus?.source === "simulated" ? "Simulated reading" : ward.waterStatus?.source === "esp32" ? "ESP32 sensor" : "No sensor data"}</small></div></div>
                        <div className="ward-monitor-metric"><small>FLOW</small><strong>{ward.waterStatus?.flowLpm ?? "—"} <em>L/min</em></strong></div>
                        <div className="ward-monitor-metric"><small>TDS</small><strong>{ward.waterStatus?.tdsPpm ?? "—"} <em>ppm</em></strong><StatusPill status={ward.waterStatus?.qualityStatus || "No data"} /></div>
                        <div className="ward-monitor-metric"><small>SUPPLY</small><StatusPill status={ward.waterStatus?.supplyStatus || "No data"} /></div>
                        {admin ? <label className="assign-control">Assigned authority<select value={ward.assignedAuthority?._id || ""} disabled={busyWard === ward._id || authoritiesLoading} onChange={event => assignAuthority(ward, event.target.value)}><option value="">Unassigned</option>{(authorities || []).map(authority => <option key={authority._id} value={authority._id}>{authority.fullName} · {authority.email}</option>)}</select></label> : <div className="ward-monitor-metric"><small>AUTHORITY</small><strong>{ward.assignedAuthority?.fullName || "Not assigned"}</strong></div>}
                    </article>) : <div className="empty-state"><strong>No wards available</strong><p>{admin ? "Add a ward to begin monitoring and receive sensor readings." : "Your administrator has not assigned wards yet."}</p></div>}
                </div>
            </LoadingOrError>
        </PortalShell>
    )
}

export function IoTMonitoringPage({ admin = false }) {
    const { token } = useAuth()
    const [refresh, setRefresh] = useState(0)
    const { data: readings, loading, error } = usePortalData("/sensor-readings", token, refresh)
    const { data: wards } = usePortalData("/wards", token)
    const [form, setForm] = useState({ ward_id: "", flow_lpm: "0", tds_ppm: "680", status: "ALERT" })
    const [notice, setNotice] = useState("")
    const [actionError, setActionError] = useState("")
    const [sending, setSending] = useState(false)
    const simulate = async event => {
        event.preventDefault()
        setSending(true)
        setNotice("")
        setActionError("")
        try {
            const result = await waterRequest("/iot/simulate", {
                token,
                method: "POST",
                body: JSON.stringify({
                    ...form,
                    flow_lpm: Number(form.flow_lpm),
                    tds_ppm: Number(form.tds_ppm)
                })
            })
            setNotice(result.simulated ? "Simulated reading stored. This is demonstration data, not a physical sensor reading." : "Reading stored.")
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to submit simulated reading")
        } finally {
            setSending(false)
        }
    }
    return (
        <PortalShell title="IoT sensor monitoring" eyebrow={admin ? "GOVERNMENT ADMIN / IOT" : "WATER AUTHORITY / IOT"}>
            <div className="iot-intro"><div><span className="page-eyebrow">ESP32 · YF-S201 · TDS</span><h2>Sensor readings for ward supply and water quality</h2><p>Zero flow generates a no-supply incident. TDS above 500 ppm raises a water quality alert.</p></div><span className="sensor-threshold">TDS THRESHOLD <strong>500 ppm</strong></span></div>
            {admin && <section className="surface-card simulate-card">
                <div className="simulate-heading"><div><span className="page-eyebrow">DEMO MODE</span><h2>Simulate sensor data</h2></div><span className="simulation-stamp">SIMULATED · NOT HARDWARE</span></div>
                <p>Use this form to demonstrate the alert workflow when physical ESP32 hardware is unavailable.</p>
                <form className="simulation-form" onSubmit={simulate}>
                    <label>Ward<select value={form.ward_id} onChange={event => setForm(current => ({ ...current, ward_id: event.target.value }))} required><option value="">Select ward</option>{(wards || []).map(ward => <option key={ward._id} value={ward.wardId}>{ward.wardId} — {ward.name}</option>)}</select></label>
                    <label>Flow (L/min)<input type="number" min="0" step="0.1" value={form.flow_lpm} onChange={event => setForm(current => ({ ...current, flow_lpm: event.target.value }))} required /></label>
                    <label>TDS (ppm)<input type="number" min="0" step="1" value={form.tds_ppm} onChange={event => setForm(current => ({ ...current, tds_ppm: event.target.value }))} required /></label>
                    <label>Device status<select value={form.status} onChange={event => setForm(current => ({ ...current, status: event.target.value }))}><option>ALERT</option><option>NORMAL</option></select></label>
                    <button className="button-primary" disabled={sending || !(wards || []).length}>{sending ? "Sending…" : "Send simulated reading"} <span>→</span></button>
                </form>
                {notice && <div className="form-success">{notice}</div>}
                {actionError && <div className="form-error">{actionError}</div>}
            </section>}
            <div className="section-heading section-heading-spaced"><div><span className="page-eyebrow">READING LOG</span><h2>Recent sensor activity</h2></div></div>
            <LoadingOrError loading={loading} error={error}>
                <div className="surface-card readings-table-wrap">
                    {readings?.length ? <table className="readings-table"><thead><tr><th>WARD</th><th>FLOW</th><th>TDS</th><th>DETECTED ALERTS</th><th>SOURCE</th><th>RECORDED</th></tr></thead><tbody>{readings.map(reading => <tr key={reading._id}>
                        <td><strong>{reading.ward?.wardId}</strong><small>{reading.ward?.name}</small></td>
                        <td>{reading.flowLpm} L/min</td><td>{reading.tdsPpm} ppm</td>
                        <td>{reading.alerts?.length ? reading.alerts.map(item => <span className="table-alert" key={item}>{item}</span>) : <span className="muted-cell">No threshold breached</span>}</td>
                        <td><span className={reading.source === "simulated" ? "simulation-stamp" : "hardware-stamp"}>{reading.source === "simulated" ? "SIMULATED" : "ESP32"}</span></td>
                        <td>{new Date(reading.observedAt).toLocaleString()}</td>
                    </tr>)}</tbody></table> : <div className="empty-state"><strong>No sensor readings yet</strong><p>Readings appear when an ESP32 posts to the secured API or an administrator submits a simulation.</p></div>}
                </div>
            </LoadingOrError>
            {!admin && <div className="iot-api-note"><span>API INTEGRATION</span><p>POST sensor payloads to <code>/api/water/iot/readings</code> with the configured <code>x-api-key</code>. Never expose this key in the browser.</p></div>}
        </PortalShell>
    )
}

export function AdminUsersPage() {
    const { token } = useAuth()
    const [refresh, setRefresh] = useState(0)
    const { data: users, loading, error } = usePortalData("/users", token, refresh)
    const [message, setMessage] = useState("")
    const [actionError, setActionError] = useState("")
    const [busyId, setBusyId] = useState("")
    const setRole = async (user, role) => {
        setBusyId(user._id)
        setMessage("")
        setActionError("")
        try {
            await waterRequest(`/users/${user._id}/role`, { token, method: "PUT", body: JSON.stringify({ role }) })
            setMessage(`${user.fullName}'s role was updated.`)
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to update user")
        } finally {
            setBusyId("")
        }
    }
    return (
        <PortalShell title="User administration" eyebrow="GOVERNMENT ADMIN / PEOPLE">
            <div className="page-lead"><p>Manage citizen and water authority access. Administrator access cannot be granted from this screen.</p></div>
            {message && <div className="form-success">{message}</div>}
            {actionError && <div className="form-error">{actionError}</div>}
            <LoadingOrError loading={loading} error={error}>
                <div className="surface-card readings-table-wrap"><table className="readings-table user-table"><thead><tr><th>NAME</th><th>EMAIL</th><th>MOBILE</th><th>WARD</th><th>ROLE</th><th>JOINED</th></tr></thead><tbody>{users?.map(user => <tr key={user._id}>
                    <td><strong>{user.fullName}</strong></td><td>{user.email}</td><td>{user.mobile || "—"}</td><td>{user.ward?.wardId || "—"}</td>
                    <td><select value={user.role === "user" ? "citizen" : user.role} disabled={busyId === user._id} onChange={event => setRole(user, event.target.value)}><option value="citizen">Citizen</option><option value="authority">Authority</option></select></td>
                    <td>{new Date(user.createdAt).toLocaleDateString()}</td>
                </tr>)}</tbody></table>{!users?.length && <div className="empty-state"><strong>No citizen or authority accounts found</strong></div>}</div>
            </LoadingOrError>
        </PortalShell>
    )
}
