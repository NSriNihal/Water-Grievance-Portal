import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    fullName:{
        type:String,
        required:true
    },
    email:{
        type:String,
        required:true,
        unique:true
    },
    password:{
        type:String
    },
    mobile:{
        type:String,
        required:function () {
            return this.authProvider !== "google"
        },
        default:""
    },
    authProvider:{
        type:String,
        enum:["local","google"],
        default:"local"
    },
    googleId:{
        type:String,
        default:null,
        index:true
    },
    role:{
        type:String,
        enum:["citizen","authority","admin","user"],
        default:"citizen"
    },
    ward: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ward",
        default: null
    },
    mustChangePassword: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },
    isDemo: {
        type: Boolean,
        default: false
    },
    demoKey: {
        type: String,
        default: null,
        index: true
    },
    isAvailable:{
        type:Boolean,
        default:false 
    },
    liveLocation:{
        latitude:{
            type:Number
        },
        longitude:{
            type:Number
        },
        updatedAt:{
            type:Date
        }
    },
    addresses: [
    {
        label: {
            type: String,
            required: true
        },
        address: {
            type: String,
            required: true
        },
        latitude: {
            type: Number,
            required: true
        },
        longitude: {
            type: Number,
            required: true
        }
    }
    ]

},
{timestamps:true}
)

const User = mongoose.model("User",userSchema)

export default User