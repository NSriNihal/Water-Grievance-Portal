import { NavLink, useNavigate } from "react-router-dom"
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
        ["Water status", "/water-status", "06"]
    ]
}

function PortalShell({ children, title, eyebrow }) {
    const navigate = useNavigate()
    const { user, logout } = useAuth()
    const role = user?.role === "user" ? "citizen" : user?.role
    const links = linksByRole[role] || linksByRole.citizen

    const handleLogout = async () => {
        await logout()
        navigate("/login", { replace: true })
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
                    <div className="topbar-status">
                        <span className="online-dot" />
                        <span>Service portal</span>
                    </div>
                </header>
                <div className="portal-content">{children}</div>
            </main>
        </div>
    )
}

export default PortalShell
