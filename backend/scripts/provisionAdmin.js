import dotenv from "dotenv"
import path from "path"
import { fileURLToPath } from "url"
import { createInterface } from "readline/promises"
import { stdin as input, stdout as output } from "process"
import mongoose from "mongoose"
import bcrypt from "bcryptjs"
import connectDb from "../config/db.js"
import User from "../models/userModel.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, "../.env") })

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

async function promptIfMissing(rl, currentValue, label) {
    if (currentValue && currentValue.trim()) {
        return currentValue.trim()
    }
    const answer = await rl.question(label)
    return answer.trim()
}

async function main() {
    const rl = createInterface({ input, output })

    try {
        const email = (await promptIfMissing(rl, process.env.ADMIN_EMAIL, "Admin email: ")).toLowerCase()
        const fullName = await promptIfMissing(rl, process.env.ADMIN_NAME, "Admin full name: ")
        const mobile = await promptIfMissing(rl, process.env.ADMIN_MOBILE, "Admin mobile number: ")
        const password = await promptIfMissing(rl, process.env.ADMIN_PASSWORD, "Admin password (min 8 chars): ")

        if (!/^\S+@\S+\.\S+$/.test(email)) {
            throw new Error("Please provide a valid email address.")
        }
        if (!fullName) {
            throw new Error("Full name is required.")
        }
        if (!/^\+?[0-9\s()-]{10,20}$/.test(mobile)) {
            throw new Error("Please provide a valid mobile number (10-20 digits).")
        }
        if (password.length < 8) {
            throw new Error("Admin password must be at least 8 characters.")
        }

        await connectDb()

        const existingUser = await User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, "i") })
        const hashedPassword = await bcrypt.hash(password, 12)

        if (existingUser) {
            existingUser.role = "admin"
            existingUser.fullName = fullName
            existingUser.mobile = mobile
            existingUser.password = hashedPassword
            existingUser.email = email
            await existingUser.save()
            console.log(`Updated existing account (${existingUser.email}) to role: admin`)
        } else {
            const adminUser = await User.create({
                fullName,
                email,
                mobile,
                password: hashedPassword,
                role: "admin"
            })
            console.log(`Created administrator account (${adminUser.email}) with role: admin`)
        }
    } finally {
        rl.close()
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect()
        }
    }
}

main().catch((error) => {
    console.error("Admin provisioning failed:", error.message)
    process.exit(1)
})
