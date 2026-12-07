import mongoose from "mongoose"

export const COMPLAINT_CATEGORIES = [
    "No Water Supply",
    "Water Leakage",
    "Contaminated Water",
    "Low Water Pressure",
    "Irregular Water Supply"
]

export const COMPLAINT_STATUSES = [
    "Pending",
    "Acknowledged",
    "In Progress",
    "Resolved",
    "Rejected"
]

const complaintSchema = new mongoose.Schema({
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    ward: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ward",
        default: null
    },
    category: {
        type: String,
        enum: COMPLAINT_CATEGORIES,
        required: true
    },
    description: {
        type: String,
        required: true,
        trim: true,
        maxlength: 2000
    },
    location: {
        type: String,
        required: true,
        trim: true,
        maxlength: 300
    },
    locationCoordinates: {
        latitude: { type: Number, min: -90, max: 90 },
        longitude: { type: Number, min: -180, max: 180 },
        _id: false
    },
    imageUrls: {
        type: [String],
        default: [],
        validate: value => value.length <= 3
    },
    status: {
        type: String,
        enum: COMPLAINT_STATUSES,
        default: "Pending"
    },
    priority: {
        type: String,
        enum: ["Normal", "High", "Critical"],
        default: "Normal"
    },
    resolutionNotes: {
        type: String,
        default: "",
        maxlength: 2000
    },
    sensorVerified: {
        type: Boolean,
        default: false
    },
    activeSensorIncident: {
        type: Boolean,
        default: false
    },
    source: {
        type: String,
        enum: ["citizen", "sensor"],
        default: "citizen"
    },
    statusHistory: [{
        status: { type: String, enum: COMPLAINT_STATUSES, required: true },
        note: { type: String, default: "" },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        updatedAt: { type: Date, default: Date.now }
    }],
    slaDueAt: {
        type: Date,
        default: null
    },
    resolvedAt: {
        type: Date,
        default: null
    },
    citizenFeedback: {
        rating: { type: Number, min: 1, max: 5, default: null },
        comment: { type: String, default: "", maxlength: 1000 },
        unresolvedReopen: { type: Boolean, default: false },
        submittedAt: { type: Date, default: null },
        _id: false
    },
    isDemo: {
        type: Boolean,
        default: false
    },
    demoKey: {
        type: String,
        default: null,
        index: true
    }
}, { timestamps: true })

complaintSchema.index({ ward: 1, category: 1, status: 1, createdAt: -1 })
complaintSchema.index({ createdBy: 1, createdAt: -1 })
complaintSchema.index(
    { ward: 1, category: 1 },
    { unique: true, partialFilterExpression: { activeSensorIncident: true } }
)

export default mongoose.model("Complaint", complaintSchema)
