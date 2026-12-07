import { Navigate, Route, Routes } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import { roleHome } from "../components/mana/rolePaths"
import LandingPage from "../pages/mana/LandingPage"
import AuthPage from "../pages/mana/AuthPage"
import {
    AdminUsersPage,
    AuditLogsPage,
    DashboardPage,
    IoTMonitoringPage,
    MyComplaintsPage,
    NewComplaintPage,
    WardMonitoringPage,
    WaterStatusPage
} from "../pages/mana/WaterPages"

function PortalRedirect() {
    const { user, loading } = useAuth()
    if (loading) return <div className="portal-startup">Loading Mana Neeru…</div>
    return <Navigate to={user ? roleHome(user.role) : "/welcome"} replace />
}

function ProtectedPage({ children, roles }) {
    const { user, loading } = useAuth()
    if (loading) return <div className="portal-startup">Loading Mana Neeru…</div>
    if (!user) return <Navigate to="/login" replace />
    const role = user.role === "user" ? "citizen" : user.role
    if (!roles.includes(role)) return <Navigate to={roleHome(role)} replace />
    return children
}

const citizenRoles = ["citizen"]
const allRoles = ["citizen", "authority", "admin"]

function AppRoutes() {
    return (
        <Routes>
            <Route path="/" element={<PortalRedirect />} />
            <Route path="/welcome" element={<LandingPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/register" element={<AuthPage register />} />

            <Route path="/citizen/dashboard" element={<ProtectedPage roles={citizenRoles}><DashboardPage kind="citizen" /></ProtectedPage>} />
            <Route path="/citizen/complaints/new" element={<ProtectedPage roles={citizenRoles}><NewComplaintPage /></ProtectedPage>} />
            <Route path="/citizen/complaints" element={<ProtectedPage roles={citizenRoles}><MyComplaintsPage /></ProtectedPage>} />

            <Route path="/authority/dashboard" element={<ProtectedPage roles={["authority"]}><DashboardPage kind="authority" /></ProtectedPage>} />
            <Route path="/authority/complaints" element={<ProtectedPage roles={["authority"]}><MyComplaintsPage authority /></ProtectedPage>} />
            <Route path="/authority/wards" element={<ProtectedPage roles={["authority"]}><WardMonitoringPage /></ProtectedPage>} />
            <Route path="/authority/iot" element={<ProtectedPage roles={["authority"]}><IoTMonitoringPage /></ProtectedPage>} />

            <Route path="/admin/dashboard" element={<ProtectedPage roles={["admin"]}><DashboardPage kind="admin" /></ProtectedPage>} />
            <Route path="/admin/complaints" element={<ProtectedPage roles={["admin"]}><MyComplaintsPage authority /></ProtectedPage>} />
            <Route path="/admin/wards" element={<ProtectedPage roles={["admin"]}><WardMonitoringPage admin /></ProtectedPage>} />
            <Route path="/admin/iot" element={<ProtectedPage roles={["admin"]}><IoTMonitoringPage admin /></ProtectedPage>} />
            <Route path="/admin/users" element={<ProtectedPage roles={["admin"]}><AdminUsersPage /></ProtectedPage>} />
            <Route path="/admin/audit-logs" element={<ProtectedPage roles={["admin"]}><AuditLogsPage /></ProtectedPage>} />

            <Route path="/water-status" element={<ProtectedPage roles={allRoles}><WaterStatusPage /></ProtectedPage>} />
            <Route path="*" element={<PortalRedirect />} />
        </Routes>
    )
}

export default AppRoutes
