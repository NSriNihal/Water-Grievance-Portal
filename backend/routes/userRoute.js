import express from "express"
import {
    getCurrentUser,
    updateProfile,
    addAddress,
    deleteAddress
} from "../controllers/userControllers.js"
import isAuth from "../middlewares/isAuth.js"

const userRouter = express.Router()

userRouter.get("/current", isAuth, getCurrentUser)
userRouter.patch("/profile", isAuth, updateProfile)
userRouter.post("/address", isAuth, addAddress)
userRouter.delete("/address/:addressId", isAuth, deleteAddress)

export default userRouter