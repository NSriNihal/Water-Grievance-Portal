import mongoose from "mongoose"
import { timingSafeEqual } from "crypto"
import User from "../models/userModel.js"
import Ward from "../models/wardModel.js"
import Complaint, { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES } from "../models/complaintModel.js"
import SensorReading from "../models/sensorReadingModel.js"
import WaterStatus from "../models/waterStatusModel.js"

const activeStatuses = ["Pending", "Acknowledged", "In Progress"]
const staffRoles = ["admin", "authority"]
const priorities = ["Normal", "High", "Critical"]

const failure = (res, status, message) => res.status(status).json({ success: false, message })
const isStaff = role => staffRoles.includes(role)
const isCitizen = role => role === "citizen" || role === "user"
const isHttpUrl = value => {
    try {
        return ["http:", "https:"].includes(new URL(value).protocol)
    } catch {
        return false
    }
}

const getWard = async id => {
    const wardId = String(id || "").trim().toUpperCase()
    if (!wardId) return null
    const conditions = [{ wardId }]
    if (mongoose.Types.ObjectId.isValid(wardId)) conditions.push({ _id: wardId })
    return Ward.findOne({ $or: conditions })
}

const getStaffWardIds = async req => {
    if (req.userRole === "admin") return null
    const wards = await Ward.find({ assignedAuthority: req.userId }).select("_id")
    return wards.map(ward => ward._id)
}

export const getWards = async (req, res) => {
    try {
        const wards = await Ward.find()
            .populate("assignedAuthority", "fullName email")
            .sort({ wardId: 1 })
        const statuses = await WaterStatus.find({ ward: { $in: wards.map(ward => ward._id) } })
        const statusByWard = new Map(statuses.map(status => [status.ward.toString(), status]))
        return res.json({
            success: true,
            data: wards.map(ward => ({
                ...ward.toObject(),
                waterStatus: statusByWard.get(ward._id.toString()) || null
            }))
        })
    } catch (error) {
        return failure(res, 500, "Unable to load wards")
    }
}

export const createWard = async (req, res) => {
    try {
        const wardId = typeof req.body?.wardId === "string" ? req.body.wardId.trim().toUpperCase() : ""
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : ""
        if (!/^[A-Z0-9-]{2,12}$/.test(wardId) || !name || name.length > 100) {
            return failure(res, 400, "Provide a valid ward ID and name")
        }
        const ward = await Ward.create({ wardId, name })
        return res.status(201).json({ success: true, data: ward })
    } catch (error) {
        if (error.code === 11000) return failure(res, 409, "That ward ID already exists")
        return failure(res, 500, "Unable to create ward")
    }
}

export const assignWardAuthority = async (req, res) => {
    try {
        const ward = await getWard(req.params.wardId)
        if (!ward) return failure(res, 404, "Ward not found")
        const { authorityId } = req.body || {}
        let authority = null
        if (authorityId) {
            if (!mongoose.Types.ObjectId.isValid(authorityId)) return failure(res, 400, "Invalid authority ID")
            authority = await User.findOne({ _id: authorityId, role: "authority" })
            if (!authority) return failure(res, 404, "Authority not found")
        }
        ward.assignedAuthority = authority?._id || null
        await ward.save()
        await ward.populate("assignedAuthority", "fullName email")
        return res.json({ success: true, data: ward })
    } catch (error) {
        return failure(res, 500, "Unable to assign ward authority")
    }
}

export const createComplaint = async (req, res) => {
    try {
        const { category, description, location, locationCoordinates, imageUrls = [] } = req.body || {}
        const wardId = req.body?.wardId
        const hasCoordinates = locationCoordinates &&
            typeof locationCoordinates.latitude === "number" &&
            Number.isFinite(locationCoordinates.latitude) &&
            locationCoordinates.latitude >= -90 &&
            locationCoordinates.latitude <= 90 &&
            typeof locationCoordinates.longitude === "number" &&
            Number.isFinite(locationCoordinates.longitude) &&
            locationCoordinates.longitude >= -180 &&
            locationCoordinates.longitude <= 180
        if (!COMPLAINT_CATEGORIES.includes(category)) return failure(res, 400, "Select a valid complaint category")
        if (typeof description !== "string" || description.trim().length < 10 || description.trim().length > 2000) {
            return failure(res, 400, "Description must be between 10 and 2000 characters")
        }
        if (locationCoordinates && !hasCoordinates) {
            return failure(res, 400, "Provide valid location coordinates")
        }
        const normalizedLocation = typeof location === "string" ? location.trim() : ""
        if ((!normalizedLocation && !hasCoordinates) || normalizedLocation.length > 300) {
            return failure(res, 400, "Provide an address or detect your current location")
        }
        if (!Array.isArray(imageUrls) || imageUrls.length > 3 || imageUrls.some(url =>
            typeof url !== "string" || !isHttpUrl(url)
        )) {
            return failure(res, 400, "Up to three valid image URLs are allowed")
        }
        const ward = wardId ? await getWard(wardId) : null
        if (wardId && !ward) return failure(res, 400, "Select an existing ward")
        const priority = category === "Contaminated Water" ? "Critical" :
            category === "No Water Supply" ? "High" : "Normal"
        const complaint = await Complaint.create({
            createdBy: req.userId,
            ward: ward?._id || null,
            category,
            description: description.trim(),
            location: normalizedLocation || `GPS coordinates: ${locationCoordinates.latitude}, ${locationCoordinates.longitude}`,
            locationCoordinates: hasCoordinates ? locationCoordinates : undefined,
            imageUrls,
            priority,
            statusHistory: [{ status: "Pending", note: "Complaint submitted", updatedBy: req.userId }]
        })
        await complaint.populate([
            { path: "ward", select: "wardId name" },
            { path: "createdBy", select: "fullName email" }
        ])
        return res.status(201).json({ success: true, data: complaint })
    } catch (error) {
        return failure(res, 500, "Unable to submit complaint")
    }
}

