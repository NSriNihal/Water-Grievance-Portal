import { useEffect, useState } from "react"
import { NavLink, useNavigate } from "react-router-dom"
import { requestJson } from "../../api/authApi"
import { waterRequest } from "../../api/waterApi"
import { useAuth } from "../../context/AuthContext"
import { roleHome } from "./rolePaths"

const linksByRole = {
    citizen: [
        ["Dashboard", "/citizen/dashboard", "01"],
        ["Submit a complaint", "/citizen/complaints/new", "02"],
        ["My complaints", "/citizen/complaints", "03"],
        ["Water status", "/water-status", "04"]
    ],
    authority: [
        ["Authority overview", "/authority/dashboard", "01"],
        ["Complaint management", "/authority/complaints", "02"],
        ["Ward monitoring", "/authority/wards", "03"],
        ["IoT monitoring", "/authority/iot", "04"],
        ["Water status", "/water-status", "05"]
    ],
    admin: [
        ["System overview", "/admin/dashboard", "01"],
        ["Complaint management", "/admin/complaints", "02"],
        ["Ward monitoring", "/admin/wards", "03"],
        ["IoT monitoring", "/admin/iot", "04"],
        ["User administration", "/admin/users", "05"],
        ["Audit logs", "/admin/audit-logs", "06"],
        ["Water status", "/water-status", "07"]
    ]
}

