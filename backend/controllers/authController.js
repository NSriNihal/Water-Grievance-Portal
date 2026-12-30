import mongoose from "mongoose"
import { randomBytes } from "crypto"
import User from "../models/userModel.js"
import bcrypt from "bcryptjs"
import genToken from "../utils/token.js"

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const isDbError = (error) =>
    mongoose.connection.readyState !== 1 ||
    error?.name?.includes("Mongo") ||
    error?.name === "MongooseServerSelectionError"

const getCookieOptions = () => {
    const isProduction = process.env.NODE_ENV === "production"

    return {
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: true
    }
}
//Authntication controllers
export const signUp = async(req,res) =>{
    try{
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({message:"Database connection unavailable. Please try again shortly."})
        }
        const {fullName, email ,password,mobile} = req.body || {}
        if (
            typeof fullName !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            typeof mobile !== "string" ||
            !fullName.trim() ||
            !email.trim() ||
            !/^\S+@\S+\.\S+$/.test(email.trim()) ||
            !mobile.trim()
        ) {
            return res.status(400).json({message:"Name, email, password, and mobile are required"})
        }
        const normalizedEmail = email.trim().toLowerCase()
        let user = await User.findOne({ email: new RegExp(`^${escapeRegex(normalizedEmail)}$`, "i") })

        if(user){
            return res.status(400).json({message:"User already exists"})
        }
        if(password.length<6){
            return res.status(400).json({message:"Password must be at least 6 characters"})
        }
        if(!/^\+?[0-9\s()-]{10,20}$/.test(mobile.trim())){
            return res.status(400).json({message:"invalid mobile number"})
        }


        //hashing password
        const hashedPassword = await bcrypt.hash(password,10)
        user = await User.create({
            fullName: fullName.trim(),
            email: normalizedEmail,
            role: "citizen",
            mobile: mobile.trim(),
            password:hashedPassword
        })
        const token = await genToken(user._id)
        if (!token) {
            return res.status(500).json({message:"Unable to create authentication session"})
        }
        res.cookie("token", token, getCookieOptions())

        return res.status(200).json({
            message: "User created successfully",
            token,
            user: {
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
                mobile: user.mobile,
                role: user.role,
                ward: user.ward || null,
                mustChangePassword: Boolean(user.mustChangePassword)
            }
        })
    }
    catch(error){
        if (isDbError(error)) {
            return res.status(503).json({message:"Database connection unavailable. Please try again shortly."})
        }
        return res.status(500).json({message:"Unable to create account"})
    }
}

export const signIn = async(req,res) =>{
    try{
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({message:"Database connection unavailable. Please try again shortly."})
        }
        const {email ,password, expectedRole} = req.body || {}
        if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
            return res.status(400).json({message:"Email and password are required"})
        }
        const normalizedEmail = email.trim().toLowerCase()
        const user = await User.findOne({ email: new RegExp(`^${escapeRegex(normalizedEmail)}$`, "i") })
            .populate("ward", "wardId name")

        if(!user){
            return res.status(401).json({message:"Invalid email or password"})
        }
        if (!user.password) {
            return res.status(401).json({message:"This account uses Google Sign-In. Please click Continue with Google."})
        }
        if (user.isActive === false) {
            return res.status(403).json({message:"Your account has been deactivated. Contact an administrator."})
        }
        
        const isMatch = await bcrypt.compare(password,user.password)
        if(!isMatch){
            return res.status(401).json({message:"Invalid email or password"})
        }

        const actualRole = user.role === "user" ? "citizen" : user.role
        if (expectedRole && ["citizen", "authority", "admin"].includes(expectedRole) && actualRole !== expectedRole) {
            const roleNames = {
                citizen: "Citizen",
                authority: "Ward Authority",
                admin: "Government Admin"
            }
            return res.status(403).json({
                message: `This account is registered as ${roleNames[actualRole] || actualRole}, not ${roleNames[expectedRole]}. Select the matching sign-in option or contact an administrator.`
            })
        }

        const token = await genToken(user._id)
        if (!token) {
            return res.status(500).json({message:"Unable to create authentication session"})
        }
        res.cookie("token", token, getCookieOptions())

        return res.status(200).json({
            message: "Signin successful",
            token,
            user: {
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
                mobile: user.mobile,
                role: user.role,
                ward: user.ward || null,
                mustChangePassword: Boolean(user.mustChangePassword)
            }
        })
    }
    catch(error){
        if (isDbError(error)) {
            return res.status(503).json({message:"Database connection unavailable. Please try again shortly."})
        }
        return res.status(500).json({message:"Unable to sign in"})
    }
}

