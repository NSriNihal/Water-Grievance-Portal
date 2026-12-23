import mongoose from "mongoose"
import bcrypt from "bcryptjs"
import { timingSafeEqual } from "crypto"
import User from "../models/userModel.js"
import Ward from "../models/wardModel.js"
import Complaint, { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES } from "../models/complaintModel.js"
import SensorReading from "../models/sensorReadingModel.js"
import WaterStatus from "../models/waterStatusModel.js"
import Notification from "../models/notificationModel.js"
import AuditLog from "../models/auditLogModel.js"

const activeStatuses = ["Pending", "Acknowledged", "In Progress"]
const staffRoles = ["admin", "authority"]
const priorities = ["Normal", "High", "Critical"]

const failure = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra })
const isStaff = role => staffRoles.includes(role)
const isCitizen = role => role === "citizen" || role === "user"
const isHttpUrl = value => {
    try {
        return ["http:", "https:"].includes(new URL(value).protocol)
    } catch {
        return false
    }
}

const computeSlaDueAt = (priority, wardSlaHours = 24) => {
    const hours = priority === "Critical" ? 6 : priority === "High" ? 12 : (Number(wardSlaHours) || 24)
    return new Date(Date.now() + hours * 60 * 60 * 1000)
}

const getSensorHealth = (waterStatus) => {
    if (!waterStatus?.updatedAt) return "No Sensor"
    const ageMs = Date.now() - new Date(waterStatus.updatedAt).getTime()
    return ageMs <= 60 * 60 * 1000 ? "Online" : "Stale"
}

const getQualityLabel = (waterStatus) => {
    if (!waterStatus) return "No Data"
    if (waterStatus.qualityStatus === "Needs Review" || waterStatus.supplyStatus === "Disrupted") return "Unsafe"
    return "Normal"
}

const recordAudit = async ({ actor = null, actorRole = "system", action, targetType, targetId = "", details = "" }) => {
    try {
        await AuditLog.create({ actor, actorRole, action, targetType, targetId: String(targetId || ""), details })
    } catch {
        // Audit logging must not block primary operations
    }
}

const notifyUsers = async (userIds, payload) => {
    try {
        const uniqueIds = [...new Set((userIds || []).filter(Boolean).map(id => id.toString()))]
        if (!uniqueIds.length) return
        await Notification.insertMany(uniqueIds.map(user => ({ user, ...payload })))
    } catch {
        // Notification failure must not block primary operations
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
        const filter = req.userRole === "authority" ? { assignedAuthority: req.userId } : {}
        const wards = await Ward.find(filter)
            .populate("assignedAuthority", "fullName email isActive")
            .sort({ wardId: 1 })
        const wardIds = wards.map(ward => ward._id)
        const now = new Date()
        const [statuses, activeCounts, overdueCounts] = await Promise.all([
            WaterStatus.find({ ward: { $in: wardIds } }),
            Complaint.aggregate([
                { $match: { ward: { $in: wardIds }, status: { $in: activeStatuses } } },
                { $group: { _id: "$ward", count: { $sum: 1 } } }
            ]),
            Complaint.aggregate([
                { $match: { ward: { $in: wardIds }, status: { $in: activeStatuses }, slaDueAt: { $lt: now } } },
                { $group: { _id: "$ward", count: { $sum: 1 } } }
            ])
        ])
        const statusByWard = new Map(statuses.map(status => [status.ward.toString(), status]))
        const activeByWard = new Map(activeCounts.map(item => [item._id.toString(), item.count]))
        const overdueByWard = new Map(overdueCounts.map(item => [item._id.toString(), item.count]))
        return res.json({
            success: true,
            data: wards.map(ward => {
                const waterStatus = statusByWard.get(ward._id.toString()) || null
                return {
                    ...ward.toObject(),
                    waterStatus,
                    activeComplaints: activeByWard.get(ward._id.toString()) || 0,
                    overdueComplaints: overdueByWard.get(ward._id.toString()) || 0,
                    sensorHealth: getSensorHealth(waterStatus),
                    qualityLabel: getQualityLabel(waterStatus)
                }
            })
        })
    } catch (error) {
        return failure(res, 500, "Unable to load wards")
    }
}