function PortalShell({ children, title, eyebrow }) {
    const navigate = useNavigate()
    const { user, token, logout, refreshUser } = useAuth()
    const role = user?.role === "user" ? "citizen" : user?.role
    const links = linksByRole[role] || linksByRole.citizen
    const [currentPassword, setCurrentPassword] = useState("")
    const [newPassword, setNewPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [pwError, setPwError] = useState("")
    const [pwSaving, setPwSaving] = useState(false)
    const [notifOpen, setNotifOpen] = useState(false)
    const [notifications, setNotifications] = useState([])
    const [unreadCount, setUnreadCount] = useState(0)

    useEffect(() => {
        if (!token) return undefined
        let cancelled = false
        const fetchNotifs = () => {
            waterRequest("/notifications", { token })
                .then(res => {
                    if (cancelled) return
                    setNotifications(res.data?.items || [])
                    setUnreadCount(res.data?.unreadCount || 0)
                })
                .catch(() => {})
        }
        fetchNotifs()
        const timer = setInterval(fetchNotifs, 30000)
        return () => {
            cancelled = true
            clearInterval(timer)
        }
    }, [token])

    const markAllRead = async () => {
        try {
            await waterRequest("/notifications/read-all", { token, method: "PATCH" })
            setNotifications(curr => curr.map(n => ({ ...n, isRead: true })))
            setUnreadCount(0)
        } catch {
            // ignore
        }
    }

    const markOneRead = async (id) => {
        try {
            await waterRequest(`/notifications/${id}/read`, { token, method: "PATCH" })
            setNotifications(curr => curr.map(n => n._id === id ? { ...n, isRead: true } : n))
            setUnreadCount(c => Math.max(0, c - 1))
        } catch {
            // ignore
        }
    }

    const handleLogout = async () => {
        await logout()
        navigate("/login", { replace: true })
    }

    const handleChangeTempPassword = async (event) => {
        event.preventDefault()
        setPwError("")
        if (newPassword.length < 8) {
            setPwError("New password must be at least 8 characters.")
            return
        }
        if (newPassword !== confirmPassword) {
            setPwError("New passwords do not match.")
            return
        }
        setPwSaving(true)
        try {
            await requestJson("/auth/change-password", {
                token,
                method: "POST",
                body: JSON.stringify({ currentPassword, newPassword })
            })
            setCurrentPassword("")
            setNewPassword("")
            setConfirmPassword("")
            await refreshUser()
        } catch (requestError) {
            setPwError(requestError.message || "Unable to update password.")
        } finally {
            setPwSaving(false)
        }
    }

    return (
        <div className="portal-frame">
            <aside className="portal-sidebar">
                <NavLink to={roleHome(role)} className="brand-lockup">
                    <span className="brand-mark" aria-hidden="true">
                        <svg viewBox="0 0 32 32" fill="none">
                            <path d="M16 3C12 9 6 15 6 20a10 10 0 0 0 20 0c0-5-6-11-10-17Z" fill="currentColor" />
                            <path d="M11 21c.7 2.2 2.4 3.4 5 3.7" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
                        </svg>
                    </span>
                    <span>
                        <strong>MANA NEERU</strong>
                        <small>Water governance portal</small>
                    </span>
                </NavLink>

                <div className="nav-section-label">WORKSPACE</div>
                <nav className="portal-nav" aria-label="Main navigation">
                    {links.map(([label, to, number]) => (
                        <NavLink key={to} to={to} className={({ isActive }) => `portal-nav-link${isActive ? " active" : ""}`}>
                            <span className="nav-index">{number}</span>
                            <span>{label}</span>
                        </NavLink>
                    ))}
                </nav>

                <div className="sidebar-bottom">
                    <div className="sidebar-help">
                        <span className="help-dot" />
                        <div>
                            <strong>Water is a shared responsibility</strong>
                            <p>Report an issue. Help your ward respond.</p>
                        </div>
                    </div>
                    <button className="sidebar-user" onClick={handleLogout} type="button">
                        <span className="avatar">{user?.fullName?.charAt(0)?.toUpperCase() || "M"}</span>
                        <span className="user-copy">
                            <strong>{user?.fullName || "Portal user"}</strong>
                            <small>{role === "admin" ? "Government administrator" : role === "authority" ? "Water authority" : "Citizen"}</small>
                        </span>
                        <span className="logout-glyph" aria-label="Log out">↗</span>
                    </button>
                </div>
            </aside>

            <main className="portal-main">
                <header className="portal-topbar">
                    <div>
                        <div className="page-eyebrow">{eyebrow || "MANA NEERU / WATER SERVICES"}</div>
                        <h1>{title}</h1>
                    </div>
                    <div className="topbar-actions">
                        <div className="notif-wrap">
                            <button
                                type="button"
                                className="notif-button"
                                onClick={() => setNotifOpen(o => !o)}
                                aria-label="Notifications"
                            >
                                🔔 Alerts {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
                            </button>
                            {notifOpen && (
                                <div className="notif-dropdown" role="region" aria-label="In-app notifications">
                                    <div className="notif-header">
                                        <strong>Notifications</strong>
                                        {unreadCount > 0 && (
                                            <button type="button" className="text-link" onClick={markAllRead}>
                                                Mark all read
                                            </button>
                                        )}
                                    </div>
                                    <div className="notif-list">
                                        {notifications.length ? notifications.map(n => (
                                            <button
                                                key={n._id}
                                                type="button"
                                                className={`notif-item${n.isRead ? "" : " unread"}`}
                                                onClick={() => { if (!n.isRead) markOneRead(n._id) }}
                                            >
                                                <strong>{n.title}</strong>
                                                <small>{n.message}</small>
                                                <span>{new Date(n.createdAt).toLocaleString()}</span>
                                            </button>
                                        )) : <div className="empty-state"><strong>No notifications</strong><p>Updates and water alerts appear here.</p></div>}
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="topbar-status">
                            <span className="online-dot" />
                            <span>Service portal</span>
                        </div>
                    </div>
                </header>
                <div className="portal-content">{children}</div>
            </main>
            {user?.mustChangePassword && (
                <div className="modal-backdrop">
                    <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="force-password-title">
                        <span className="page-eyebrow">SECURITY REQUIREMENT</span>
                        <h2 id="force-password-title">Update your temporary password</h2>
                        <p className="detail-description">
                            You signed in with a temporary password. Set a new personal password (minimum 8 characters) to continue using Mana Neeru.
                        </p>
                        <form className="portal-form" onSubmit={handleChangeTempPassword}>
                            <label>
                                Temporary / current password
                                <input
                                    type="password"
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    required
                                    autoComplete="current-password"
                                />
                            </label>
                            <label>
                                New password
                                <input
                                    type="password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                />
                            </label>
                            <label>
                                Confirm new password
                                <input
                                    type="password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                />
                            </label>
                            {pwError && <div className="form-error" role="alert">{pwError}</div>}
                            <div className="form-actions">
                                <button type="button" className="text-link" onClick={handleLogout}>Sign out</button>
                                <button type="submit" className="button-primary" disabled={pwSaving}>
                                    {pwSaving ? "Updating…" : "Save new password"} <span>→</span>
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    )
}

export default PortalShell