export const signOut = async(req,res) =>{
    try {
        res.clearCookie("token", getCookieOptions())
        return res.status(200).json({message:"logout Successfull"})
    } catch (error) {
        return res.status(500).json(error)
    }
}

export const checkAuth = async (req, res) => {
    try {
        const user = await User.findById(req.userId)
            .select("-password")
            .populate("ward", "wardId name")
        if (!user) {
            return res.status(404).json({ message: "User not found" })
        }

        return res.status(200).json({ authenticated: true, user })
    } catch (error) {
        return res.status(500).json({ message: "checkAuth error" })
    }
}

export const changePassword = async (req, res) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({ message: "Database connection unavailable. Please try again shortly." })
        }
        const { currentPassword, newPassword } = req.body || {}
        if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword) {
            return res.status(400).json({ message: "Current password and new password are required" })
        }
        if (newPassword.length < 8) {
            return res.status(400).json({ message: "New password must be at least 8 characters" })
        }
        if (currentPassword === newPassword) {
            return res.status(400).json({ message: "New password must be different from your temporary or current password" })
        }

        const user = await User.findById(req.userId).populate("ward", "wardId name")
        if (!user || !user.password) {
            return res.status(404).json({ message: "User not found" })
        }

        const isMatch = await bcrypt.compare(currentPassword, user.password)
        if (!isMatch) {
            return res.status(401).json({ message: "Current password is incorrect" })
        }

        user.password = await bcrypt.hash(newPassword, 12)
        user.mustChangePassword = false
        await user.save()

        return res.status(200).json({
            message: "Password updated successfully",
            user: {
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
                mobile: user.mobile,
                role: user.role,
                ward: user.ward || null,
                mustChangePassword: false
            }
        })
    } catch (error) {
        if (isDbError(error)) {
            return res.status(503).json({ message: "Database connection unavailable. Please try again shortly." })
        }
        return res.status(500).json({ message: "Unable to update password" })
    }
}

const getFrontendAuthUrl = (mode = "login") => {
    const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "")
    return `${base}/${mode === "register" ? "register" : "login"}`
}

const getGoogleCallbackUrl = (req) => {
    if (process.env.GOOGLE_CALLBACK_URL) {
        return process.env.GOOGLE_CALLBACK_URL.trim()
    }
    const protocol = req.headers["x-forwarded-proto"]?.split(",")[0].trim() || req.protocol
    return `${protocol}://${req.get("host")}/api/auth/google/callback`
}

