import mongoose from "mongoose"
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

        if(!user || !user.password){
            return res.status(401).json({message:"Invalid email or password"})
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