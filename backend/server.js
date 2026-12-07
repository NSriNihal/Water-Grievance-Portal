
import express from "express"
import dotenv from "dotenv"
import path from "path"
import { fileURLToPath } from "url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.join(__dirname, ".env") })
import connectDb from "./config/db.js"
import cookieParser from "cookie-parser"
import authRouter from "./routes/authRoute.js"
import cors from "cors"
import userRouter from "./routes/userRoute.js"
import uploadRouter from "./routes/uploadRoute.js"
import waterRouter from "./routes/waterRoutes.js"

const app = express()  //now we can access express functionalities through app
app.set("trust proxy", 1)
const port = process.env.PORT || 8000 // Match the existing frontend API origin by default.
const frontendUrl = process.env.FRONTEND_URL?.replace(/\/$/, "")
const allowedOrigins = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175",
    "https://mananeeru.vercel.app",
    frontendUrl
].filter(Boolean)

const isAllowedOrigin = (origin) => {
    const normalizedOrigin = origin.replace(/\/$/, "")
    return allowedOrigins.includes(normalizedOrigin)
}

app.use(cors({
    origin: function (origin, callback) {
        // allow requests with no origin like mobile apps or curl
        if (!origin) return callback(null, true)

        if (isAllowedOrigin(origin)) {
            callback(null, true)
        } else {
            callback(new Error('CORS policy: Origin not allowed'))
        }
    },
    credentials: true
}))
app.use(express.json())  //converting data into json
app.use(cookieParser())
app.use("/api/auth",authRouter)
app.use("/api/user",userRouter)
app.use("/api/water", waterRouter)

// Backward-compatible mount for clients calling /user/current without /api prefix.
app.use("/user", userRouter)
// upload endpoint
app.use('/api/uploads', uploadRouter)

const startServer = async () => {
    try {
        await connectDb()
        app.listen(port, () => {
            console.log("server Started at ", port)
        })
    } catch (error) {
        console.error("Server startup error", error)
        process.exit(1)
    }
}

startServer()

