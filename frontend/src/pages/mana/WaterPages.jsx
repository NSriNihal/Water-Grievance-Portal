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

import { apiUrl } from "../../api/apiUrl"

function usePortalData(path, token, refreshKey = 0, enabled = true, pollMs = 0) {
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
        const fetchOnce = () => {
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
        }
        fetchOnce()
        const timer = pollMs > 0 ? setInterval(fetchOnce, pollMs) : null
        return () => {
            cancelled = true
            if (timer) clearInterval(timer)
        }
    }, [enabled, path, pollMs, refreshKey, token])
    return { data, loading, error, reload }
}

const isComplaintOverdue = (complaint) =>
    complaint &&
    ["Pending", "Acknowledged", "In Progress"].includes(complaint.status) &&
    complaint.slaDueAt &&
    new Date(complaint.slaDueAt).getTime() < Date.now()

const getQualityState = (waterStatus) => {
    if (!waterStatus) return "No Data"
    if (waterStatus.qualityStatus === "Needs Review" || waterStatus.supplyStatus === "Disrupted") return "Unsafe"
    return "Normal"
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
    const overdue = isComplaintOverdue(complaint)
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
                {overdue && <span className="overdue-tag">OVERDUE SLA</span>}
                {complaint.sensorVerified && <span className="verified-tag">SENSOR VERIFIED</span>}
                <StatusPill status={complaint.status} />
                <small>{new Date(complaint.createdAt).toLocaleDateString()}</small>
            </div>
        </button>
    )
}

function SvgTrendChart({ title, unit, points, color, threshold = null }) {
    if (!points.length) {
        return <div className="empty-state"><strong>No {title} history</strong><p>Chart populates as readings arrive.</p></div>
    }
    const maxVal = Math.max(threshold || 0, ...points.map(p => p.value), 1)
    const width = 360
    const height = 110
    const pad = 12
    const coords = points.map((p, i) => {
        const x = points.length === 1 ? width / 2 : pad + (i / (points.length - 1)) * (width - pad * 2)
        const y = height - pad - (p.value / maxVal) * (height - pad * 2)
        return `${x.toFixed(1)},${y.toFixed(1)}`
    }).join(" ")
    const threshY = threshold != null ? height - pad - (threshold / maxVal) * (height - pad * 2) : null

    return (
        <div className="chart-card">
            <div className="chart-header">
                <strong>{title}</strong>
                <span>Latest: {points[points.length - 1]?.value ?? "—"} {unit}</span>
            </div>
            <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" role="img" aria-label={title}>
                {threshY != null && (
                    <line x1={pad} y1={threshY} x2={width - pad} y2={threshY} stroke="#d9534f" strokeDasharray="4 4" strokeWidth="1" />
                )}
                <polyline fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={coords} />
                {points.map((p, i) => {
                    const [cx, cy] = coords.split(" ")[i].split(",")
                    return <circle key={i} cx={cx} cy={cy} r="3" fill={color} />
                })}
            </svg>
        </div>
    )
}

