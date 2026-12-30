import { useEffect, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { apiUrl } from "../../api/apiUrl"
import { fetchCurrentUser, requestJson } from "../../api/authApi"
import { roleHome } from "../../components/mana/rolePaths"
import { useAuth } from "../../context/AuthContext"

const LOGIN_ROLES = [
    { id: "citizen", label: "Citizen", subtitle: "Report issues and track water updates." },
    { id: "authority", label: "Ward Authority", subtitle: "Manage assigned ward complaints and supply status." },
    { id: "admin", label: "Government Admin", subtitle: "Oversee wards, users, authorities, and IoT alerts." }
]

function AuthPage({ register = false }) {
    const navigate = useNavigate()
    const [searchParams] = useSearchParams()
    const { login } = useAuth()
    const initialRole = LOGIN_ROLES.some(r => r.id === searchParams.get("role")) ? searchParams.get("role") : "citizen"
    const [selectedRole, setSelectedRole] = useState(initialRole)
    const [form, setForm] = useState({ fullName: "", email: "", mobile: "", password: "" })
    const [error, setError] = useState(() => searchParams.get("oauthError") || "")
    const [loading, setLoading] = useState(() => (typeof window !== "undefined" && (window.location.hash || "").startsWith("#google_token=")))
    const activeRoleMeta = LOGIN_ROLES.find(r => r.id === selectedRole) || LOGIN_ROLES[0]

    useEffect(() => {
        const hash = window.location.hash || ""
        if (!hash.startsWith("#google_token=")) {
            return undefined
        }

        const googleToken = decodeURIComponent(hash.slice("#google_token=".length))
        window.history.replaceState(null, "", window.location.pathname + window.location.search)

        let cancelled = false
        Promise.resolve()
            .then(() => {
                if (!googleToken) {
                    throw new Error("Invalid Google authentication token.")
                }
                return fetchCurrentUser(googleToken)
            })
            .then((currentUser) => {
                if (cancelled) return
                if (!currentUser) {
                    setError("Unable to restore Google session. Please try again.")
                    setLoading(false)
                    return
                }
                login(currentUser, googleToken)
                navigate(roleHome(currentUser.role), { replace: true })
            })
            .catch((requestError) => {
                if (cancelled) return
                setError(requestError.message || "Google sign-in failed. Please try again.")
                setLoading(false)
            })

        return () => { cancelled = true }
    }, [login, navigate])

    const startGoogleAuth = () => {
        const mode = register ? "register" : "login"
        const url = `${apiUrl("/auth/google")}?mode=${encodeURIComponent(mode)}&expectedRole=citizen`
        window.location.assign(url)
    }

    const showGoogleAuth = register || selectedRole === "citizen"

    const updateField = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }))

    const submit = async event => {
        event.preventDefault()
        setError("")
        setLoading(true)
        try {
            const result = await requestJson(register ? "/auth/signup" : "/auth/signin", {
                method: "POST",
                body: JSON.stringify(register ? form : { email: form.email, password: form.password, expectedRole: selectedRole })
            })
            login(result.user, result.token)
            navigate(roleHome(result.user.role), { replace: true })
        } catch (requestError) {
            setError(requestError.message || "Unable to connect. Please try again.")
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="auth-page">
            <div className="auth-intro">
                <Link to="/" className="landing-brand">
                    <span className="brand-mark"><span>◒</span></span>
                    <span><strong>MANA NEERU</strong><small>SMART WATER GOVERNANCE</small></span>
                </Link>
                <div className="auth-intro-copy">
                    <div className="hero-kicker"><span /> A SHARED CIVIC SERVICE</div>
                    <h1>Water concerns,<br /><em>heard and handled.</em></h1>
                    <p>Sign in to follow your complaint or connect with your ward’s water service team.</p>
                </div>
                <div className="auth-footnote"><span>01 / 03</span> CITIZENS · WATER TEAMS · GOVERNMENT</div>
            </div>
            <div className="auth-panel-wrap">
                <div className="auth-panel">
                    <Link to="/" className="auth-back">← Back to Mana Neeru</Link>
                    <div className="auth-panel-heading">
                        <span className="auth-icon">↗</span>
                        <p className="page-eyebrow">{register ? "CITIZEN REGISTRATION" : `SECURE PORTAL ACCESS · ${activeRoleMeta.label.toUpperCase()}`}</p>
                        <h2>{register ? "Create your account" : "Welcome back"}</h2>
                        <p>{register ? "Register to report issues and track water service updates." : activeRoleMeta.subtitle}</p>
                    </div>
                    {!register && (
                        <div className="auth-role-tabs" role="tablist" aria-label="Select portal login role">
                            {LOGIN_ROLES.map(role => (
                                <button
                                    key={role.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={selectedRole === role.id}
                                    className={`auth-role-tab${selectedRole === role.id ? " active" : ""}`}
                                    onClick={() => { setSelectedRole(role.id); setError("") }}
                                >
                                    {role.label}
                                </button>
                            ))}
                        </div>
                    )}
                    <form className="portal-form auth-form" onSubmit={submit}>
                        {register && <label>Full name<input name="fullName" value={form.fullName} onChange={updateField} required autoComplete="name" placeholder="Your full name" /></label>}
                        <label>Email address<input name="email" type="email" value={form.email} onChange={updateField} required autoComplete="email" placeholder="you@example.com" /></label>
                        {register && <label>Mobile number<input name="mobile" type="tel" value={form.mobile} onChange={updateField} required autoComplete="tel" placeholder="+91 00000 00000" /></label>}
                        <label>Password<input name="password" type="password" value={form.password} onChange={updateField} required minLength={register ? 6 : undefined} autoComplete={register ? "new-password" : "current-password"} placeholder="Enter your password" /></label>
                        {error && <div className="form-error" role="alert">{error}</div>}
                        <button className="button-primary auth-submit" type="submit" disabled={loading}>
                            {loading ? "Please wait…" : register ? "Create citizen account" : `Sign in as ${activeRoleMeta.label}`} <span>→</span>
                        </button>
                    </form>
                    {showGoogleAuth && (
                        <>
                            <div className="auth-divider" aria-hidden="true"><span>or</span></div>
                            <button
                                type="button"
                                className="auth-google-button"
                                onClick={startGoogleAuth}
                                disabled={loading}
                            >
                                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                                </svg>
                                <span>Continue with Google</span>
                            </button>
                        </>
                    )}
                    <div className="auth-switch">
                        {register ? "Already have an account?" : "New to Mana Neeru?"}
                        {" "}<Link to={register ? "/login" : "/register"}>{register ? "Sign in" : "Register as a citizen"}</Link>
                    </div>
                    <p className="auth-notice">Water authority and government accounts are provisioned by an administrator.</p>
                </div>
            </div>
        </div>
    )
}

export default AuthPage
