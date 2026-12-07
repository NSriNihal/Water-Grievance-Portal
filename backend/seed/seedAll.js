import dotenv from "dotenv"
import path from "path"
import fs from "fs"
import { fileURLToPath } from "url"
import mongoose from "mongoose"
import connectDb from "../config/db.js"
import User from "../models/userModel.js"
import Ward from "../models/wardModel.js"
import Complaint from "../models/complaintModel.js"
import WaterStatus from "../models/waterStatusModel.js"
import SensorReading from "../models/sensorReadingModel.js"
import { seedWards } from "./seedWards.js"
import { seedUsers } from "./seedUsers.js"
import { seedWaterStatus } from "./seedWaterStatus.js"
import { seedComplaints } from "./seedComplaints.js"
import { seedSensorReadings } from "./seedSensorReadings.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, "../.env") })

async function cleanupDemoData() {
    const [readings, statuses, complaints, wards, users] = await Promise.all([
        SensorReading.deleteMany({ isDemo: true }),
        WaterStatus.deleteMany({ isDemo: true }),
        Complaint.deleteMany({ isDemo: true }),
        Ward.deleteMany({ isDemo: true }),
        User.deleteMany({ isDemo: true, role: { $ne: "admin" } })
    ])
    console.log("[Seed:Cleanup] Removed demo records (genuine records and admin preserved):", {
        sensorReadings: readings.deletedCount,
        waterStatus: statuses.deletedCount,
        complaints: complaints.deletedCount,
        wards: wards.deletedCount,
        users: users.deletedCount
    })
}

async function main() {
    try {
        await connectDb()

        if (process.argv.includes("--cleanup")) {
            await cleanupDemoData()
            return
        }

        const wardsByCode = await seedWards()
        const { authorities, citizens, createdCredentials } = await seedUsers(wardsByCode)
        await seedWaterStatus(wardsByCode)
        await seedComplaints(wardsByCode, citizens, authorities)
        await seedSensorReadings(wardsByCode)

        if (createdCredentials.length) {
            const credDir = path.resolve(__dirname, "../../Credentials")
            fs.mkdirSync(credDir, { recursive: true })
            const credFile = path.join(credDir, "demo_credentials.txt")
            const lines = [
                `# Mana Neeru Demo Credentials (Generated ${new Date().toISOString()})`,
                "# Local testing only — do not commit to source control.",
                "",
                ...createdCredentials.map(c =>
                    `${c.role.toUpperCase()} | email: ${c.email} | password: ${c.password}${c.wards ? ` | wards: ${c.wards}` : c.ward ? ` | ward: ${c.ward}` : ""}`
                )
            ]
            fs.writeFileSync(credFile, `${lines.join("\n")}\n`, "utf8")
            console.log(`[Seed] Saved newly created demo credentials to ${credFile}`)
        }

        console.log("[Seed] Mana Neeru demonstration dataset ready.")
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect()
        }
    }
}

main().catch((error) => {
    console.error("Database seeding failed:", error.message)
    process.exit(1)
})
