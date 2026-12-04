import { apiUrl } from "./apiUrl"
import { requestJson } from "./authApi"

export const waterRequest = (path, { token, ...options } = {}) =>
    requestJson(`/water${path}`, { token, ...options })

export const uploadComplaintImage = async (file, token) => {
    const formData = new FormData()
    formData.append("image", file)
    const response = await fetch(apiUrl("/uploads"), {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.message || "Image upload failed")
    return payload.url
}
