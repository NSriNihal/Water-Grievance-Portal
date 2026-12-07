import express from "express"
import { signIn, signOut, signUp, checkAuth, changePassword } from "../controllers/authController.js"
import verifyToken from "../middlewares/verifyToken.js"
import isAuth from "../middlewares/isAuth.js"

const authRouter = express.Router()

//signUp route

authRouter.post("/signup",signUp)
authRouter.post("/signin",signIn)
authRouter.post("/signout",signOut)
authRouter.get("/check", verifyToken, checkAuth)
authRouter.post("/change-password", isAuth, changePassword)


export default authRouter