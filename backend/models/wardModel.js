import mongoose from "mongoose"

const wardSchema = new mongoose.Schema({
    wardId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    assignedAuthority: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    isActive: {
        type: Boolean,
        default: true
    },
    slaHours: {
        type: Number,
        default: 24,
        min: 1,
        max: 720
    },
    coordinates: {
        latitude: { type: Number, min: -90, max: 90, default: null },
        longitude: { type: Number, min: -180, max: 180, default: null },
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

export default mongoose.model("Ward", wardSchema)
