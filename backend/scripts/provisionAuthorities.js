import dotenv from "dotenv"
import path from "path"
import fs from "fs"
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

const generateTempPassword = () => `Mn!${randomBytes(9).toString("base64url")}9`

const AUTHORITY_SPECS = [
    {
        fullName: "Ward Authority W01",
        email: "authority.w01@mananeeru.local",
        mobile: "9849030001",
        wardIds: ["W01", "W05"]
    },
    {
        fullName: "Ward Authority W02",
        email: "authority.w02@mananeeru.local",
        mobile: "9849030002",
        wardIds: ["W02"]
    },
    {
        fullName: "Ward Authority W03",
        email: "authority.w03@mananeeru.local",
        mobile: "9849030003",
        wardIds: ["W03"]
    }
]

const WARD_NAMES = {
    W01: "Miyapur",
    W02: "Kukatpally",
    W03: "Chandanagar",
    W04: "Nizampet",
    W05: "Hafeezpet"
}

async function main() {
    try {
        await connectDb()

        // Ensure W01..W05 exist with expected names
        const wardsByCode = {}
        for (const [wardId, name] of Object.entries(WARD_NAMES)) {
            let ward = await Ward.findOne({ wardId })
            if (!ward) {
                ward = await Ward.create({ wardId, name, isActive: true })
            } else if (wardId === "W01" && ward.name === "Ward 1 - Test Zone") {
                ward.name = name
                await ward.save()
            }
            wardsByCode[wardId] = ward
        }

        // Leave W04 unassigned as requested
        if (wardsByCode.W04.assignedAuthority) {
            wardsByCode.W04.assignedAuthority = null
            await wardsByCode.W04.save()
        }

        const results = []
        for (const spec of AUTHORITY_SPECS) {
            const tempPassword = generateTempPassword()
            const hashedPassword = await bcrypt.hash(tempPassword, 12)
            const primaryWard = wardsByCode[spec.wardIds[0]]

            let user = await User.findOne({ email: spec.email })
            if (!user) {
                user = await User.create({
                    fullName: spec.fullName,
                    email: spec.email,
                    mobile: spec.mobile,
                    password: hashedPassword,
                    role: "authority",
                    ward: primaryWard._id,
                    isActive: true,
                    mustChangePassword: true
                })
            } else {
                if (user.role !== "authority") {
                    throw new Error(`Account ${spec.email} exists with non-authority role: ${user.role}`)
                }
                user.password = hashedPassword
                user.ward = primaryWard._id
                user.isActive = true
                user.mustChangePassword = true
                await user.save()
            }

            // Assign target wards to this authority
            for (const wId of spec.wardIds) {
                const ward = wardsByCode[wId]
                ward.assignedAuthority = user._id
                await ward.save()
            }

            results.push({
                fullName: user.fullName,
                email: user.email,
                tempPassword,
                wards: spec.wardIds.map(id => `${id} (${wardsByCode[id].name})`)
            })
        }

        const credDir = path.resolve(__dirname, "../../credentials")
        fs.mkdirSync(credDir, { recursive: true })
        const credPath = path.join(credDir, "TEAM_LOGIN_CREDENTIALS.txt")
        const lines = [
            "# Mana Neeru — Individual Ward Authority Team Credentials",
            `# Generated: ${new Date().toISOString()}`,
            "# All authorities must change their temporary password on first login.",
            "",
            ...results.map(r => [
                `Name: ${r.fullName}`,
                `Email: ${r.email}`,
                `Temporary Password: ${r.tempPassword}`,
                `Assigned Wards: ${r.wards.join(", ")}`,
                "Login URL: http://localhost:5173/login?role=authority",
                "Dashboard URL: http://localhost:5173/authority/dashboard",
                "---"
            ].join("\n")),
            "Unassigned Ward: W04 (Nizampet)"
        ]
        fs.writeFileSync(credPath, `${lines.join("\n")}\n`, "utf8")

        console.log("PROVISIONED:", JSON.stringify(results, null, 2))
        console.log("SAVED_FILE:", credPath)
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect()
        }
    }
}

main().catch((error) => {
    console.error("Provisioning failed:", error.message)
    process.exit(1)
})
