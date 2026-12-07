import dotenv from "dotenv"
import path from "path"
import { fileURLToPath } from "url"
import { randomBytes } from "crypto"
import mongoose from "mongoose"
import bcrypt from "bcryptjs"
import connectDb from "../config/db.js"
import User from "../models/userModel.js"
import Ward from "../models/wardModel.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.resolve(__dirname, "../.env") })

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const generateTempPassword = () => {
    const raw = randomBytes(12).toString("base64url")
    return `Mn!${raw}9`
}

async function bootstrapAdmin() {
    const existingAdmin = await User.findOne({ role: "admin" }).select("fullName email")
    if (existingAdmin) {
        console.log(`[Admin] Existing administrator preserved: ${existingAdmin.email}`)
        return { created: false, email: existingAdmin.email, fullName: existingAdmin.fullName }
    }

    const email = (process.env.ADMIN_EMAIL || "admin@mananeeru.local").trim().toLowerCase()
    const fullName = (process.env.ADMIN_NAME || "Mana Neeru Super Admin").trim()
    const mobile = (process.env.ADMIN_MOBILE || "9000000001").trim()
    const rawPassword = process.env.ADMIN_PASSWORD?.trim() || generateTempPassword()

    const existingByEmail = await User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, "i") })
    if (existingByEmail) {
        throw new Error(`Cannot create Super Admin: email ${email} is already registered with role ${existingByEmail.role}`)
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 12)
    const admin = await User.create({
        fullName,
        email,
        mobile,
        password: hashedPassword,
        role: "admin",
        mustChangePassword: true
    })

    console.log(`[Admin] Created initial Super Admin: ${admin.email}`)
    return { created: true, email: admin.email, fullName: admin.fullName, tempPassword: rawPassword }
}

async function bootstrapAuthority() {
    const wardId = (process.env.AUTHORITY_WARD_ID || "W01").trim().toUpperCase()
    const wardName = (process.env.AUTHORITY_WARD_NAME || "Ward 1 - Test Zone").trim()

    let ward = await Ward.findOne({ wardId })
    if (!ward) {
        ward = await Ward.create({ wardId, name: wardName })
        console.log(`[Ward] Created test ward: ${ward.wardId} (${ward.name})`)
    } else {
        console.log(`[Ward] Using existing ward: ${ward.wardId} (${ward.name})`)
    }

    const email = (process.env.AUTHORITY_EMAIL || "authority.w01@mananeeru.local").trim().toLowerCase()
    const fullName = (process.env.AUTHORITY_NAME || "Ward 1 Water Authority").trim()
    const mobile = (process.env.AUTHORITY_MOBILE || "9000000002").trim()
    const rawPassword = process.env.AUTHORITY_PASSWORD?.trim() || generateTempPassword()

    const existingAuthority = await User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, "i") })
    if (existingAuthority) {
        if (existingAuthority.role !== "authority") {
            throw new Error(`Account ${email} already exists with role ${existingAuthority.role}`)
        }
        if (!ward.assignedAuthority) {
            ward.assignedAuthority = existingAuthority._id
            await ward.save()
        }
        if (!existingAuthority.ward) {
            existingAuthority.ward = ward._id
            await existingAuthority.save()
        }
        console.log(`[Authority] Existing authority preserved: ${existingAuthority.email} -> ${ward.wardId}`)
        return {
            created: false,
            email: existingAuthority.email,
            fullName: existingAuthority.fullName,
            wardId: ward.wardId,
            wardName: ward.name
        }
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 12)
    const authority = await User.create({
        fullName,
        email,
        mobile,
        password: hashedPassword,
        role: "authority",
        ward: ward._id,
        mustChangePassword: true
    })

    if (!ward.assignedAuthority) {
        ward.assignedAuthority = authority._id
        await ward.save()
    }

    console.log(`[Authority] Created initial Ward Authority: ${authority.email} -> ${ward.wardId}`)
    return {
        created: true,
        email: authority.email,
        fullName: authority.fullName,
        wardId: ward.wardId,
        wardName: ward.name,
        tempPassword: rawPassword
    }
}

async function main() {
    try {
        await connectDb()
        const adminResult = await bootstrapAdmin()
        const authorityResult = await bootstrapAuthority()
        console.log("\n=== BOOTSTRAP SUMMARY ===")
        console.log(JSON.stringify({ admin: adminResult, authority: authorityResult }, null, 2))
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect()
        }
    }
}

main().catch((error) => {
    console.error("Bootstrap failed:", error.message)
    process.exit(1)
})
