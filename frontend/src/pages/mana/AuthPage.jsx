import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { requestJson } from "../../api/authApi"
import { roleHome } from "../../components/mana/rolePaths"
import { useAuth } from "../../context/AuthContext"

function AuthPage({ register = false }) {
    const navigate = useNavigate()
    const { login } = useAuth()
    const [form, setForm] = useState({ fullName: "", email: "", mobile: "", password: "" })
    const [error, setError] = useState("")
    const [loading, setLoading] = useState(false)

    const updateField = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }))

    const submit = async event => {
        event.preventDefault()
        setError("")
        setLoading(true)
        try {
            const result = await requestJson(register ? "/auth/signup" : "/auth/signin", {
                method: "POST",
                body: JSON.stringify(register ? form : { email: form.email, password: form.password })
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
                        <p className="page-eyebrow">{register ? "CITIZEN REGISTRATION" : "SECURE PORTAL ACCESS"}</p>
                        <h2>{register ? "Create your account" : "Welcome back"}</h2>
                        <p>{register ? "Register to report issues and track water service updates." : "Sign in to continue to your water services workspace."}</p>
                    </div>
                    <form className="portal-form auth-form" onSubmit={submit}>
                        {register && <label>Full name<input name="fullName" value={form.fullName} onChange={updateField} required autoComplete="name" placeholder="Your full name" /></label>}
                        <label>Email address<input name="email" type="email" value={form.email} onChange={updateField} required autoComplete="email" placeholder="you@example.com" /></label>
                        {register && <label>Mobile number<input name="mobile" type="tel" value={form.mobile} onChange={updateField} required autoComplete="tel" placeholder="+91 00000 00000" /></label>}
                        <label>Password<input name="password" type="password" value={form.password} onChange={updateField} required minLength={register ? 6 : undefined} autoComplete={register ? "new-password" : "current-password"} placeholder="Enter your password" /></label>
                        {error && <div className="form-error" role="alert">{error}</div>}
                        <button className="button-primary auth-submit" type="submit" disabled={loading}>
                            {loading ? "Please wait…" : register ? "Create citizen account" : "Sign in to your account"} <span>→</span>
                        </button>
                    </form>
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