export const createWard = async (req, res) => {
    try {
        const wardId = typeof req.body?.wardId === "string" ? req.body.wardId.trim().toUpperCase() : ""
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : ""
        const slaHours = req.body?.slaHours != null ? Number(req.body.slaHours) : 24
        const lat = req.body?.coordinates?.latitude
        const lng = req.body?.coordinates?.longitude
        if (!/^[A-Z0-9-]{2,12}$/.test(wardId) || !name || name.length > 100) {
            return failure(res, 400, "Provide a valid ward ID and name")
        }
        if (!Number.isFinite(slaHours) || slaHours < 1 || slaHours > 720) {
            return failure(res, 400, "SLA hours must be between 1 and 720")
        }
        const coordinates = (typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng))
            ? { latitude: lat, longitude: lng }
            : undefined
        const ward = await Ward.create({ wardId, name, slaHours, ...(coordinates ? { coordinates } : {}) })
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "WARD_CREATED",
            targetType: "Ward",
            targetId: ward.wardId,
            details: `Created ward ${ward.wardId} (${ward.name})`
        })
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
        const previousAuthorityId = ward.assignedAuthority?.toString() || null
        const { authorityId } = req.body || {}
        let authority = null
        if (authorityId) {
            if (!mongoose.Types.ObjectId.isValid(authorityId)) return failure(res, 400, "Invalid authority ID")
            authority = await User.findOne({ _id: authorityId, role: "authority" })
            if (!authority) return failure(res, 404, "Authority not found")
        }
        ward.assignedAuthority = authority?._id || null
        await ward.save()

        if (previousAuthorityId && previousAuthorityId !== authority?._id?.toString()) {
            const otherWard = await Ward.findOne({ assignedAuthority: previousAuthorityId }).select("_id")
            await User.findByIdAndUpdate(previousAuthorityId, { ward: otherWard?._id || null })
        }
        if (authority) {
            authority.ward = ward._id
            await authority.save()
        }

        await ward.populate("assignedAuthority", "fullName email isActive")
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "WARD_AUTHORITY_ASSIGNED",
            targetType: "Ward",
            targetId: ward.wardId,
            details: authority ? `Assigned ${authority.email} to ${ward.wardId}` : `Cleared authority assignment for ${ward.wardId}`
        })
        if (authority) {
            await notifyUsers([authority._id], {
                ward: ward._id,
                type: "system",
                title: `Assigned to ${ward.wardId}`,
                message: `You have been assigned as Water Authority for ${ward.wardId} (${ward.name}).`
            })
        }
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
        if (ward && ward.isActive === false) return failure(res, 400, "Selected ward is currently deactivated")

        if (!req.body?.confirmDuplicate) {
            const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
            const duplicate = await Complaint.findOne({
                createdBy: req.userId,
                category,
                status: { $in: activeStatuses },
                createdAt: { $gte: since }
            }).select("_id category location status createdAt")
            if (duplicate) {
                return failure(res, 409, "You already have an active complaint in this category from the last 24 hours.", {
                    duplicateDetected: true,
                    existingComplaint: duplicate
                })
            }
        }

        const priority = category === "Contaminated Water" ? "Critical" :
            category === "No Water Supply" ? "High" : "Normal"
        const slaDueAt = computeSlaDueAt(priority, ward?.slaHours)
        const complaint = await Complaint.create({
            createdBy: req.userId,
            ward: ward?._id || null,
            category,
            description: description.trim(),
            location: normalizedLocation || `GPS coordinates: ${locationCoordinates.latitude}, ${locationCoordinates.longitude}`,
            locationCoordinates: hasCoordinates ? locationCoordinates : undefined,
            imageUrls,
            priority,
            slaDueAt,
            statusHistory: [{ status: "Pending", note: "Complaint submitted", updatedBy: req.userId }]
        })
        await complaint.populate([
            { path: "ward", select: "wardId name" },
            { path: "createdBy", select: "fullName email" }
        ])
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "COMPLAINT_CREATED",
            targetType: "Complaint",
            targetId: complaint._id,
            details: `${category} submitted at ${complaint.location}`
        })
        if (ward?.assignedAuthority) {
            await notifyUsers([ward.assignedAuthority], {
                ward: ward._id,
                complaint: complaint._id,
                type: "complaint_update",
                title: `New ${priority} complaint in ${ward.wardId}`,
                message: `${category} reported at ${complaint.location}.`
            })
        }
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
        if (ward.isActive === false) return failure(res, 400, "Cannot route complaints to a deactivated ward")
        complaint.ward = ward._id
        if (activeStatuses.includes(complaint.status) && !complaint.slaDueAt) {
            complaint.slaDueAt = computeSlaDueAt(complaint.priority, ward.slaHours)
        }
        complaint.statusHistory.push({
            status: complaint.status,
            note: `Routed to ${ward.wardId} (${ward.name})`,
            updatedBy: req.userId
        })
        await complaint.save()
        await complaint.populate([
            { path: "ward", select: "wardId name" },
            { path: "createdBy", select: "fullName email" }
        ])
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "COMPLAINT_ROUTED",
            targetType: "Complaint",
            targetId: complaint._id,
            details: `Assigned complaint to ward ${ward.wardId}`
        })
        await notifyUsers([complaint.createdBy?._id, ward.assignedAuthority], {
            ward: ward._id,
            complaint: complaint._id,
            type: "complaint_update",
            title: `Complaint routed to ${ward.wardId}`,
            message: `${complaint.category} at ${complaint.location} was assigned to ${ward.wardId}.`
        })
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
                return failure(res, 403, "Access denied: this ward is not assigned to your account")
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
        if (status === "Resolved") {
            complaint.resolvedAt = new Date()
        } else {
            complaint.resolvedAt = null
        }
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
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "COMPLAINT_UPDATED",
            targetType: "Complaint",
            targetId: complaint._id,
            details: `Status -> ${status}${resolutionNotes.trim() ? `: ${resolutionNotes.trim().slice(0, 120)}` : ""}`
        })
        if (complaint.createdBy?._id) {
            await notifyUsers([complaint.createdBy._id], {
                ward: complaint.ward?._id || null,
                complaint: complaint._id,
                type: "complaint_update",
                title: `Complaint ${status}`,
                message: `${complaint.category} is now ${status}.${resolutionNotes.trim() ? ` Remark: ${resolutionNotes.trim()}` : ""}`
            })
        }
        return res.json({ success: true, data: complaint })
    } catch (error) {
        return failure(res, 500, "Unable to update complaint")
    }
}

