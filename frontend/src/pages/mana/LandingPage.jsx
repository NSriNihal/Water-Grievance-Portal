import { Link } from "react-router-dom"
import WaterSupplyCycle from "../../components/mana/WaterSupplyCycle"

function LandingPage() {
    return (
        <div className="landing-page">
            <header className="landing-nav">
                <Link to="/" className="landing-brand">
                    <span className="brand-mark"><span>◒</span></span>
                    <span><strong>MANA NEERU</strong><small>SMART WATER GOVERNANCE</small></span>
                </Link>
                <nav>
                    <a href="#how-it-works">How it works</a>
                    <a href="#services">Services</a>
                    <button
                        type="button"
                        className="text-link"
                        onClick={() => window.dispatchEvent(new Event("open-ai-water-assistant"))}
                        style={{ border: 0, background: "transparent", padding: 0 }}
                    >
                        AI Water Assistant
                    </button>
                    <Link to="/login" className="landing-login">Sign in <span>↗</span></Link>
                </nav>
            </header>

            <main>
                <section className="landing-hero">
                    <div className="hero-copy">
                        <div className="hero-kicker"><span /> PUBLIC WATER, BETTER GOVERNED</div>
                        <h1>Every drop.<br /><em>Every ward.</em><br />Accountable.</h1>
                        <p className="hero-description">
                            A shared civic platform for reporting water issues, tracking local supply,
                            and helping authorities act with better information.
                        </p>
                        <div className="hero-actions">
                            <Link to="/register" className="button-primary">Get started <span>→</span></Link>
                            <a className="text-link" href="#how-it-works">Explore the platform <span>↓</span></a>
                        </div>
                        <div className="hero-proof">
                            <div className="proof-symbol">◎</div>
                            <p><strong>One connected system</strong><br />Citizens · Authorities · Government</p>
                        </div>
                    </div>

                    <div className="hero-art" aria-label="Interactive illustration of connected water supply cycle">
                        <div className="art-topline"><span>WARD WATER NETWORK</span><span className="live-label"><i /> LIVE PLATFORM</span></div>
                        <WaterSupplyCycle />
                        <div className="art-caption"><span>01—03</span><span>FROM CITIZEN VOICE TO FIELD RESPONSE</span></div>
                    </div>
                </section>

                <section className="landing-strip" id="services">
                    <div><span className="strip-number">01</span><strong>Report with confidence</strong><p>Share a local water concern with the right ward team.</p></div>
                    <div><span className="strip-number">02</span><strong>Follow every update</strong><p>See acknowledgement, progress, and resolution in one place.</p></div>
                    <div><span className="strip-number">03</span><strong>Monitor what matters</strong><p>Connect ward-level supply and water quality information.</p></div>
                </section>

                <section className="landing-how" id="how-it-works">
                    <div className="how-index">MANA NEERU / 2026</div>
                    <div>
                        <h2>Better water services begin with <em>clear information.</em></h2>
                        <p>Citizens can raise and follow concerns. Water teams can prioritize field response. Administrators can monitor service conditions across wards—all through one accountable portal.</p>
                    </div>
                    <Link to="/login" className="round-arrow" aria-label="Sign in">↗</Link>
                </section>
            </main>
            <footer className="landing-footer">
                <span>© {new Date().getFullYear()} Mana Neeru</span>
                <span>SMART WATER GOVERNANCE &amp; GRIEVANCE PORTAL</span>
                <a href="https://www.linkedin.com/in/nimishakavi-sri-nihal-723069271/" target="_blank" rel="noopener noreferrer">Created by Nimishakavi Sri Nihal ↗</a>
                <Link to="/register">Create a citizen account ↗</Link>
            </footer>
        </div>
    )
}

export default LandingPage