export const assignComplaintWard = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid complaint ID")
        const ward = await getWard(req.body?.wardId)
        if (!ward) return failure(res, 400, "Select an existing ward")
        const complaint = await Complaint.findById(req.params.id)
        if (!complaint) return failure(res, 404, "Complaint not found")
        complaint.ward = ward._id
        await complaint.save()
        await complaint.populate([
            { path: "ward", select: "wardId name" },
            { path: "createdBy", select: "fullName email" }
        ])
        return res.json({ success: true, data: complaint })
    } catch (error) {
        return failure(res, 500, "Unable to assign complaint to ward")
    }
}

export const listComplaints = async (req, res) => {
    try {
        const filter = {}
        if (isCitizen(req.userRole)) {
            filter.createdBy = req.userId
        } else if (req.userRole === "authority") {
            filter.ward = { $in: await getStaffWardIds(req) }
        } else if (!isStaff(req.userRole)) {
            return failure(res, 403, "You do not have permission to view complaints")
        }

        if (req.query.category && !COMPLAINT_CATEGORIES.includes(req.query.category)) {
            return failure(res, 400, "Invalid complaint category filter")
        }
        if (req.query.status && !COMPLAINT_STATUSES.includes(req.query.status)) {
            return failure(res, 400, "Invalid complaint status filter")
        }
        if (req.query.priority && !priorities.includes(req.query.priority)) {
            return failure(res, 400, "Invalid complaint priority filter")
        }
        for (const key of ["category", "status", "priority"]) {
            if (req.query[key]) filter[key] = req.query[key]
        }
        if (req.query.wardId) {
            const ward = await getWard(req.query.wardId)
            if (!ward) return res.json({ success: true, data: [] })
            if (Array.isArray(filter.ward?.$in) && !filter.ward.$in.some(id => id.toString() === ward._id.toString())) {
                return res.json({ success: true, data: [] })
            }
            filter.ward = ward._id
        }

        const complaints = await Complaint.find(filter)
            .populate("ward", "wardId name")
            .populate("createdBy", "fullName email mobile")
            .sort({ createdAt: -1 })
            .limit(200)
        return res.json({ success: true, data: complaints })
    } catch (error) {
        return failure(res, 500, "Unable to load complaints")
    }
}

export const updateComplaint = async (req, res) => {
    try {
        const { status, resolutionNotes = "" } = req.body || {}
        if (!COMPLAINT_STATUSES.includes(status)) return failure(res, 400, "Select a valid complaint status")
        if (typeof resolutionNotes !== "string" || resolutionNotes.length > 2000) {
            return failure(res, 400, "Resolution notes must be 2000 characters or fewer")
        }
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid complaint ID")
        const complaint = await Complaint.findById(req.params.id)
        if (!complaint) return failure(res, 404, "Complaint not found")
        if (req.userRole === "authority") {
            const wards = await getStaffWardIds(req)
            if (!complaint.ward || !wards.some(id => id.toString() === complaint.ward.toString())) {
                return failure(res, 403, "This complaint is outside your assigned wards")
            }
        } else if (req.userRole !== "admin") {
            return failure(res, 403, "Only water authority staff can update complaints")
        }
        complaint.status = status
        complaint.resolutionNotes = resolutionNotes.trim()
        if (["Resolved", "Rejected"].includes(status)) complaint.activeSensorIncident = false
        complaint.statusHistory.push({
            status,
            note: resolutionNotes.trim() || `Status updated to ${status}`,
            updatedBy: req.userId
        })
        await complaint.save()
        await complaint.populate([
            { path: "ward", select: "wardId name" },
            { path: "createdBy", select: "fullName email" },
            { path: "statusHistory.updatedBy", select: "fullName" }
        ])
        return res.json({ success: true, data: complaint })
    } catch (error) {
        return failure(res, 500, "Unable to update complaint")
    }
}