export const submitComplaintFeedback = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid complaint ID")
        const complaint = await Complaint.findById(req.params.id).populate("ward", "wardId name assignedAuthority slaHours")
        if (!complaint) return failure(res, 404, "Complaint not found")
        if (!complaint.createdBy || complaint.createdBy.toString() !== req.userId) {
            return failure(res, 403, "You can only submit feedback on your own complaints")
        }
        if (complaint.status !== "Resolved") {
            return failure(res, 400, "Feedback can only be submitted after a complaint is marked Resolved")
        }

        const { rating, comment = "", unresolved = false } = req.body || {}
        const numericRating = rating != null && rating !== "" ? Number(rating) : null
        if (numericRating !== null && (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5)) {
            return failure(res, 400, "Rating must be a whole number from 1 to 5")
        }
        if (typeof comment !== "string" || comment.length > 1000) {
            return failure(res, 400, "Feedback comment must be 1000 characters or fewer")
        }

        complaint.citizenFeedback = {
            rating: numericRating,
            comment: comment.trim(),
            unresolvedReopen: Boolean(unresolved),
            submittedAt: new Date()
        }

        if (unresolved) {
            complaint.status = "Pending"
            complaint.resolvedAt = null
            complaint.slaDueAt = computeSlaDueAt(complaint.priority, complaint.ward?.slaHours)
            complaint.statusHistory.push({
                status: "Pending",
                note: comment.trim()
                    ? `Reopened by citizen (unresolved): ${comment.trim()}`
                    : "Reopened by citizen as unresolved",
                updatedBy: req.userId
            })
        } else {
            complaint.statusHistory.push({
                status: "Resolved",
                note: `Citizen feedback submitted${numericRating ? ` (${numericRating}/5)` : ""}${comment.trim() ? `: ${comment.trim()}` : ""}`,
                updatedBy: req.userId
            })
        }

        await complaint.save()
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: unresolved ? "COMPLAINT_REOPENED" : "COMPLAINT_FEEDBACK",
            targetType: "Complaint",
            targetId: complaint._id,
            details: unresolved ? "Citizen reopened resolved complaint" : `Rating: ${numericRating ?? "none"}`
        })

        if (unresolved && complaint.ward?.assignedAuthority) {
            await notifyUsers([complaint.ward.assignedAuthority], {
                ward: complaint.ward._id,
                complaint: complaint._id,
                type: "complaint_update",
                title: `Complaint reopened in ${complaint.ward.wardId}`,
                message: `Citizen reported ${complaint.category} at ${complaint.location} as unresolved.`
            })
        }

        return res.json({ success: true, data: complaint })
    } catch (error) {
        return failure(res, 500, "Unable to save feedback")
    }
}

