import mongoose from "mongoose"

const sensorReadingSchema = new mongoose.Schema({
    ward: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ward",
        required: true
    },
    flowLpm: {
        type: Number,
        required: true,
        min: 0
    },
    tdsPpm: {
        type: Number,
        required: true,
        min: 0
    },
    deviceStatus: {
        type: String,
        enum: ["NORMAL", "ALERT"],
        required: true
    },
    alerts: {
        type: [String],
        default: []
    },
    complaints: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Complaint"
    }],
    source: {
        type: String,
        enum: ["esp32", "simulated"],
        required: true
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
    observedAt: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true })

sensorReadingSchema.index({ ward: 1, observedAt: -1 })

export default mongoose.model("SensorReading", sensorReadingSchema)