export const getDashboard = async (req, res) => {
    try {
        let complaintFilter = {}
        if (isCitizen(req.userRole)) complaintFilter.createdBy = req.userId
        else if (req.userRole === "authority") complaintFilter.ward = { $in: await getStaffWardIds(req) }
        else if (!isStaff(req.userRole)) return failure(res, 403, "You do not have permission to view this dashboard")

        const [total, pending, resolved, critical, recentComplaints] = await Promise.all([
            Complaint.countDocuments(complaintFilter),
            Complaint.countDocuments({ ...complaintFilter, status: { $in: ["Pending", "Acknowledged", "In Progress"] } }),
            Complaint.countDocuments({ ...complaintFilter, status: "Resolved" }),
            Complaint.countDocuments({ ...complaintFilter, priority: "Critical", status: { $in: activeStatuses } }),
            Complaint.find(complaintFilter)
                .populate("ward", "wardId name")
                .populate("createdBy", "fullName")
                .sort({ createdAt: -1 })
                .limit(6)
        ])
        const wardFilter = req.userRole === "authority" ? { assignedAuthority: req.userId } : {}
        const wards = await Ward.find(wardFilter).populate("assignedAuthority", "fullName")
        const wardStats = await Promise.all(wards.map(async ward => {
            const [complaintCount, waterStatus] = await Promise.all([
                Complaint.countDocuments({ ...complaintFilter, ward: ward._id }),
                WaterStatus.findOne({ ward: ward._id })
            ])
            return { ward, complaintCount, waterStatus }
        }))
        return res.json({
            success: true,
            data: { total, pending, resolved, critical, recentComplaints, wardStats }
        })
    } catch (error) {
        return failure(res, 500, "Unable to load dashboard data")
    }
}

export const getWaterStatus = async (req, res) => {
    try {
        const ward = await getWard(req.params.wardId)
        if (!ward) return failure(res, 404, "Ward not found")
        const [status, recentReading] = await Promise.all([
            WaterStatus.findOne({ ward: ward._id }),
            SensorReading.findOne({ ward: ward._id }).sort({ observedAt: -1 })
        ])
        return res.json({
            success: true,
            data: { ward, status, recentReading }
        })
    } catch (error) {
        return failure(res, 500, "Unable to load water status")
    }
}

export const getUsers = async (req, res) => {
    try {
        const filter = { role: { $in: ["citizen", "authority", "user"] } }
        if (req.query.role && ["citizen", "authority"].includes(req.query.role)) filter.role = req.query.role
        const users = await User.find(filter).select("-password").populate("ward", "wardId name").sort({ createdAt: -1 })
        return res.json({ success: true, data: users })
    } catch (error) {
        return failure(res, 500, "Unable to load users")
    }
}

export const setUserRole = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid user ID")
        const { role } = req.body || {}
        if (!["citizen", "authority"].includes(role)) return failure(res, 400, "Role must be citizen or authority")
        if (req.params.id === req.userId && role !== "admin") return failure(res, 400, "You cannot change your own administrator role")
        const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true, runValidators: true })
            .select("-password")
            .populate("ward", "wardId name")
        if (!user) return failure(res, 404, "User not found")
        return res.json({ success: true, data: user })
    } catch (error) {
        return failure(res, 500, "Unable to update user role")
    }
}

