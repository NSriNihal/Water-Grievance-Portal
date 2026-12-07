//function to generate a token
import jwt from "jsonwebtoken"
const genToken = async (userId)=>{
    if (!process.env.SECRETKEY) {
        throw new Error("SECRETKEY is missing in environment variables")
    }
    return jwt.sign({userId},process.env.SECRETKEY,{expiresIn:"7d"})
}

export default genToken