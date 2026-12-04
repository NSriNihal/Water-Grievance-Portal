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
    }
}, { timestamps: true })

export default mongoose.model("Ward", wardSchema)