export function DashboardPage({ kind = "citizen" }) {
    const { token, user } = useAuth()
    const navigate = useNavigate()
    const { data, loading, error } = usePortalData("/dashboard", token, 0, true, 30000)
    const titles = {
        citizen: ["Your water service dashboard", "CITIZEN WORKSPACE"],
        authority: ["Ward response overview", "WATER AUTHORITY"],
        admin: ["Water governance overview", "GOVERNMENT ADMIN"]
    }
    const roleLabel = kind === "admin" ? "Government Administrator" : kind === "authority" ? "Ward Water Authority" : "Citizen"
    const assignedWardText = kind === "authority"
        ? (data?.wardStats?.length ? data.wardStats.map(({ ward }) => `${ward.wardId} (${ward.name})`).join(", ") : "No wards assigned yet")
        : (user?.ward?.wardId ? `${user.ward.wardId} (${user.ward.name || ""})` : null)

    const downloadCsvReport = async () => {
        try {
            const response = await fetch(apiUrl("/water/reports/export?format=csv"), {
                credentials: "include",
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            })
            if (!response.ok) return
            const blob = await response.blob()
            const url = URL.createObjectURL(blob)
            const a = document.createElement("a")
            a.href = url
            a.download = `mana-neeru-report-${new Date().toISOString().slice(0, 10)}.csv`
            a.click()
            URL.revokeObjectURL(url)
        } catch {
            // ignore download errors
        }
    }

    return (
        <PortalShell title={titles[kind][0]} eyebrow={titles[kind][1]}>
            <LoadingOrError loading={loading} error={error}>
                <div className="welcome-band">
                    <div>
                        <span className="welcome-kicker">
                            GOOD DAY, {user?.fullName?.split(" ")[0]?.toUpperCase() || "WELCOME"} ·{" "}
                            <span className={data?.iotMode === "LIVE" ? "hardware-stamp" : "simulation-stamp"}>
                                {data?.iotMode === "LIVE" ? "LIVE IoT MODE" : "DEMO MODE · SIMULATED DATA"}
                            </span>
                        </span>
                        <h2>{kind === "citizen" ? "Stay informed about water in your ward." : kind === "authority" ? "Prioritize the issues that need your team." : "A clearer view of service conditions across wards."}</h2>
                        <p>{kind === "citizen" ? "Report a water issue, follow its progress, and check the latest ward updates." : "This overview reflects live complaints, SLA deadlines, and water status recorded in the system."}</p>
                        <div className="field-note" style={{ marginTop: "0.75rem", opacity: 0.9 }}>
                            <strong>{user?.fullName || "Portal User"}</strong> · {roleLabel} · {user?.email || "—"}
                            {user?.mobile ? ` · ${user.mobile}` : ""}
                            {assignedWardText ? ` · Assigned ward: ${assignedWardText}` : ""}
                            {data?.unreadNotifications > 0 ? ` · ${data.unreadNotifications} unread alert(s)` : ""}
                        </div>
                    </div>
                    {kind === "citizen" && <Link className="button-light" to="/citizen/complaints/new">Report an issue <span>→</span></Link>}
                    {kind === "admin" && (
                        <div className="report-actions">
                            <button type="button" className="button-light" onClick={downloadCsvReport}>Export CSV <span>↓</span></button>
                            <button type="button" className="button-light" onClick={() => window.print()}>Print PDF <span>⎙</span></button>
                            <Link className="button-light" to="/admin/users">Manage users <span>→</span></Link>
                        </div>
                    )}
                </div>

                {kind === "citizen" && (
                    <div className="stats-grid">
                        <StatCard label="TOTAL COMPLAINTS" value={data?.total} note="Submitted by you" />
                        <StatCard label="PENDING" value={data?.pendingCount} note="Awaiting review" tone="stat-amber" />
                        <StatCard label="ACKNOWLEDGED" value={data?.acknowledgedCount} note="Received by ward" />
                        <StatCard label="IN PROGRESS" value={data?.inProgressCount} note="Field team active" tone="stat-amber" />
                        <StatCard label="RESOLVED" value={data?.resolved} note="Marked as resolved" tone="stat-teal" />
                    </div>
                )}

                {kind === "authority" && (
                    <div className="stats-grid">
                        <StatCard label="ASSIGNED COMPLAINTS" value={data?.total} note="In your assigned wards" />
                        <StatCard label="PENDING" value={data?.pendingCount} note="Awaiting action" tone="stat-amber" />
                        <StatCard label="ACKNOWLEDGED" value={data?.acknowledgedCount} note="Reviewed by team" />
                        <StatCard label="IN PROGRESS" value={data?.inProgressCount} note="Work underway" tone="stat-amber" />
                        <StatCard label="RESOLVED" value={data?.resolved} note="Marked as resolved" tone="stat-teal" />
                        <StatCard label="OVERDUE SLA" value={data?.overdueCount} note="Past resolution deadline" tone="stat-red" />
                        <StatCard label="CRITICAL CONTAMINATION" value={data?.critical} note="Active priority alerts" tone="stat-red" />
                        <StatCard label="IOT ALERTS" value={data?.iotAlertCount} note={`${data?.leakageCount ?? 0} leakage · ${data?.noSupplyCount ?? 0} no supply`} tone="stat-red" />
                    </div>
                )}

                {kind === "admin" && (
                    <div className="stats-grid">
                        <StatCard label="REGISTERED CITIZENS" value={data?.totalCitizens} note="Citizen accounts" />
                        <StatCard label="WARD AUTHORITIES" value={data?.totalAuthorities} note="Assigned staff accounts" />
                        <StatCard label="TOTAL WARDS" value={data?.totalWards} note="Configured service wards" />
                        <StatCard label="TOTAL COMPLAINTS" value={data?.total} note="Across all wards" />
                        <StatCard label="OVERDUE SLA" value={data?.overdueCount} note="Past resolution target" tone="stat-red" />
                        <StatCard label="AVG RESOLUTION" value={data?.avgResolutionHours != null ? `${data.avgResolutionHours}h` : "—"} note="Mean time to resolve" tone="stat-teal" />
                        <StatCard label="CRITICAL ACTIVE" value={data?.critical} note="Contamination priority" tone="stat-red" />
                        <StatCard label="IOT ALERTS" value={data?.iotAlertCount} note="Sensor threshold alerts" tone="stat-amber" />
                    </div>
                )}

                <div className="section-heading">
                    <div><span className="page-eyebrow">LATEST ACTIVITY</span><h2>Recent complaints</h2></div>
                    <Link to={kind === "citizen" ? "/citizen/complaints" : `/${kind}/complaints`} className="text-link">View all <span>↗</span></Link>
                </div>
                <div className="surface-card complaint-list">
                    {data?.recentComplaints?.length ? data.recentComplaints.map(item =>
                    <ComplaintRow key={item._id} complaint={item} onClick={() => navigate(kind === "citizen" ? "/citizen/complaints" : `/${kind}/complaints`)} />
                    ) : <div className="empty-state"><strong>No complaints recorded yet</strong><p>New water service reports will appear here.</p></div>}
                </div>

                <div className="section-heading section-heading-spaced">
                    <div><span className="page-eyebrow">WARD SNAPSHOT</span><h2>Water service at a glance</h2></div>
                    <Link to={kind === "citizen" ? "/water-status" : kind === "admin" ? "/admin/wards" : "/authority/wards"} className="text-link">
                        {kind === "citizen" ? "Water status" : "Ward monitoring"} <span>↗</span>
                    </Link>
                </div>
                <div className="ward-card-grid">
                    {data?.wardStats?.length ? data.wardStats.map(({ ward, complaintCount, sensorHealth, qualityLabel, waterStatus }) => (
                        <div className="ward-card" key={ward._id}>
                            <div><span>{ward.wardId}</span><StatusPill status={qualityLabel || getQualityState(waterStatus)} /></div>
                            <strong>{ward.name}</strong>
                            <small>
                                Flow {waterStatus?.flowLpm ?? "—"} L/min · TDS {waterStatus?.tdsPpm ?? "—"} ppm · {complaintCount} complaint{complaintCount === 1 ? "" : "s"}
                            </small>
                            <small>
                                Sensor: {sensorHealth || "No Sensor"}
                                {waterStatus?.source ? ` · ${waterStatus.source === "simulated" || waterStatus.isSimulated ? "DEMO / SIMULATED" : "LIVE ESP32"}` : ""}
                                {waterStatus?.updatedAt ? ` · ${new Date(waterStatus.updatedAt).toLocaleString()}` : ""}
                            </small>
                        </div>
                    )) : <div className="empty-state"><strong>{kind === "authority" ? "No wards assigned" : "No wards configured"}</strong><p>{kind === "authority" ? "Ask an administrator to assign you to a ward." : "Ward status will appear once administrators configure wards."}</p></div>}
                </div>

                {kind === "admin" && data?.wardStats?.length > 0 && (
                    <>
                        <div className="section-heading section-heading-spaced">
                            <div><span className="page-eyebrow">WARD ANALYTICS</span><h2>Ward performance &amp; incident map</h2></div>
                            <Link to="/admin/audit-logs" className="text-link">System audit logs <span>↗</span></Link>
                        </div>
                        <div className="city-map-grid">
                            {data.wardStats.map(({ ward, activeCount, overdueCount, qualityLabel, sensorHealth }) => (
                                <div key={ward._id} className={`city-map-node quality-${(qualityLabel || "no-data").toLowerCase().replaceAll(" ", "-")}`}>
                                    <div className="city-map-top">
                                        <strong>{ward.wardId}</strong>
                                        <StatusPill status={qualityLabel || "No Data"} />
                                    </div>
                                    <div>{ward.name}</div>
                                    <small>{activeCount ?? 0} active · {overdueCount ?? 0} overdue · {sensorHealth}</small>
                                    {ward.coordinates?.latitude != null && ward.coordinates?.longitude != null && (
                                        <small>GPS: {ward.coordinates.latitude.toFixed(3)}, {ward.coordinates.longitude.toFixed(3)}</small>
                                    )}
                                </div>
                            ))}
                        </div>
                        <div className="surface-card readings-table-wrap" style={{ marginTop: "14px" }}>
                            <table className="readings-table">
                                <thead>
                                    <tr><th>WARD</th><th>AUTHORITY</th><th>TOTAL</th><th>ACTIVE</th><th>OVERDUE</th><th>RESOLVED</th><th>AVG TIME</th><th>SENSOR</th><th>QUALITY</th></tr>
                                </thead>
                                <tbody>
                                    {data.wardStats.map(({ ward, complaintCount, activeCount, overdueCount, resolvedCount, avgResolutionHours, sensorHealth, qualityLabel }) => (
                                        <tr key={ward._id}>
                                            <td><strong>{ward.wardId}</strong><small>{ward.name}</small></td>
                                            <td>{ward.assignedAuthority?.fullName || "Unassigned"}</td>
                                            <td>{complaintCount}</td>
                                            <td>{activeCount ?? 0}</td>
                                            <td>{overdueCount > 0 ? <span className="table-alert">{overdueCount}</span> : 0}</td>
                                            <td>{resolvedCount ?? 0}</td>
                                            <td>{avgResolutionHours != null ? `${avgResolutionHours}h` : "—"}</td>
                                            <td>{sensorHealth}</td>
                                            <td><StatusPill status={qualityLabel || "No Data"} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {kind !== "citizen" && (
                    <>
                        <div className="section-heading section-heading-spaced">
                            <div><span className="page-eyebrow">IOT TELEMETRY</span><h2>Recent sensor readings &amp; alerts</h2></div>
                            <Link to={`/${kind}/iot`} className="text-link">IoT monitoring <span>↗</span></Link>
                        </div>
                        <div className="surface-card readings-table-wrap">
                            {data?.recentReadings?.length ? (
                                <table className="readings-table">
                                    <thead>
                                        <tr><th>WARD</th><th>FLOW</th><th>TDS</th><th>ALERTS</th><th>SOURCE</th><th>RECORDED</th></tr>
                                    </thead>
                                    <tbody>
                                        {data.recentReadings.map(reading => (
                                            <tr key={reading._id}>
                                                <td><strong>{reading.ward?.wardId || "—"}</strong><small>{reading.ward?.name || ""}</small></td>
                                                <td>{reading.flowLpm} L/min</td>
                                                <td>{reading.tdsPpm} ppm</td>
                                                <td>{reading.alerts?.length ? reading.alerts.map(a => <span className="table-alert" key={a}>{a}</span>) : <span className="muted-cell">Normal</span>}</td>
                                                <td><span className={reading.source === "simulated" ? "simulation-stamp" : "hardware-stamp"}>{reading.source === "simulated" ? "SIMULATED" : "ESP32"}</span></td>
                                                <td>{new Date(reading.observedAt).toLocaleString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="empty-state"><strong>No sensor readings recorded</strong><p>Readings from ESP32 devices or admin simulations will appear here.</p></div>
                            )}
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
    const [duplicateInfo, setDuplicateInfo] = useState(null)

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

    const submit = async (event, confirmDuplicate = false) => {
        if (event) event.preventDefault()
        setError("")
        setSuccess("")
        setDuplicateInfo(null)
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
                body: JSON.stringify({ ...form, location, locationCoordinates, imageUrls, confirmDuplicate })
            })
            setSuccess("Your complaint has been submitted. You can follow updates in My complaints.")
            setForm({ category: categories[0], location: "", description: "" })
            setLocationCoordinates(null)
            setLocationMessage("")
            setFiles([])
            if (event?.target?.reset) event.target.reset()
        } catch (requestError) {
            if (requestError.status === 409 && requestError.data?.duplicateDetected) {
                setDuplicateInfo(requestError.data.existingComplaint || {})
                setError(requestError.message)
            } else {
                setError(requestError.message || "Unable to submit complaint")
            }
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
                    {duplicateInfo && (
                        <div className="iot-api-note" style={{ marginTop: "8px" }}>
                            <span>POSSIBLE DUPLICATE DETECTED</span>
                            <p>
                                Active complaint ({duplicateInfo.status}) at <strong>{duplicateInfo.location}</strong> submitted on {new Date(duplicateInfo.createdAt).toLocaleString()}.
                            </p>
                            <div className="form-actions" style={{ marginTop: "10px" }}>
                                <Link to="/citizen/complaints" className="text-link">View My complaints ↗</Link>
                                <button type="button" className="location-detect-button" onClick={() => submit(null, true)} disabled={busy}>
                                    Submit as separate complaint
                                </button>
                            </div>
                        </div>
                    )}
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
    const [feedbackRating, setFeedbackRating] = useState("5")
    const [feedbackComment, setFeedbackComment] = useState("")
    const [feedbackSaving, setFeedbackSaving] = useState(false)
    const [feedbackMsg, setFeedbackMsg] = useState("")
    const currentComplaint = complaints?.find(item => item._id === selected)

    const submitFeedback = async (unresolved = false) => {
        setFeedbackSaving(true)
        setActionError("")
        setFeedbackMsg("")
        try {
            await waterRequest(`/complaints/${selected}/feedback`, {
                token,
                method: "POST",
                body: JSON.stringify({
                    rating: unresolved ? null : Number(feedbackRating),
                    comment: feedbackComment,
                    unresolved
                })
            })
            setFeedbackMsg(unresolved ? "Complaint reopened and sent back to the ward authority." : "Thank you! Your feedback has been recorded.")
            setFeedbackComment("")
            await reload()
        } catch (requestError) {
            setActionError(requestError.message || "Unable to submit feedback")
        } finally {
            setFeedbackSaving(false)
        }
    }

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
                        {currentComplaint.slaDueAt && (
                            <div className="field-note" style={{ marginBottom: "10px" }}>
                                SLA target: <strong>{new Date(currentComplaint.slaDueAt).toLocaleString()}</strong>
                                {isComplaintOverdue(currentComplaint) && <span className="overdue-tag" style={{ marginLeft: "8px" }}>OVERDUE</span>}
                            </div>
                        )}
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
                        <div className="history-list">
                            <h3>Tracking timeline &amp; authority remarks</h3>
                            {(currentComplaint.statusHistory || []).map((item, index) => (
                                <div key={`${item.updatedAt}-${index}`}>
                                    <span className="history-dot" />
                                    <p>
                                        <strong>{item.status}{item.updatedBy?.fullName ? ` · ${item.updatedBy.fullName}` : ""}</strong>
                                        <small>{item.note} · {new Date(item.updatedAt).toLocaleString()}</small>
                                    </p>
                                </div>
                            ))}
                        </div>
                        {!authority && currentComplaint.status === "Resolved" && (
                            <div className="status-update-form">
                                <h3>Feedback &amp; resolution verification</h3>
                                {currentComplaint.citizenFeedback?.submittedAt && !currentComplaint.citizenFeedback?.unresolvedReopen && (
                                    <div className="form-success" style={{ marginBottom: "10px" }}>
                                        Rated {currentComplaint.citizenFeedback.rating}/5 {currentComplaint.citizenFeedback.comment ? `— "${currentComplaint.citizenFeedback.comment}"` : ""}
                                    </div>
                                )}
                                <label>
                                    Service rating
                                    <select value={feedbackRating} onChange={e => setFeedbackRating(e.target.value)}>
                                        <option value="5">5 — Excellent</option>
                                        <option value="4">4 — Good</option>
                                        <option value="3">3 — Fair</option>
                                        <option value="2">2 — Poor</option>
                                        <option value="1">1 — Unsatisfactory</option>
                                    </select>
                                </label>
                                <label>
                                    Remarks (required if reporting unresolved)
                                    <textarea value={feedbackComment} onChange={e => setFeedbackComment(e.target.value)} rows={2} maxLength={1000} placeholder="Share feedback or explain why the issue is still unresolved" />
                                </label>
                                {feedbackMsg && <div className="form-success">{feedbackMsg}</div>}
                                {actionError && <div className="form-error">{actionError}</div>}
                                <div className="form-actions">
                                    <button type="button" className="location-detect-button" disabled={feedbackSaving} onClick={() => submitFeedback(true)}>
                                        Report unresolved &amp; reopen
                                    </button>
                                    <button type="button" className="button-primary" disabled={feedbackSaving} onClick={() => submitFeedback(false)}>
                                        {feedbackSaving ? "Saving…" : "Submit feedback"} <span>→</span>
                                    </button>
                                </div>
                            </div>
                        )}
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
    const { data: wards, loading, error } = usePortalData("/wards", token, refresh, true, 30000)
    const { data: authorities, loading: authoritiesLoading } = usePortalData("/authorities", token, 0, admin)
    const [wardId, setWardId] = useState("")
    const [name, setName] = useState("")
    const [slaHours, setSlaHours] = useState("24")
    const [editingWard, setEditingWard] = useState(null)
    const [editForm, setEditForm] = useState({ name: "", slaHours: "24", latitude: "", longitude: "" })
    const [actionError, setActionError] = useState("")
    const [busyWard, setBusyWard] = useState("")
    const [creating, setCreating] = useState(false)

    const createWard = async event => {
        event.preventDefault()
        setCreating(true)
        setActionError("")
        try {
            await waterRequest("/wards", { token, method: "POST", body: JSON.stringify({ wardId, name, slaHours: Number(slaHours) }) })
            setWardId("")
            setName("")
            setSlaHours("24")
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

    const toggleWardActive = async (ward) => {
        setBusyWard(ward._id)
        setActionError("")
        try {
            await waterRequest(`/wards/${ward.wardId}`, {
                token,
                method: "PATCH",
                body: JSON.stringify({ isActive: ward.isActive === false })
            })
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to update ward status")
        } finally {
            setBusyWard("")
        }
    }

    const saveWardEdit = async (event) => {
        event.preventDefault()
        if (!editingWard) return
        setBusyWard(editingWard._id)
        setActionError("")
        try {
            await waterRequest(`/wards/${editingWard.wardId}`, {
                token,
                method: "PATCH",
                body: JSON.stringify({
                    name: editForm.name,
                    slaHours: Number(editForm.slaHours),
                    coordinates: { latitude: editForm.latitude, longitude: editForm.longitude }
                })
            })
            setEditingWard(null)
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to update ward")
        } finally {
            setBusyWard("")
        }
    }

    return (
        <PortalShell title="Ward monitoring" eyebrow={admin ? "GOVERNMENT ADMIN / WARDS" : "WATER AUTHORITY / WARDS"}>
            <div className="page-lead"><p>Monitor ward-level sensor connectivity, water quality (Normal / Unsafe / No Data), active complaints, and SLA targets.</p></div>
            {admin && <div className="surface-card create-ward-card">
                <div><span className="page-eyebrow">WARD CONFIGURATION</span><h2>Add a service ward</h2></div>
                <form className="ward-create-form" onSubmit={createWard}>
                    <label>Ward ID<input value={wardId} onChange={event => setWardId(event.target.value)} required placeholder="e.g. W12" /></label>
                    <label>Ward name<input value={name} onChange={event => setName(event.target.value)} required placeholder="Ward name" /></label>
                    <label>SLA (hrs)<input type="number" min="1" max="720" value={slaHours} onChange={event => setSlaHours(event.target.value)} required /></label>
                    <button className="button-primary" disabled={creating}>{creating ? "Adding…" : "Add ward"} <span>+</span></button>
                </form>
                {actionError && <div className="form-error">{actionError}</div>}
            </div>}
            {actionError && !admin && <div className="form-error">{actionError}</div>}
            <LoadingOrError loading={loading} error={error}>
                <div className="ward-monitor-list">
                    {wards?.length ? wards.map(ward => {
                        const quality = ward.qualityLabel || getQualityState(ward.waterStatus)
                        return (
                            <article className="ward-monitor-card" key={ward._id}>
                                <div className="ward-monitor-title">
                                    <span className="ward-code">{ward.wardId}</span>
                                    <div>
                                        <h2>{ward.name} {ward.isActive === false && <span className="overdue-tag">DEACTIVATED</span>}</h2>
                                        <small>
                                            Sensor: {ward.sensorHealth || "No Sensor"} · {ward.activeComplaints ?? 0} active ({ward.overdueComplaints ?? 0} overdue)
                                            {ward.waterStatus?.updatedAt ? ` · Last: ${new Date(ward.waterStatus.updatedAt).toLocaleString()}` : ""}
                                        </small>
                                    </div>
                                </div>
                                <div className="ward-monitor-metric"><small>FLOW</small><strong>{ward.waterStatus?.flowLpm ?? "—"} <em>L/min</em></strong></div>
                                <div className="ward-monitor-metric"><small>TDS</small><strong>{ward.waterStatus?.tdsPpm ?? "—"} <em>ppm</em></strong></div>
                                <div className="ward-monitor-metric"><small>QUALITY</small><StatusPill status={quality} /></div>
                                {admin ? (
                                    <div className="ward-admin-controls">
                                        <label className="assign-control">Assigned authority
                                            <select value={ward.assignedAuthority?._id || ""} disabled={busyWard === ward._id || authoritiesLoading} onChange={event => assignAuthority(ward, event.target.value)}>
                                                <option value="">Unassigned</option>
                                                {(authorities || []).map(authority => <option key={authority._id} value={authority._id}>{authority.fullName} · {authority.email}</option>)}
                                            </select>
                                        </label>
                                        <div className="ward-action-row">
                                            <button type="button" className="location-detect-button" onClick={() => {
                                                setEditingWard(ward)
                                                setEditForm({
                                                    name: ward.name,
                                                    slaHours: String(ward.slaHours || 24),
                                                    latitude: ward.coordinates?.latitude ?? "",
                                                    longitude: ward.coordinates?.longitude ?? ""
                                                })
                                            }}>Edit</button>
                                            <button type="button" className="location-detect-button" disabled={busyWard === ward._id} onClick={() => toggleWardActive(ward)}>
                                                {ward.isActive === false ? "Activate" : "Deactivate"}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="ward-monitor-metric"><small>AUTHORITY</small><strong>{ward.assignedAuthority?.fullName || "Not assigned"}</strong></div>
                                )}
                            </article>
                        )
                    }) : <div className="empty-state"><strong>No wards available</strong><p>{admin ? "Add a ward to begin monitoring and receive sensor readings." : "Your administrator has not assigned wards yet."}</p></div>}
                </div>
            </LoadingOrError>
            {editingWard && (
                <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setEditingWard(null) }}>
                    <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="edit-ward-title">
                        <button className="modal-close" onClick={() => setEditingWard(null)} aria-label="Close">×</button>
                        <span className="page-eyebrow">EDIT WARD · {editingWard.wardId}</span>
                        <h2 id="edit-ward-title">Update ward settings</h2>
                        <form className="portal-form" onSubmit={saveWardEdit}>
                            <label>Ward name<input value={editForm.name} onChange={e => setEditForm(c => ({ ...c, name: e.target.value }))} required /></label>
                            <label>Default SLA (hours)<input type="number" min="1" max="720" value={editForm.slaHours} onChange={e => setEditForm(c => ({ ...c, slaHours: e.target.value }))} required /></label>
                            <div className="form-grid">
                                <label>Latitude (optional)<input type="number" step="any" value={editForm.latitude} onChange={e => setEditForm(c => ({ ...c, latitude: e.target.value }))} /></label>
                                <label>Longitude (optional)<input type="number" step="any" value={editForm.longitude} onChange={e => setEditForm(c => ({ ...c, longitude: e.target.value }))} /></label>
                            </div>
                            <button className="button-primary" disabled={busyWard === editingWard._id}>Save ward changes <span>→</span></button>
                        </form>
                    </section>
                </div>
            )}
        </PortalShell>
    )
}

export function IoTMonitoringPage({ admin = false }) {
    const { token } = useAuth()
    const [refresh, setRefresh] = useState(0)
    const { data: readings, loading, error } = usePortalData("/sensor-readings", token, refresh, true, 30000)
    const { data: wards } = usePortalData("/wards", token, refresh, true, 30000)
    const [form, setForm] = useState({ ward_id: "", flow_lpm: "0", tds_ppm: "680", status: "ALERT" })
    const [notice, setNotice] = useState("")
    const [actionError, setActionError] = useState("")
    const [sending, setSending] = useState(false)
    const recentSlice = [...(readings || [])].slice(0, 15).reverse()
    const tdsPoints = recentSlice.map(r => ({ value: r.tdsPpm }))
    const flowPoints = recentSlice.map(r => ({ value: r.flowLpm }))
    const onlineCount = (wards || []).filter(w => w.sensorHealth === "Online").length
    const staleCount = (wards || []).filter(w => w.sensorHealth === "Stale").length
    const noSensorCount = (wards || []).filter(w => !w.sensorHealth || w.sensorHealth === "No Sensor").length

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
            <div className="iot-intro"><div><span className="page-eyebrow">ESP32 · YF-S201 · TDS</span><h2>Sensor readings for ward supply and water quality</h2><p>Zero flow generates a no-supply incident. TDS above 500 ppm raises a water quality alert. Sensor health: {onlineCount} online · {staleCount} stale · {noSensorCount} no sensor.</p></div><span className="sensor-threshold">TDS THRESHOLD <strong>500 ppm</strong></span></div>
            <div className="charts-grid">
                <SvgTrendChart title="Historical TDS Trend" unit="ppm" points={tdsPoints} color="#ad6d39" threshold={500} />
                <SvgTrendChart title="Historical Flow Rate" unit="L/min" points={flowPoints} color="#147c8e" />
            </div>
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
            <div className="section-heading section-heading-spaced"><div><span className="page-eyebrow">READING LOG</span><h2>Recent sensor activity &amp; linked complaints</h2></div></div>
            <LoadingOrError loading={loading} error={error}>
                <div className="surface-card readings-table-wrap">
                    {readings?.length ? <table className="readings-table"><thead><tr><th>WARD</th><th>FLOW</th><th>TDS</th><th>DETECTED ALERTS</th><th>LINKED COMPLAINTS</th><th>SOURCE</th><th>RECORDED</th></tr></thead><tbody>{readings.map(reading => <tr key={reading._id}>
                        <td><strong>{reading.ward?.wardId}</strong><small>{reading.ward?.name}</small></td>
                        <td>{reading.flowLpm} L/min</td><td>{reading.tdsPpm} ppm</td>
                        <td>{reading.alerts?.length ? reading.alerts.map(item => <span className="table-alert" key={item}>{item}</span>) : <span className="muted-cell">No threshold breached</span>}</td>
                        <td>{reading.complaints?.length ? reading.complaints.map(c => <Link key={c._id} to={admin ? "/admin/complaints" : "/authority/complaints"} className="text-link" style={{ marginRight: "6px" }}>{c.category} ({c.status})</Link>) : <span className="muted-cell">—</span>}</td>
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
    const { data: wards } = usePortalData("/wards", token, refresh)
    const [form, setForm] = useState({ fullName: "", email: "", mobile: "", password: "", wardId: "" })
    const [creating, setCreating] = useState(false)
    const [resetTarget, setResetTarget] = useState(null)
    const [tempPassword, setTempPassword] = useState("")
    const [wardTarget, setWardTarget] = useState(null)
    const [selectedWardIds, setSelectedWardIds] = useState([])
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

    const toggleActive = async (user) => {
        setBusyId(user._id)
        setMessage("")
        setActionError("")
        try {
            await waterRequest(`/users/${user._id}/status`, { token, method: "PATCH", body: JSON.stringify({ isActive: user.isActive === false }) })
            setMessage(`${user.fullName} is now ${user.isActive === false ? "active" : "deactivated"}.`)
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to update account status")
        } finally {
            setBusyId("")
        }
    }

    const submitResetPassword = async (event) => {
        event.preventDefault()
        if (!resetTarget) return
        setBusyId(resetTarget._id)
        setMessage("")
        setActionError("")
        try {
            const res = await waterRequest(`/users/${resetTarget._id}/reset-password`, {
                token,
                method: "POST",
                body: JSON.stringify({ temporaryPassword: tempPassword })
            })
            setMessage(res.message || "Temporary password updated.")
            setResetTarget(null)
            setTempPassword("")
        } catch (requestError) {
            setActionError(requestError.message || "Unable to reset password")
        } finally {
            setBusyId("")
        }
    }

    const saveAssignedWards = async (event) => {
        event.preventDefault()
        if (!wardTarget) return
        setBusyId(wardTarget._id)
        setMessage("")
        setActionError("")
        try {
            await waterRequest(`/users/${wardTarget._id}/wards`, {
                token,
                method: "PUT",
                body: JSON.stringify({ wardIds: selectedWardIds })
            })
            setMessage(`Updated ward assignments for ${wardTarget.fullName}: ${selectedWardIds.length ? selectedWardIds.join(", ") : "Unassigned"}.`)
            setWardTarget(null)
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to update ward assignments")
        } finally {
            setBusyId("")
        }
    }

    const createAuthority = async event => {
        event.preventDefault()
        setCreating(true)
        setMessage("")
        setActionError("")
        try {
            await waterRequest("/authorities", {
                token,
                method: "POST",
                body: JSON.stringify(form)
            })
            setMessage(`Ward Authority account created for ${form.email.trim().toLowerCase()}. Temporary password must be changed on first sign-in.`)
            setForm({ fullName: "", email: "", mobile: "", password: "", wardId: "" })
            setRefresh(value => value + 1)
        } catch (requestError) {
            setActionError(requestError.message || "Unable to create authority account")
        } finally {
            setCreating(false)
        }
    }

    return (
        <PortalShell title="User administration" eyebrow="GOVERNMENT ADMIN / PEOPLE">
            <div className="page-lead"><p>Manage citizen and water authority access, account status, and temporary password resets. Administrator access cannot be granted from this screen.</p></div>
            <div className="surface-card create-ward-card" style={{ marginBottom: "1.5rem" }}>
                <div><span className="page-eyebrow">AUTHORITY PROVISIONING</span><h2>Create Ward Authority account</h2></div>
                <form className="ward-create-form" onSubmit={createAuthority}>
                    <label>Full name<input value={form.fullName} onChange={e => setForm(c => ({ ...c, fullName: e.target.value }))} required placeholder="Authority name" /></label>
                    <label>Email<input type="email" value={form.email} onChange={e => setForm(c => ({ ...c, email: e.target.value }))} required placeholder="authority@example.com" /></label>
                    <label>Mobile<input type="tel" value={form.mobile} onChange={e => setForm(c => ({ ...c, mobile: e.target.value }))} required placeholder="10-digit mobile" /></label>
                    <label>Temporary password<input type="password" value={form.password} onChange={e => setForm(c => ({ ...c, password: e.target.value }))} required minLength={8} placeholder="Min 8 characters" /></label>
                    <label>Assign ward (optional)<select value={form.wardId} onChange={e => setForm(c => ({ ...c, wardId: e.target.value }))}><option value="">Unassigned</option>{(wards || []).map(w => <option key={w._id} value={w.wardId}>{w.wardId} — {w.name}</option>)}</select></label>
                    <button className="button-primary" disabled={creating}>{creating ? "Creating…" : "Create authority"} <span>+</span></button>
                </form>
            </div>
            {message && <div className="form-success">{message}</div>}
            {actionError && <div className="form-error">{actionError}</div>}
            <LoadingOrError loading={loading} error={error}>
                <div className="surface-card readings-table-wrap"><table className="readings-table user-table"><thead><tr><th>NAME</th><th>EMAIL</th><th>MOBILE</th><th>WARD(S)</th><th>ROLE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{users?.map(user => <tr key={user._id}>
                    <td><strong>{user.fullName}</strong></td><td>{user.email}</td><td>{user.mobile || "—"}</td>
                    <td>{user.assignedWards?.length ? user.assignedWards.map(w => w.wardId).join(", ") : (user.ward?.wardId || "—")}</td>
                    <td><select value={user.role === "user" ? "citizen" : user.role} disabled={busyId === user._id} onChange={event => setRole(user, event.target.value)}><option value="citizen">Citizen</option><option value="authority">Authority</option></select></td>
                    <td><span className={user.isActive === false ? "overdue-tag" : "verified-tag"}>{user.isActive === false ? "DEACTIVATED" : "ACTIVE"}</span></td>
                    <td>
                        <div className="ward-action-row">
                            {user.role === "authority" && (
                                <button
                                    type="button"
                                    className="location-detect-button"
                                    disabled={busyId === user._id}
                                    onClick={() => {
                                        setWardTarget(user)
                                        setSelectedWardIds((user.assignedWards || []).map(w => w.wardId))
                                    }}
                                >
                                    Manage wards
                                </button>
                            )}
                            <button type="button" className="location-detect-button" disabled={busyId === user._id} onClick={() => toggleActive(user)}>
                                {user.isActive === false ? "Activate" : "Deactivate"}
                            </button>
                            <button type="button" className="location-detect-button" disabled={busyId === user._id} onClick={() => { setResetTarget(user); setTempPassword("") }}>
                                Reset password
                            </button>
                        </div>
                    </td>
                </tr>)}</tbody></table>{!users?.length && <div className="empty-state"><strong>No citizen or authority accounts found</strong></div>}</div>
            </LoadingOrError>
            {resetTarget && (
                <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setResetTarget(null) }}>
                    <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="reset-pw-title">
                        <button className="modal-close" onClick={() => setResetTarget(null)} aria-label="Close">×</button>
                        <span className="page-eyebrow">SECURITY ACTION</span>
                        <h2 id="reset-pw-title">Reset password for {resetTarget.fullName}</h2>
                        <p className="detail-description">Set a new temporary password (minimum 8 characters). The user will be forced to change it on their next login.</p>
                        <form className="portal-form" onSubmit={submitResetPassword}>
                            <label>Temporary password<input type="password" minLength={8} required value={tempPassword} onChange={e => setTempPassword(e.target.value)} /></label>
                            <button className="button-primary" disabled={busyId === resetTarget._id}>Set temporary password <span>→</span></button>
                        </form>
                    </section>
                </div>
            )}
            {wardTarget && (
                <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setWardTarget(null) }}>
                    <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="assign-wards-title">
                        <button className="modal-close" onClick={() => setWardTarget(null)} aria-label="Close">×</button>
                        <span className="page-eyebrow">WARD ASSIGNMENT</span>
                        <h2 id="assign-wards-title">Assign wards to {wardTarget.fullName}</h2>
                        <p className="detail-description">Select one or more wards managed by {wardTarget.email}.</p>
                        <form className="portal-form" onSubmit={saveAssignedWards}>
                            <div style={{ display: "grid", gap: "8px", marginBottom: "12px" }}>
                                {(wards || []).map(w => {
                                    const checked = selectedWardIds.includes(w.wardId)
                                    return (
                                        <label key={w._id} style={{ display: "flex", alignItems: "center", gap: "8px", flexDirection: "row" }}>
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => setSelectedWardIds(curr => checked ? curr.filter(id => id !== w.wardId) : [...curr, w.wardId])}
                                            />
                                            <span><strong>{w.wardId}</strong> — {w.name} {w.assignedAuthority && w.assignedAuthority._id !== wardTarget._id ? `(currently ${w.assignedAuthority.fullName})` : ""}</span>
                                        </label>
                                    )
                                })}
                            </div>
                            <button className="button-primary" disabled={busyId === wardTarget._id}>Save ward assignments <span>→</span></button>
                        </form>
                    </section>
                </div>
            )}
        </PortalShell>
    )
}

export function AuditLogsPage() {
    const { token } = useAuth()
    const { data: logs, loading, error } = usePortalData("/audit-logs", token)
    return (
        <PortalShell title="System audit logs" eyebrow="GOVERNMENT ADMIN / AUDIT">
            <div className="page-lead"><p>Chronological record of administrative, complaint, and ward governance actions.</p></div>
            <LoadingOrError loading={loading} error={error}>
                <div className="surface-card readings-table-wrap">
                    {logs?.length ? (
                        <table className="readings-table">
                            <thead><tr><th>TIMESTAMP</th><th>ACTOR</th><th>ROLE</th><th>ACTION</th><th>TARGET</th><th>DETAILS</th></tr></thead>
                            <tbody>
                                {logs.map(log => (
                                    <tr key={log._id}>
                                        <td>{new Date(log.createdAt).toLocaleString()}</td>
                                        <td><strong>{log.actor?.fullName || "System"}</strong><small>{log.actor?.email || ""}</small></td>
                                        <td>{log.actorRole}</td>
                                        <td><span className="verified-tag">{log.action}</span></td>
                                        <td>{log.targetType} {log.targetId ? `(${log.targetId})` : ""}</td>
                                        <td>{log.details || "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : <div className="empty-state"><strong>No audit events recorded yet</strong></div>}
                </div>
            </LoadingOrError>
        </PortalShell>
    )
}
