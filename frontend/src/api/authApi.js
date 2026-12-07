import { apiUrl } from "./apiUrl"

const USER_STORAGE_KEY = "user"
const TOKEN_STORAGE_KEY = "token"
const AUTH_GUARD_FLAG = "__manaNeeruAuthGuardInstalled"

const AUTH_ERROR_PATTERNS = [
    /token not found/i,
    /token not verified/i,
    /token expired/i,
    /invalid or expired token/i,
    /jwt expired/i,
    /verifytoken error/i,
    /isauth error/i
]

const isAuthFailureMessage = (message) => {
    if (!message || typeof message !== "string") {
        return false
    }

    return AUTH_ERROR_PATTERNS.some((pattern) => pattern.test(message))
}

const redirectToLogin = () => {
    clearAuthSession()

    if (typeof window === "undefined") {
        return
    }

    if (window.location.pathname !== "/login") {
        window.location.replace("/login")
    }
}

export const installAuthRedirectGuard = () => {
    if (typeof window === "undefined" || window[AUTH_GUARD_FLAG]) {
        return
    }

    window[AUTH_GUARD_FLAG] = true

    const originalFetch = window.fetch.bind(window)

    window.fetch = async (...args) => {
        const response = await originalFetch(...args)
        const contentType = response.headers.get("content-type") || ""

        if (contentType.includes("application/json")) {
            const payload = await response.clone().json().catch(() => null)
            if (isAuthFailureMessage(payload?.message)) {
                redirectToLogin()
            }
        }

        return response
    }
}

export const getStoredAuthSession = () => {
    if (typeof window === "undefined") {
        return { user: null, token: "" }
    }

    let user
    let token

    try {
        const storedUser = localStorage.getItem(USER_STORAGE_KEY)
        user = storedUser ? JSON.parse(storedUser) : null
    } catch {
        return { user: null, token: "" }
    }

    try {
        token = localStorage.getItem(TOKEN_STORAGE_KEY) || ""
    } catch {
        return { user, token: "" }
    }

    return { user, token }
}

export const saveAuthSession = (user, token) => {
    if (typeof window === "undefined") {
        return
    }

    if (user) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
    }

    if (token) {
        localStorage.setItem(TOKEN_STORAGE_KEY, token)
    }
}

export const clearAuthSession = () => {
    if (typeof window === "undefined") {
        return
    }

    localStorage.removeItem(USER_STORAGE_KEY)
    localStorage.removeItem(TOKEN_STORAGE_KEY)
}

export const buildAuthHeaders = (token, headers = {}) => {
    if (!token) {
        return { ...headers }
    }

    return {
        ...headers,
        Authorization: `Bearer ${token}`
    }
}

export const requestJson = async (path, { token, headers, ...options } = {}) => {
    let response
    try {
        response = await fetch(apiUrl(path), {
            credentials: "include",
            ...options,
            headers: buildAuthHeaders(token, {
                ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
                ...headers
            })
        })
    } catch {
        const error = new Error("Unable to reach the Mana Neeru server. Please ensure the backend server is running and try again.")
        error.isNetworkError = true
        throw error
    }

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
        const fallbackByStatus = {
            401: "Invalid credentials or expired session. Please sign in again.",
            403: "You do not have permission to perform this action.",
            503: "Database or service is temporarily unavailable. Please try again shortly."
        }
        const error = new Error(data.message || fallbackByStatus[response.status] || "Request failed")
        error.status = response.status
        error.data = data
        throw error
    }

    return data
}

export const fetchCurrentUser = async (token) => {
    if (!token) {
        return null
    }

    return requestJson("/user/current", { token })
}

export const signOutRequest = async (token) => {
    try {
        await requestJson("/auth/signout", {
            method: "POST",
            token
        })
    } catch {
        return null
    }

    return null
}