export const googleAuthRedirect = (req, res) => {
    const mode = req.query.mode === "register" ? "register" : "login"
    const expectedRole = ["citizen", "authority", "admin"].includes(req.query.expectedRole)
        ? req.query.expectedRole
        : "citizen"

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
    if (!clientId || !clientSecret) {
        const errorUrl = new URL(getFrontendAuthUrl(mode))
        errorUrl.searchParams.set("oauthError", "Google OAuth is not configured on the server.")
        return res.redirect(errorUrl.toString())
    }

    const state = randomBytes(24).toString("hex")
    const isProduction = process.env.NODE_ENV === "production"
    res.cookie("oauth_state", JSON.stringify({ state, mode, expectedRole }), {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,
        maxAge: 10 * 60 * 1000
    })

    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: getGoogleCallbackUrl(req),
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account"
    })

    return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`)
}

export const googleAuthCallback = async (req, res) => {
    let mode = "login"
    let expectedRole = "citizen"

    try {
        const rawCookie = req.cookies?.oauth_state
        res.clearCookie("oauth_state", {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production"
        })

        let stored = null
        if (rawCookie) {
            try {
                stored = JSON.parse(rawCookie)
                if (stored?.mode === "register") mode = "register"
                if (["citizen", "authority", "admin"].includes(stored?.expectedRole)) {
                    expectedRole = stored.expectedRole
                }
            } catch {
                stored = null
            }
        }

        const redirectWithError = (message) => {
            const url = new URL(getFrontendAuthUrl(mode))
            url.searchParams.set("oauthError", message)
            return res.redirect(url.toString())
        }

        if (req.query.error) {
            const msg = req.query.error === "access_denied"
                ? "Google sign-in was cancelled."
                : "Google authentication failed. Please try again."
            return redirectWithError(msg)
        }

        const code = typeof req.query.code === "string" ? req.query.code : ""
        const state = typeof req.query.state === "string" ? req.query.state : ""
        if (!code || !state || !stored?.state || stored.state !== state) {
            return redirectWithError("Invalid or expired Google authentication session. Please try again.")
        }

        const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
        const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
        if (!clientId || !clientSecret) {
            return redirectWithError("Google OAuth is not configured on the server.")
        }

        if (mongoose.connection.readyState !== 1) {
            return redirectWithError("Database connection unavailable. Please try again shortly.")
        }

        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: getGoogleCallbackUrl(req),
                grant_type: "authorization_code"
            })
        })
        const tokenPayload = await tokenRes.json().catch(() => ({}))
        if (!tokenRes.ok || !tokenPayload.access_token) {
            return redirectWithError("Unable to verify Google authorization code. Please try again.")
        }

        const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
            headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
        })
        const profile = await profileRes.json().catch(() => ({}))
        if (!profileRes.ok || !profile.email || !profile.email_verified) {
            return redirectWithError("A verified Google email address is required.")
        }

        const normalizedEmail = String(profile.email).trim().toLowerCase()
        let user = await User.findOne({ email: new RegExp(`^${escapeRegex(normalizedEmail)}$`, "i") })
            .populate("ward", "wardId name")

        if (user) {
            if (user.isActive === false) {
                return redirectWithError("Your account has been deactivated. Contact an administrator.")
            }

            const actualRole = user.role === "user" ? "citizen" : user.role
            if (mode === "login" && expectedRole && actualRole !== expectedRole) {
                const roleNames = {
                    citizen: "Citizen",
                    authority: "Ward Authority",
                    admin: "Government Admin"
                }
                return redirectWithError(
                    `This account is registered as ${roleNames[actualRole] || actualRole}, not ${roleNames[expectedRole]}. Select the matching sign-in option.`
                )
            }

            if (!user.googleId && profile.sub) {
                user.googleId = String(profile.sub)
                await user.save()
            }
        } else {
            if (mode === "login" && expectedRole !== "citizen") {
                return redirectWithError("No Ward Authority or Government Admin account exists for this Google email. Contact an administrator.")
            }

            user = await User.create({
                fullName: (profile.name && String(profile.name).trim()) || normalizedEmail.split("@")[0],
                email: normalizedEmail,
                mobile: "",
                role: "citizen",
                authProvider: "google",
                googleId: profile.sub ? String(profile.sub) : null,
                isActive: true
            })
        }

        const token = await genToken(user._id)
        if (!token) {
            return redirectWithError("Unable to create authentication session.")
        }

        res.cookie("token", token, getCookieOptions())
        return res.redirect(`${getFrontendAuthUrl("login")}#google_token=${encodeURIComponent(token)}`)
    } catch {
        const url = new URL(getFrontendAuthUrl(mode))
        url.searchParams.set("oauthError", "Unable to complete Google sign-in. Please try again.")
        return res.redirect(url.toString())
    }
}