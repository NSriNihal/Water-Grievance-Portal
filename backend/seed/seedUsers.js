import { randomBytes } from "crypto"
import bcrypt from "bcryptjs"
import User from "../models/userModel.js"

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const makeTempPassword = () => `Mn!${randomBytes(9).toString("base64url")}7`

const DEMO_AUTHORITIES = [
    {
        demoKey: "demo-auth-1",
        fullName: "Ramesh Naidu (Demo Authority)",
        email: "authority.miyapur@mananeeru.demo",
        mobile: "9849010001",
        wardCodes: ["W01"]
    },
    {
        demoKey: "demo-auth-2",
        fullName: "Srinivas Rao (Demo Authority)",
        email: "authority.kukatpally@mananeeru.demo",
        mobile: "9849010002",
        wardCodes: ["W02"]
    },
    {
        demoKey: "demo-auth-3",
        fullName: "Lakshmi Devi (Demo Authority)",
        email: "authority.chandanagar@mananeeru.demo",
        mobile: "9849010003",
        wardCodes: ["W03", "W04"]
    }
]

const DEMO_CITIZENS = [
    { demoKey: "demo-cit-01", fullName: "Ananya Sharma", email: "citizen01@mananeeru.demo", mobile: "9849020001", wardCode: "W01" },
    { demoKey: "demo-cit-02", fullName: "Karthik Reddy", email: "citizen02@mananeeru.demo", mobile: "9849020002", wardCode: "W01" },
    { demoKey: "demo-cit-03", fullName: "Priya Nair", email: "citizen03@mananeeru.demo", mobile: "9849020003", wardCode: "W02" },
    { demoKey: "demo-cit-04", fullName: "Vikram Joshi", email: "citizen04@mananeeru.demo", mobile: "9849020004", wardCode: "W02" },
    { demoKey: "demo-cit-05", fullName: "Divya Kulkarni", email: "citizen05@mananeeru.demo", mobile: "9849020005", wardCode: "W03" },
    { demoKey: "demo-cit-06", fullName: "Arjun Verma", email: "citizen06@mananeeru.demo", mobile: "9849020006", wardCode: "W03" },
    { demoKey: "demo-cit-07", fullName: "Sneha Patel", email: "citizen07@mananeeru.demo", mobile: "9849020007", wardCode: "W04" },
    { demoKey: "demo-cit-08", fullName: "Rahul Deshmukh", email: "citizen08@mananeeru.demo", mobile: "9849020008", wardCode: "W04" },
    { demoKey: "demo-cit-09", fullName: "Meera Iyer", email: "citizen09@mananeeru.demo", mobile: "9849020009", wardCode: "W05" },
    { demoKey: "demo-cit-10", fullName: "Siddharth Rao", email: "citizen10@mananeeru.demo", mobile: "9849020010", wardCode: "W05" }
]

export async function seedUsers(wardsByCode) {
    const createdCredentials = []

    // 1. Preserve existing Admin if any; otherwise create initial Super Admin
    let admin = await User.findOne({ role: "admin" }).select("-password")
    if (!admin) {
        const adminEmail = (process.env.ADMIN_EMAIL || "admin@mananeeru.local").trim().toLowerCase()
        const adminPassword = process.env.ADMIN_PASSWORD?.trim() || makeTempPassword()
        const hashedPassword = await bcrypt.hash(adminPassword, 12)
        admin = await User.create({
            fullName: (process.env.ADMIN_NAME || "Mana Neeru Super Admin").trim(),
            email: adminEmail,
            mobile: (process.env.ADMIN_MOBILE || "9000000001").trim(),
            password: hashedPassword,
            role: "admin",
            mustChangePassword: true,
            isActive: true,
            isDemo: true,
            demoKey: "demo-admin"
        })
        createdCredentials.push({ role: "admin", email: admin.email, password: adminPassword })
    }

    // 2. Seed 3 Ward Authorities & assign to W01, W02, W03, W04 (leaving W05 unassigned)
    const authorities = []
    for (const item of DEMO_AUTHORITIES) {
        const escaped = escapeRegex(item.email)
        let authUser = await User.findOne({ email: new RegExp(`^${escaped}$`, "i") })
        const primaryWard = wardsByCode[item.wardCodes[0]]
        if (!authUser) {
            const tempPass = process.env.SEED_AUTHORITY_PASSWORD?.trim() || makeTempPassword()
            const hashedPassword = await bcrypt.hash(tempPass, 12)
            authUser = await User.create({
                fullName: item.fullName,
                email: item.email,
                mobile: item.mobile,
                password: hashedPassword,
                role: "authority",
                ward: primaryWard?._id || null,
                isActive: true,
                mustChangePassword: false,
                isDemo: true,
                demoKey: item.demoKey
            })
            createdCredentials.push({
                role: "authority",
                email: authUser.email,
                password: tempPass,
                wards: item.wardCodes.join(", ")
            })
        }
        const bootstrapAuth = await User.findOne({ email: "authority.w01@mananeeru.local" }).select("_id")
        for (const wardCode of item.wardCodes) {
            const ward = wardsByCode[wardCode]
            const isUnassignedOrBootstrap =
                !ward?.assignedAuthority ||
                (bootstrapAuth && ward.assignedAuthority.toString() === bootstrapAuth._id.toString())
            if (ward && isUnassignedOrBootstrap) {
                ward.assignedAuthority = authUser._id
                await ward.save()
            }
        }
        authorities.push(authUser)
    }

    // 3. Seed 10 Demo Citizens
    const citizens = []
    for (const item of DEMO_CITIZENS) {
        const escaped = escapeRegex(item.email)
        let citizen = await User.findOne({ email: new RegExp(`^${escaped}$`, "i") })
        if (!citizen) {
            const tempPass = process.env.SEED_CITIZEN_PASSWORD?.trim() || makeTempPassword()
            const hashedPassword = await bcrypt.hash(tempPass, 12)
            citizen = await User.create({
                fullName: item.fullName,
                email: item.email,
                mobile: item.mobile,
                password: hashedPassword,
                role: "citizen",
                ward: wardsByCode[item.wardCode]?._id || null,
                isActive: true,
                mustChangePassword: false,
                isDemo: true,
                demoKey: item.demoKey
            })
            createdCredentials.push({
                role: "citizen",
                email: citizen.email,
                password: tempPass,
                ward: item.wardCode
            })
        }
        citizens.push(citizen)
    }

    console.log(`[Seed:Users] admin=${admin.email}, authorities=${authorities.length}, citizens=${citizens.length}, newlyCreated=${createdCredentials.length}`)
    return { admin, authorities, citizens, createdCredentials }
}
