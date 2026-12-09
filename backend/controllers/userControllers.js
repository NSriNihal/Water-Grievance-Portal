import User from "../models/userModel.js"

export const getCurrentUser = async (req, res) => {
    try {
        const userId = req.userId

        if (!userId) {
            return res.status(400).json({ message: "userId not found" })
        }

        const user = await User.findById(userId)
            .select("-password")
            .populate("ward", "wardId name")

        if (!user) {
            return res.status(404).json({ message: "User not found" })
        }

        return res.status(200).json(user)
    } catch (error) {
        return res.status(500).json({ message: "getCurrentUser error", error })
    }
}

export const addAddress = async (req, res) => {
    try {
        const { label, address, latitude, longitude } = req.body

        if (!label || !address || !latitude || !longitude) {
            return res.status(400).json({ message: "All address fields are required" })
        }

        const user = await User.findById(req.userId)

        if (!user) {
            return res.status(404).json({ message: "User not found" })
        }

        user.addresses.push({
            label,
            address,
            latitude,
            longitude
        })

        await user.save()

        return res.status(201).json({
            message: "Address added successfully",
            addresses: user.addresses
        })
    } catch (error) {
        return res.status(500).json({ message: "addAddress error", error })
    }
}

export const deleteAddress = async (req, res) => {
    try {
        const { addressId } = req.params

        const user = await User.findById(req.userId)

        if (!user) {
            return res.status(404).json({ message: "User not found" })
        }

        user.addresses = user.addresses.filter((item) => {
            return item._id.toString() !== addressId
        })

        await user.save()

        return res.status(200).json({
            message: "Address deleted successfully",
            addresses: user.addresses
        })
    } catch (error) {
        return res.status(500).json({ message: "deleteAddress error", error })
    }
}

export const updateProfile = async (req, res) => {
    try {
        const { fullName, mobile } = req.body || {}
        const user = await User.findById(req.userId)
        if (!user) {
            return res.status(404).json({ message: "User not found" })
        }

        if (fullName !== undefined) {
            if (typeof fullName !== "string" || !fullName.trim() || fullName.trim().length > 100) {
                return res.status(400).json({ message: "Provide a valid full name" })
            }
            user.fullName = fullName.trim()
        }

        if (mobile !== undefined) {
            if (typeof mobile !== "string" || !/^\+?[0-9\s()-]{10,20}$/.test(mobile.trim())) {
                return res.status(400).json({ message: "Provide a valid mobile number (10-20 digits)" })
            }
            user.mobile = mobile.trim()
        }

        await user.save()
        const safeUser = await User.findById(user._id)
            .select("-password")
            .populate("ward", "wardId name")

        return res.status(200).json({
            message: "Profile updated successfully",
            user: safeUser
        })
    } catch (error) {
        return res.status(500).json({ message: "Unable to update profile" })
    }
}