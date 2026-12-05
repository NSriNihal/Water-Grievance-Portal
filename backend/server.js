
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
import adminRouter from "./routes/adminRoutes.js"
import dispatchRouter from "./routes/dispatchRoutes.js"
import earningRouter from "./routes/earningRoutes.js"
import orderRouter from "./routes/orderRoutes.js"
import sellerRouter from "./routes/sellerRoutes.js"
import storeRouter from "./routes/storeRoutes.js"
import trackingRouter from "./routes/trackingRoutes.js"
import deliveryBoyRouter from "./routes/deliveryBoyRoutes.js"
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
    "https://hyper-local-delivery-dispatcher.vercel.app",
    "https://mananeeru.vercel.app",
    frontendUrl
].filter(Boolean)

const isAllowedOrigin = (origin) => {
    const normalizedOrigin = origin.replace(/\/$/, "")

    if (allowedOrigins.includes(normalizedOrigin)) {
        return true
    }

    return (
        normalizedOrigin.endsWith(".vercel.app") &&
        normalizedOrigin.includes("hyper-local-delivery-dispatcher")
    )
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
app.use("/api/admin",adminRouter)
app.use("/api/dispatch", dispatchRouter)
app.use("/api/earnings", earningRouter)
app.use("/api/orders", orderRouter)
app.use("/api/seller", sellerRouter)
app.use("/api/stores", storeRouter)
app.use("/api/tracking", trackingRouter)
app.use("/api/delivery-boy", deliveryBoyRouter)
app.use("/api/water", waterRouter)

// Backward-compatible mounts for clients still calling non-/api paths.
app.use("/user", userRouter)
app.use("/stores", storeRouter)
// expose uploads folder
app.use('/uploads', express.static(path.join(__dirname, 'uploads')))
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

