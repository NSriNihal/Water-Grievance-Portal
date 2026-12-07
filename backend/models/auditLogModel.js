import mongoose from "mongoose"

const auditLogSchema = new mongoose.Schema({
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    actorRole: {
        type: String,
        default: "system"
    },
    action: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    targetType: {
        type: String,
        required: true,
        trim: true,
        maxlength: 50
    },
    targetId: {
        type: String,
        default: ""
    },
    details: {
        type: String,
        default: "",
        maxlength: 500
    }
}, { timestamps: true })

auditLogSchema.index({ createdAt: -1 })

export default mongoose.model("AuditLog", auditLogSchema)
