import express from "express"
import isAuth from "../middlewares/isAuth.js"
import { requireRole } from "../middlewares/requireRole.js"
import {
    askWaterAssistant,
    assignWardAuthority,
    assignComplaintWard,
    assignUserWards,
    createAuthorityUser,
    createComplaint,
    createWard,
    exportPortalReport,
    getAuthorityOptions,
    getDashboard,
    getWaterStatus,
    getWards,
    getUsers,
    listAuditLogs,
    listComplaints,
    listNotifications,
    listSensorReadings,
    markAllNotificationsRead,
    markNotificationRead,
    receiveSensorReading,
    resetUserPassword,
    setUserRole,
    setUserStatus,
    simulateSensorReading,
    submitComplaintFeedback,
    updateComplaint,
    updateWard,
    validateSensorApiKey
} from "../controllers/waterController.js"

const router = express.Router()
const citizenRoles = ["citizen", "user"]
const staffRoles = ["authority", "admin"]

router.get("/dashboard", isAuth, getDashboard)
router.get("/wards", isAuth, getWards)
router.get("/wards/:wardId/status", isAuth, getWaterStatus)
router.post("/wards", isAuth, requireRole("admin"), createWard)
router.patch("/wards/:wardId", isAuth, requireRole("admin"), updateWard)
router.put("/wards/:wardId/authority", isAuth, requireRole("admin"), assignWardAuthority)
router.get("/authorities", isAuth, requireRole("admin"), getAuthorityOptions)
router.post("/authorities", isAuth, requireRole("admin"), createAuthorityUser)
router.get("/users", isAuth, requireRole("admin"), getUsers)
router.put("/users/:id/role", isAuth, requireRole("admin"), setUserRole)
router.put("/users/:id/wards", isAuth, requireRole("admin"), assignUserWards)
router.patch("/users/:id/status", isAuth, requireRole("admin"), setUserStatus)
router.post("/users/:id/reset-password", isAuth, requireRole("admin"), resetUserPassword)

router.get("/complaints", isAuth, listComplaints)
router.post("/complaints", isAuth, requireRole(...citizenRoles), createComplaint)
router.post("/complaints/:id/feedback", isAuth, requireRole(...citizenRoles), submitComplaintFeedback)
router.patch("/complaints/:id/ward", isAuth, requireRole("admin"), assignComplaintWard)
router.patch("/complaints/:id", isAuth, requireRole(...staffRoles), updateComplaint)

router.get("/notifications", isAuth, listNotifications)
router.patch("/notifications/read-all", isAuth, markAllNotificationsRead)
router.patch("/notifications/:id/read", isAuth, markNotificationRead)

router.get("/audit-logs", isAuth, requireRole("admin"), listAuditLogs)
router.get("/reports/export", isAuth, requireRole("admin"), exportPortalReport)

router.get("/sensor-readings", isAuth, requireRole(...staffRoles), listSensorReadings)
router.post("/iot/readings", validateSensorApiKey, receiveSensorReading)
router.post("/iot/simulate", isAuth, requireRole("admin"), simulateSensorReading)
router.post("/assistant", askWaterAssistant)

export default router