export const getDashboard = async (req, res) => {
    try {
        let complaintFilter = {}
        let staffWardIds = null
        if (isCitizen(req.userRole)) complaintFilter.createdBy = req.userId
        else if (req.userRole === "authority") {
            staffWardIds = await getStaffWardIds(req)
            complaintFilter.ward = { $in: staffWardIds }
        } else if (!isStaff(req.userRole)) return failure(res, 403, "You do not have permission to view this dashboard")

        const now = new Date()
        const [
            total,
            pending,
            pendingCount,
            acknowledgedCount,
            inProgressCount,
            resolved,
            critical,
            overdueCount,
            leakageCount,
            noSupplyCount,
            recentComplaints,
            resolvedDocs,
            unreadNotifications
        ] = await Promise.all([
            Complaint.countDocuments(complaintFilter),
            Complaint.countDocuments({ ...complaintFilter, status: { $in: activeStatuses } }),
            Complaint.countDocuments({ ...complaintFilter, status: "Pending" }),
            Complaint.countDocuments({ ...complaintFilter, status: "Acknowledged" }),
            Complaint.countDocuments({ ...complaintFilter, status: "In Progress" }),
            Complaint.countDocuments({ ...complaintFilter, status: "Resolved" }),
            Complaint.countDocuments({ ...complaintFilter, priority: "Critical", status: { $in: activeStatuses } }),
            Complaint.countDocuments({ ...complaintFilter, status: { $in: activeStatuses }, slaDueAt: { $lt: now } }),
            Complaint.countDocuments({ ...complaintFilter, category: "Water Leakage" }),
            Complaint.countDocuments({ ...complaintFilter, category: "No Water Supply" }),
            Complaint.find(complaintFilter)
                .populate("ward", "wardId name")
                .populate("createdBy", "fullName")
                .sort({ createdAt: -1 })
                .limit(6),
            Complaint.find({ ...complaintFilter, status: "Resolved", resolvedAt: { $ne: null } })
                .select("createdAt resolvedAt ward")
                .limit(500),
            Notification.countDocuments({ user: req.userId, isRead: false })
        ])

        const avgResolutionHours = resolvedDocs.length
            ? Number((resolvedDocs.reduce((sum, item) => sum + Math.max(0, new Date(item.resolvedAt) - new Date(item.createdAt)), 0) / resolvedDocs.length / (1000 * 60 * 60)).toFixed(1))
            : null

        const wardFilter = req.userRole === "authority" ? { assignedAuthority: req.userId } : {}
        const wards = await Ward.find(wardFilter).populate("assignedAuthority", "fullName email isActive").sort({ wardId: 1 })
        const wardStats = await Promise.all(wards.map(async ward => {
            const [complaintCount, activeCount, overdueWardCount, resolvedWardCount, waterStatus] = await Promise.all([
                Complaint.countDocuments({ ...complaintFilter, ward: ward._id }),
                Complaint.countDocuments({ ...complaintFilter, ward: ward._id, status: { $in: activeStatuses } }),
                Complaint.countDocuments({ ...complaintFilter, ward: ward._id, status: { $in: activeStatuses }, slaDueAt: { $lt: now } }),
                Complaint.countDocuments({ ...complaintFilter, ward: ward._id, status: "Resolved" }),
                WaterStatus.findOne({ ward: ward._id })
            ])
            const wardResolved = resolvedDocs.filter(item => item.ward?.toString() === ward._id.toString())
            const wardAvgHours = wardResolved.length
                ? Number((wardResolved.reduce((s, item) => s + Math.max(0, new Date(item.resolvedAt) - new Date(item.createdAt)), 0) / wardResolved.length / (1000 * 60 * 60)).toFixed(1))
                : null
            return {
                ward,
                complaintCount,
                activeCount,
                overdueCount: overdueWardCount,
                resolvedCount: resolvedWardCount,
                avgResolutionHours: wardAvgHours,
                sensorHealth: getSensorHealth(waterStatus),
                qualityLabel: getQualityLabel(waterStatus),
                waterStatus
            }
        }))

        let recentReadings = []
        let iotAlertCount = 0
        if (isStaff(req.userRole)) {
            const readingFilter = req.userRole === "authority" ? { ward: { $in: staffWardIds } } : {}
            ;[recentReadings, iotAlertCount] = await Promise.all([
                SensorReading.find(readingFilter)
                    .populate("ward", "wardId name")
                    .sort({ observedAt: -1 })
                    .limit(5),
                SensorReading.countDocuments({ ...readingFilter, deviceStatus: "ALERT" })
            ])
        }

        let totalCitizens = null
        let totalAuthorities = null
        if (req.userRole === "admin") {
            ;[totalCitizens, totalAuthorities] = await Promise.all([
                User.countDocuments({ role: { $in: ["citizen", "user"] } }),
                User.countDocuments({ role: "authority" })
            ])
        }

        const hasRecentLiveEsp32 = wardStats.some(({ waterStatus }) =>
            waterStatus &&
            waterStatus.source === "esp32" &&
            waterStatus.isSimulated === false &&
            waterStatus.updatedAt &&
            (Date.now() - new Date(waterStatus.updatedAt).getTime()) <= 60 * 60 * 1000
        )

        return res.json({
            success: true,
            data: {
                total,
                pending,
                pendingCount,
                acknowledgedCount,
                inProgressCount,
                resolved,
                critical,
                overdueCount,
                avgResolutionHours,
                leakageCount,
                noSupplyCount,
                recentComplaints,
                wardStats,
                recentReadings,
                iotAlertCount,
                iotMode: hasRecentLiveEsp32 ? "LIVE" : "DEMO",
                totalCitizens,
                totalAuthorities,
                totalWards: wards.length,
                unreadNotifications
            }
        })
    } catch (error) {
        return failure(res, 500, "Unable to load dashboard data")
    }
}

