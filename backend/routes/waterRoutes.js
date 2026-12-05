import express from "express"
import isAuth from "../middlewares/isAuth.js"
import { requireRole } from "../middlewares/requireRole.js"
import {
    assignWardAuthority,
    assignComplaintWard,
    createComplaint,
    createWard,
    getAuthorityOptions,
    getDashboard,
    getWaterStatus,
    getWards,
    getUsers,
    listComplaints,
    listSensorReadings,
    receiveSensorReading,
    setUserRole,
    simulateSensorReading,
    updateComplaint,
    validateSensorApiKey
} from "../controllers/waterController.js"

const router = express.Router()
const citizenRoles = ["citizen", "user"]
const staffRoles = ["authority", "admin"]

router.get("/dashboard", isAuth, getDashboard)
router.get("/wards", isAuth, getWards)
router.get("/wards/:wardId/status", isAuth, getWaterStatus)
router.post("/wards", isAuth, requireRole("admin"), createWard)
router.put("/wards/:wardId/authority", isAuth, requireRole("admin"), assignWardAuthority)
router.get("/authorities", isAuth, requireRole("admin"), getAuthorityOptions)
router.get("/users", isAuth, requireRole("admin"), getUsers)
router.put("/users/:id/role", isAuth, requireRole("admin"), setUserRole)

router.get("/complaints", isAuth, listComplaints)
router.post("/complaints", isAuth, requireRole(...citizenRoles), createComplaint)
router.patch("/complaints/:id/ward", isAuth, requireRole("admin"), assignComplaintWard)
router.patch("/complaints/:id", isAuth, requireRole(...staffRoles), updateComplaint)

router.get("/sensor-readings", isAuth, requireRole(...staffRoles), listSensorReadings)
router.post("/iot/readings", validateSensorApiKey, receiveSensorReading)
router.post("/iot/simulate", isAuth, requireRole("admin"), simulateSensorReading)

export default router
