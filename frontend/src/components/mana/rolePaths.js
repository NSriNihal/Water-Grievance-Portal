export function roleHome(role) {
    if (role === "admin") return "/admin/dashboard"
    if (role === "authority") return "/authority/dashboard"
    if (role === "citizen" || role === "user") return "/citizen/dashboard"
    return "/welcome"
}
