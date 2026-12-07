import mongoose from "mongoose"

const notificationSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    ward: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ward",
        default: null
    },
    complaint: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Complaint",
        default: null
    },
    type: {
        type: String,
        enum: ["complaint_update", "water_alert", "system"],
        default: "system"
    },
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 140
    },
    message: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500
    },
    isRead: {
        type: Boolean,
        default: false
    }
}, { timestamps: true })

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 })

export default mongoose.model("Notification", notificationSchema)