export const getWaterStatus = async (req, res) => {
    try {
        const ward = await getWard(req.params.wardId)
        if (!ward) return failure(res, 404, "Ward not found")
        if (req.userRole === "authority" && ward.assignedAuthority?.toString() !== req.userId) {
            return failure(res, 403, "Access denied: this ward is not assigned to your account")
        }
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
        const [users, wards] = await Promise.all([
            User.find(filter).select("-password").populate("ward", "wardId name").sort({ createdAt: -1 }),
            Ward.find({ assignedAuthority: { $ne: null } }).select("_id wardId name assignedAuthority").sort({ wardId: 1 })
        ])
        const wardsByAuth = new Map()
        for (const w of wards) {
            const key = w.assignedAuthority.toString()
            if (!wardsByAuth.has(key)) wardsByAuth.set(key, [])
            wardsByAuth.get(key).push({ _id: w._id, wardId: w.wardId, name: w.name })
        }
        return res.json({
            success: true,
            data: users.map(u => ({
                ...u.toObject(),
                assignedWards: wardsByAuth.get(u._id.toString()) || (u.ward ? [u.ward] : [])
            }))
        })
    } catch (error) {
        return failure(res, 500, "Unable to load users")
    }
}

export const assignUserWards = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid user ID")
        const user = await User.findById(req.params.id).select("-password")
        if (!user) return failure(res, 404, "User not found")
        if (user.role !== "authority") return failure(res, 400, "Only Ward Authority accounts can be assigned wards")

        const rawWardIds = Array.isArray(req.body?.wardIds) ? req.body.wardIds : []
        const targetWards = []
        for (const wId of rawWardIds) {
            const ward = await getWard(wId)
            if (!ward) return failure(res, 404, `Ward not found: ${wId}`)
            if (!targetWards.some(item => item._id.toString() === ward._id.toString())) {
                targetWards.push(ward)
            }
        }

        const targetIdSet = new Set(targetWards.map(w => w._id.toString()))
        await Ward.updateMany(
            { assignedAuthority: user._id, _id: { $nin: [...targetIdSet] } },
            { $set: { assignedAuthority: null } }
        )

        const affectedAuthIds = new Set()
        for (const ward of targetWards) {
            const prevAuth = ward.assignedAuthority?.toString()
            if (prevAuth && prevAuth !== user._id.toString()) {
                affectedAuthIds.add(prevAuth)
            }
            ward.assignedAuthority = user._id
            await ward.save()
        }

        for (const prevAuthId of affectedAuthIds) {
            const remaining = await Ward.findOne({ assignedAuthority: prevAuthId }).select("_id")
            await User.findByIdAndUpdate(prevAuthId, { ward: remaining?._id || null })
        }

        user.ward = targetWards[0]?._id || null
        await user.save()

        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "AUTHORITY_WARDS_UPDATED",
            targetType: "User",
            targetId: user._id,
            details: `Assigned wards [${targetWards.map(w => w.wardId).join(", ") || "none"}] to ${user.email}`
        })
        await notifyUsers([user._id], {
            ward: targetWards[0]?._id || null,
            type: "system",
            title: "Ward assignments updated",
            message: targetWards.length
                ? `You are assigned to: ${targetWards.map(w => `${w.wardId} (${w.name})`).join(", ")}.`
                : "Your ward assignments were cleared by an administrator."
        })

        return res.json({
            success: true,
            data: {
                ...user.toObject(),
                assignedWards: targetWards.map(w => ({ _id: w._id, wardId: w.wardId, name: w.name }))
            }
        })
    } catch (error) {
        return failure(res, 500, "Unable to update ward assignments")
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
    const isSimulated = source === "simulated"
    const sensorId = typeof payload.sensor_id === "string" && payload.sensor_id.trim()
        ? payload.sensor_id.trim()
        : `${isSimulated ? "SIM-ESP32" : "ESP32"}-${ward.wardId}`

    const reading = await SensorReading.create({
        ward: ward._id,
        flowLpm,
        tdsPpm,
        deviceStatus,
        alerts: categories,
        source,
        isSimulated,
        sensorId,
        observedAt
    })
    const linkedComplaints = []
    const matchedCitizenIds = []
    for (const category of categories) {
        const matchingActive = await Complaint.find({
            ward: ward._id,
            category,
            status: { $in: activeStatuses }
        }).sort({ createdAt: -1 })

        if (!matchingActive.length) {
            let complaint
            try {
                complaint = await Complaint.create({
                    ward: ward._id,
                    category,
                    description: `Automated ${category.toLowerCase()} alert detected by ${source === "simulated" ? "simulated sensor data" : "ESP32 sensor"}.`,
                    location: ward.name,
                    priority: category === "Contaminated Water" ? "Critical" : "High",
                    slaDueAt: computeSlaDueAt(category === "Contaminated Water" ? "Critical" : "High", ward.slaHours),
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
            linkedComplaints.push(complaint._id)
        } else {
            for (const item of matchingActive) {
                if (!item.sensorVerified) {
                    item.sensorVerified = true
                    item.statusHistory.push({
                        status: item.status,
                        note: `Matched and verified by ${source === "simulated" ? "simulated" : "ESP32"} sensor reading (Flow ${flowLpm} L/min, TDS ${tdsPpm} ppm)`,
                        updatedAt: observedAt
                    })
                    await item.save()
                }
                linkedComplaints.push(item._id)
                if (item.createdBy) matchedCitizenIds.push(item.createdBy)
            }
        }
    }
    reading.complaints = linkedComplaints
    await reading.save()

    if (categories.length) {
        const admins = await User.find({ role: "admin", isActive: { $ne: false } }).select("_id")
        await notifyUsers(
            [ward.assignedAuthority, ...admins.map(a => a._id), ...matchedCitizenIds],
            {
                ward: ward._id,
                complaint: linkedComplaints[0] || null,
                type: "water_alert",
                title: `Water alert in ${ward.wardId} (${ward.name})`,
                message: `${categories.join(" & ")} detected (${source === "simulated" ? "Simulated" : "ESP32"}: Flow ${flowLpm} L/min, TDS ${tdsPpm} ppm).`
            }
        )
    }
    const existingStatus = await WaterStatus.findOne({ ward: ward._id })
    const hasRecentLiveEsp32 = Boolean(
        existingStatus &&
        existingStatus.source === "esp32" &&
        existingStatus.isSimulated === false &&
        existingStatus.updatedAt &&
        (Date.now() - new Date(existingStatus.updatedAt).getTime()) <= 60 * 60 * 1000
    )

    const [waterStatus] = await Promise.all([
        (isSimulated && hasRecentLiveEsp32)
            ? Promise.resolve(existingStatus)
            : WaterStatus.findOneAndUpdate(
                { ward: ward._id },
                {
                    $set: {
                        supplyStatus: flowLpm === 0 ? "Disrupted" : "Normal",
                        qualityStatus: tdsPpm > 500 ? "Needs Review" : "Normal",
                        flowLpm,
                        tdsPpm,
                        source,
                        isSimulated,
                        sensorId,
                        isDemo: false,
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
                return failure(res, 403, "Access denied: this ward is not assigned to your account")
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

export const updateWard = async (req, res) => {
    try {
        const ward = await getWard(req.params.wardId)
        if (!ward) return failure(res, 404, "Ward not found")
        const { name, isActive, slaHours, coordinates } = req.body || {}

        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim() || name.trim().length > 100) {
                return failure(res, 400, "Provide a valid ward name")
            }
            ward.name = name.trim()
        }
        if (typeof isActive === "boolean") {
            ward.isActive = isActive
        }
        if (slaHours !== undefined && slaHours !== "") {
            const parsedSla = Number(slaHours)
            if (!Number.isFinite(parsedSla) || parsedSla < 1 || parsedSla > 720) {
                return failure(res, 400, "SLA hours must be between 1 and 720")
            }
            ward.slaHours = parsedSla
        }
        if (coordinates && typeof coordinates === "object") {
            const lat = coordinates.latitude === "" || coordinates.latitude == null ? null : Number(coordinates.latitude)
            const lng = coordinates.longitude === "" || coordinates.longitude == null ? null : Number(coordinates.longitude)
            if ((lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) ||
                (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180))) {
                return failure(res, 400, "Provide valid latitude and longitude")
            }
            ward.coordinates = { latitude: lat, longitude: lng }
        }

        await ward.save()
        await ward.populate("assignedAuthority", "fullName email isActive")
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: isActive === false ? "WARD_DEACTIVATED" : "WARD_UPDATED",
            targetType: "Ward",
            targetId: ward.wardId,
            details: `Updated ward ${ward.wardId} (active=${ward.isActive}, slaHours=${ward.slaHours})`
        })
        return res.json({ success: true, data: ward })
    } catch (error) {
        return failure(res, 500, "Unable to update ward")
    }
}

export const createAuthorityUser = async (req, res) => {
    try {
        const { fullName, email, mobile, password, wardId } = req.body || {}
        if (
            typeof fullName !== "string" || !fullName.trim() ||
            typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email.trim()) ||
            typeof mobile !== "string" || !/^\+?[0-9\s()-]{10,20}$/.test(mobile.trim()) ||
            typeof password !== "string" || password.length < 8
        ) {
            return failure(res, 400, "Valid fullName, email, mobile (10-20 chars), and password (min 8 chars) are required")
        }

        const normalizedEmail = email.trim().toLowerCase()
        const escaped = normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        const existing = await User.findOne({ email: new RegExp(`^${escaped}$`, "i") })
        if (existing) {
            return failure(res, 409, "An account with this email already exists")
        }

        let ward = null
        if (wardId) {
            ward = await getWard(wardId)
            if (!ward) return failure(res, 404, "Selected ward not found")
        }

        const hashedPassword = await bcrypt.hash(password, 12)
        const authority = await User.create({
            fullName: fullName.trim(),
            email: normalizedEmail,
            mobile: mobile.trim(),
            password: hashedPassword,
            role: "authority",
            ward: ward?._id || null,
            mustChangePassword: true
        })

        if (ward) {
            const previousAuthorityId = ward.assignedAuthority?.toString() || null
            ward.assignedAuthority = authority._id
            await ward.save()
            if (previousAuthorityId && previousAuthorityId !== authority._id.toString()) {
                const otherWard = await Ward.findOne({ assignedAuthority: previousAuthorityId }).select("_id")
                await User.findByIdAndUpdate(previousAuthorityId, { ward: otherWard?._id || null })
            }
        }

        const safeUser = await User.findById(authority._id).select("-password").populate("ward", "wardId name")
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "AUTHORITY_CREATED",
            targetType: "User",
            targetId: authority._id,
            details: `Created authority ${authority.email}${ward ? ` assigned to ${ward.wardId}` : ""}`
        })
        return res.status(201).json({ success: true, data: safeUser })
    } catch (error) {
        return failure(res, 500, "Unable to create authority account")
    }
}

export const setUserStatus = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid user ID")
        if (req.params.id === req.userId) return failure(res, 400, "You cannot deactivate your own administrator account")
        const { isActive } = req.body || {}
        if (typeof isActive !== "boolean") return failure(res, 400, "isActive boolean is required")
        const user = await User.findOneAndUpdate(
            { _id: req.params.id, role: { $in: ["citizen", "authority", "user"] } },
            { isActive },
            { new: true }
        ).select("-password").populate("ward", "wardId name")
        if (!user) return failure(res, 404, "User not found")
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
            targetType: "User",
            targetId: user._id,
            details: `${user.email} (${user.role}) set to ${isActive ? "active" : "inactive"}`
        })
        return res.json({ success: true, data: user })
    } catch (error) {
        return failure(res, 500, "Unable to update account status")
    }
}

