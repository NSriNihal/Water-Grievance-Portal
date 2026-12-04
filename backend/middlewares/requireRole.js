export const requireRole = (...roles) => (req, res, next) => {
    if (!roles.includes(req.userRole)) {
        return res.status(403).json({ success: false, message: "You do not have permission to access this resource" })
    }
    next()
}