const acceptReading = async (payload, source) => {
    if (typeof payload.ward_id !== "string" || !payload.ward_id.trim()) {
        const error = new Error("ward_id is required")
        error.status = 400
        throw error
    }
    const ward = await getWard(payload.ward_id)
    if (!ward) {
        const error = new Error("Unknown ward_id")
        error.status = 404
        throw error
    }
    const flowLpm = Number(payload.flow_lpm)
    const tdsPpm = Number(payload.tds_ppm)
    const deviceStatus = typeof payload.status === "string" ? payload.status.toUpperCase() : ""
    if (payload.flow_lpm == null || payload.tds_ppm == null ||
        !Number.isFinite(flowLpm) || flowLpm < 0 || !Number.isFinite(tdsPpm) || tdsPpm < 0 ||
        !["NORMAL", "ALERT"].includes(deviceStatus)) {
        const error = new Error("Provide non-negative flow_lpm and tds_ppm values and status NORMAL or ALERT")
        error.status = 400
        throw error
    }
    const observedAt = payload.observed_at ? new Date(payload.observed_at) : new Date()
    if (Number.isNaN(observedAt.getTime())) {
        const error = new Error("observed_at must be a valid timestamp")
        error.status = 400
        throw error
    }

    const categories = []
    if (flowLpm === 0) categories.push("No Water Supply")
    if (tdsPpm > 500) categories.push("Contaminated Water")
    const reading = await SensorReading.create({
        ward: ward._id,
        flowLpm,
        tdsPpm,
        deviceStatus,
        alerts: categories,
        source,
        observedAt
    })
    const linkedComplaints = []
    for (const category of categories) {
        let complaint = await Complaint.findOne({
            ward: ward._id,
            category,
            status: { $in: activeStatuses }
        }).sort({ createdAt: -1 })
        if (!complaint) {
            try {
                complaint = await Complaint.create({
                    ward: ward._id,
                    category,
                    description: `Automated ${category.toLowerCase()} alert detected by ${source === "simulated" ? "simulated sensor data" : "ESP32 sensor"}.`,
                    location: ward.name,
                    priority: category === "Contaminated Water" ? "Critical" : "High",
                    sensorVerified: true,
                    activeSensorIncident: true,
                    source: "sensor",
                    statusHistory: [{
                        status: "Pending",
                        note: `Automatically generated from ${source === "simulated" ? "simulated" : "ESP32"} sensor alert`,
                        updatedAt: observedAt
                    }],
                    createdAt: observedAt
                })
            } catch (error) {
                if (error.code !== 11000) throw error
                complaint = await Complaint.findOne({
                    ward: ward._id,
                    category,
                    activeSensorIncident: true
                })
                if (!complaint) throw error
                complaint.sensorVerified = true
                await complaint.save()
            }
        } else {
            complaint.sensorVerified = true
            await complaint.save()
        }
        linkedComplaints.push(complaint._id)
    }
    reading.complaints = linkedComplaints
    await reading.save()
    const [waterStatus] = await Promise.all([
        WaterStatus.findOneAndUpdate(
            { ward: ward._id },
            {
                $set: {
                    supplyStatus: flowLpm === 0 ? "Disrupted" : "Normal",
                    qualityStatus: tdsPpm > 500 ? "Needs Review" : "Normal",
                    flowLpm,
                    tdsPpm,
                    source,
                    updatedAt: observedAt
                }
            },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
        ),
        reading.populate("complaints")
    ])
    return { reading, waterStatus, ward }
}

export const receiveSensorReading = async (req, res) => {
    try {
        const result = await acceptReading(req.body || {}, "esp32")
        return res.status(201).json({ success: true, data: result })
    } catch (error) {
        return failure(res, error.status || 500, error.status ? error.message : "Unable to store sensor reading")
    }
}

export const simulateSensorReading = async (req, res) => {
    try {
        const result = await acceptReading(req.body || {}, "simulated")
        return res.status(201).json({ success: true, simulated: true, data: result })
    } catch (error) {
        return failure(res, error.status || 500, error.status ? error.message : "Unable to simulate sensor reading")
    }
}

export const listSensorReadings = async (req, res) => {
    try {
        const filter = {}
        if (req.userRole === "authority") {
            filter.ward = { $in: await getStaffWardIds(req) }
        } else if (req.userRole !== "admin") {
            return failure(res, 403, "Only water authority staff can view sensor readings")
        }
        if (req.query.wardId) {
            const ward = await getWard(req.query.wardId)
            if (!ward) return res.json({ success: true, data: [] })
            if (Array.isArray(filter.ward?.$in) && !filter.ward.$in.some(id => id.toString() === ward._id.toString())) {
                return res.json({ success: true, data: [] })
            }
            filter.ward = ward._id
        }
        const readings = await SensorReading.find(filter)
            .populate("ward", "wardId name")
            .populate("complaints", "category status priority sensorVerified")
            .sort({ observedAt: -1 })
            .limit(100)
        return res.json({ success: true, data: readings })
    } catch (error) {
        return failure(res, 500, "Unable to load sensor readings")
    }
}

export const getAuthorityOptions = async (req, res) => {
    try {
        const authorities = await User.find({ role: "authority" }).select("_id fullName email")
        return res.json({ success: true, data: authorities })
    } catch (error) {
        return failure(res, 500, "Unable to load authorities")
    }
}

export const validateSensorApiKey = (req, res, next) => {
    const expected = process.env.SENSOR_API_KEY
    const provided = req.get("x-api-key") || ""
    if (!expected) return failure(res, 503, "Sensor ingestion is not configured")
    const expectedBuffer = Buffer.from(expected)
    const providedBuffer = Buffer.from(provided)
    if (expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
        return failure(res, 401, "Invalid sensor API key")
    }
    next()
}