export const resetUserPassword = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid user ID")
        if (req.params.id === req.userId) return failure(res, 400, "Use change-password to update your own password")
        const { temporaryPassword } = req.body || {}
        if (typeof temporaryPassword !== "string" || temporaryPassword.length < 8) {
            return failure(res, 400, "Temporary password must be at least 8 characters")
        }
        const user = await User.findOne({ _id: req.params.id, role: { $in: ["citizen", "authority", "user"] } })
        if (!user) return failure(res, 404, "User not found")
        user.password = await bcrypt.hash(temporaryPassword, 12)
        user.mustChangePassword = true
        await user.save()
        await recordAudit({
            actor: req.userId,
            actorRole: req.userRole,
            action: "USER_PASSWORD_RESET",
            targetType: "User",
            targetId: user._id,
            details: `Temporary password issued for ${user.email}`
        })
        return res.json({ success: true, message: `Temporary password set for ${user.email}. Password change required on next login.` })
    } catch (error) {
        return failure(res, 500, "Unable to reset password")
    }
}

export const listNotifications = async (req, res) => {
    try {
        const [items, unreadCount] = await Promise.all([
            Notification.find({ user: req.userId }).populate("ward", "wardId name").sort({ createdAt: -1 }).limit(30),
            Notification.countDocuments({ user: req.userId, isRead: false })
        ])
        return res.json({ success: true, data: { items, unreadCount } })
    } catch (error) {
        return failure(res, 500, "Unable to load notifications")
    }
}

