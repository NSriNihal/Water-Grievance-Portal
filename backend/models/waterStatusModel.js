import mongoose from "mongoose"

const waterStatusSchema = new mongoose.Schema({
    ward: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ward",
        required: true,
        unique: true
    },
    supplyStatus: {
        type: String,
        enum: ["Normal", "Disrupted"],
        default: "Normal"
    },
    qualityStatus: {
        type: String,
        enum: ["Normal", "Needs Review"],
        default: "Normal"
    },
    flowLpm: { type: Number, min: 0, default: null },
    tdsPpm: { type: Number, min: 0, default: null },
    source: {
        type: String,
        enum: ["esp32", "simulated"],
        default: "esp32"
    },
    isSimulated: {
        type: Boolean,
        default: false
    },
    sensorId: {
        type: String,
        default: ""
    },
    isDemo: {
        type: Boolean,
        default: false
    },
    demoKey: {
        type: String,
        default: null,
        index: true
    },
    updatedAt: { type: Date, default: Date.now }
}, { timestamps: true })

export default mongoose.model("WaterStatus", waterStatusSchema)