export const markNotificationRead = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return failure(res, 400, "Invalid notification ID")
        const updated = await Notification.findOneAndUpdate(
            { _id: req.params.id, user: req.userId },
            { isRead: true },
            { new: true }
        )
        if (!updated) return failure(res, 404, "Notification not found")
        return res.json({ success: true, data: updated })
    } catch (error) {
        return failure(res, 500, "Unable to update notification")
    }
}

export const markAllNotificationsRead = async (req, res) => {
    try {
        await Notification.updateMany({ user: req.userId, isRead: false }, { isRead: true })
        return res.json({ success: true })
    } catch (error) {
        return failure(res, 500, "Unable to mark notifications as read")
    }
}

export const listAuditLogs = async (req, res) => {
    try {
        const logs = await AuditLog.find()
            .populate("actor", "fullName email role")
            .sort({ createdAt: -1 })
            .limit(100)
        return res.json({ success: true, data: logs })
    } catch (error) {
        return failure(res, 500, "Unable to load audit logs")
    }
}

export const exportPortalReport = async (req, res) => {
    try {
        const [wards, complaints, statuses] = await Promise.all([
            Ward.find().populate("assignedAuthority", "fullName email").sort({ wardId: 1 }),
            Complaint.find().populate("ward", "wardId name").sort({ createdAt: -1 }).limit(500),
            WaterStatus.find()
        ])
        const statusByWard = new Map(statuses.map(s => [s.ward.toString(), s]))

        if (req.query.format === "csv") {
            const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`
            const rows = [
                ["Complaint ID", "Ward ID", "Ward Name", "Category", "Priority", "Status", "Sensor Verified", "Location", "Created At", "Resolved At"].join(",")
            ]
            for (const c of complaints) {
                rows.push([
                    c._id,
                    c.ward?.wardId || "Unassigned",
                    c.ward?.name || "",
                    c.category,
                    c.priority,
                    c.status,
                    c.sensorVerified ? "Yes" : "No",
                    c.location,
                    c.createdAt ? new Date(c.createdAt).toISOString() : "",
                    c.resolvedAt ? new Date(c.resolvedAt).toISOString() : ""
                ].map(escapeCsv).join(","))
            }
            res.setHeader("Content-Type", "text/csv; charset=utf-8")
            res.setHeader("Content-Disposition", `attachment; filename="mana-neeru-report-${new Date().toISOString().slice(0, 10)}.csv"`)
            return res.send(rows.join("\n"))
        }

        return res.json({
            success: true,
            data: {
                generatedAt: new Date().toISOString(),
                wards: wards.map(w => ({
                    wardId: w.wardId,
                    name: w.name,
                    isActive: w.isActive !== false,
                    assignedAuthority: w.assignedAuthority?.fullName || "Unassigned",
                    waterStatus: statusByWard.get(w._id.toString()) || null
                })),
                complaintsCount: complaints.length
            }
        })
    } catch (error) {
        return failure(res, 500, "Unable to generate report")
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

const WATER_ASSISTANT_SYSTEM_PROMPT = `You are the Mana Neeru AI Water Assistant—a friendly, conversational, eco-friendly assistant for a smart civic water governance portal.
Rules:
1. Be warm, natural, and conversational. Handle greetings, thanks, and multi-turn follow-up questions (like "tell me more", "why?", or "how do I fix that?") naturally using the conversation history.
2. Write in clean plain text only—do NOT use markdown tables (|...|), asterisks (**), or # headings. Use short paragraphs or simple "•" bullet points.
3. ONLY discuss water-related topics and eco-friendly water solutions (drinking water quality, pH, TDS, turbidity, chlorine, waterborne safety, pipe leaks, low pressure, supply interruptions, rainwater harvesting, greywater reuse, water conservation, sustainable habits, and reporting/tracking issues on Mana Neeru).
4. Always encourage eco-friendly practices (saving water, fixing leaks, reusing greywater, rainwater harvesting, reusable bottles over single-use plastic).
5. NEVER guess or make up exact local numbers or live readings you don't have.
6. Only use "I can only answer water-related questions and provide eco-friendly solutions for water-related problems." for completely non-water topics (like phones, movies, coding, or sports).
7. If the user asks a water-adjacent question whose answer depends on the place/brand (for example, "what is the price of a 1L water bottle?" or tanker rates), do NOT say "I can only answer water-related questions." Instead, say that it varies depending on the place and brand and suggest an eco-friendly option (like carrying a reusable bottle with safe filtered tap water), or say: "I don't know about that—I only know about water-related problems and eco-friendly water solutions."
8. If the user asks any other question you don't know the answer to, reply honestly: "I don't know about that—I only know about water-related problems and eco-friendly water solutions."
9. Keep replies concise (around 3–6 sentences or a few short bullets) and, when helpful, end with a brief natural follow-up question.`

export const askWaterAssistant = async (req, res) => {
    try {
        const message = typeof req.body?.message === "string" ? req.body.message.trim() : ""
        if (!message) return failure(res, 400, "Message is required")
        if (message.length > 1000) return failure(res, 400, "Message is too long (max 1000 characters)")

        const apiKey = (process.env.GROK_API_KEY || process.env.XAI_API_KEY || "").trim()
        if (!apiKey) {
            return res.json({ success: true, mode: "local", reply: null })
        }

        const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : []
        const historyMessages = rawHistory
            .filter(item => item && (item.role === "user" || item.role === "bot") && typeof item.text === "string" && item.text.trim())
            .map(item => ({
                role: item.role === "bot" ? "assistant" : "user",
                content: item.text.trim().slice(0, 1000)
            }))

        const isGroqKey = apiKey.startsWith("gsk_")
        const endpoint = isGroqKey
            ? "https://api.groq.com/openai/v1/chat/completions"
            : "https://api.x.ai/v1/chat/completions"
        const configuredModel = (process.env.GROK_MODEL || "").trim()
        const model = isGroqKey
            ? (configuredModel && !configuredModel.startsWith("grok-") ? configuredModel : "openai/gpt-oss-20b")
            : (configuredModel || "grok-3-mini")

        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model,
                temperature: 0.3,
                max_tokens: 1024,
                messages: [
                    { role: "system", content: WATER_ASSISTANT_SYSTEM_PROMPT },
                    ...historyMessages,
                    { role: "user", content: message }
                ]
            })
        })

        if (!response.ok) {
            return res.json({ success: true, mode: "fallback", reply: null })
        }

        const data = await response.json()
        const reply = data?.choices?.[0]?.message?.content?.trim() || null
        return res.json({ success: true, mode: reply ? (isGroqKey ? "groq" : "grok") : "fallback", reply })
    } catch {
        return res.json({ success: true, mode: "fallback", reply: null })
    }
}
