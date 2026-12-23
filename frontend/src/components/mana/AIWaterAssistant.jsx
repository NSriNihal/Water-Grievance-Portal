import { useEffect, useRef, useState } from "react"
import { apiUrl } from "../../api/apiUrl"
import { useAuth } from "../../context/AuthContext"

const QUICK_PROMPTS = [
    "What is safe drinking water pH & TDS?",
    "My tap water looks cloudy or smells like chlorine",
    "How do I report a leaking pipe?",
    "How can I save water at home?",
    "How does rainwater harvesting work?"
]

const INITIAL_MESSAGE = {
    role: "bot",
    text: "Hello! I'm the Mana Neeru Eco-Friendly AI Water Assistant. Ask me anything about drinking water quality, fixing leaks, rainwater harvesting, or sustainable water conservation."
}

const UNKNOWN_WATER_TERMS = ["price", "cost", "rate", "buy", "sell", "shop", "brand", "bottle", "salary", "weather"]

const WATER_DOMAIN_TERMS = [
    "water", "neeru", "mana neeru", "aqua", "h2o", "drink", "drinking", "potable",
    "ph", "tds", "turbidity", "ntu", "chlorine", "dissolved oxygen", "hardness", "hard water",
    "leak", "leaking", "leakage", "pipe", "pipeline", "tap", "faucet", "valve", "pump", "tank",
    "reservoir", "borewell", "groundwater", "rainwater", "harvesting", "greywater", "wastewater",
    "sewage", "drain", "drainage", "flood", "monsoon", "supply", "pressure", "ward",
    "contaminated", "contamination", "cloudy", "muddy", "boil", "purifier", "ro", "filter",
    "complaint", "grievance", "save water", "conserve", "conservation", "irrigation", "moisture"
]

const KNOWLEDGE_BASE = [
    {
        keywords: ["ph", "acidity", "alkaline", "tds", "dissolved", "turbidity", "ntu", "bis", "who", "potable", "water quality"],
        reply: "Per BIS (IS 10500) & WHO drinking water standards:\n• pH: 6.5 – 8.5\n• TDS: < 500 ppm (acceptable up to 2,000 ppm only if no alternate source)\n• Turbidity: < 1.0 NTU\n• Residual Chlorine: 0.2 – 1.0 mg/L\n• Dissolved Oxygen: > 5.0 mg/L\nYou can check ward readings in the Water Quality Monitor section."
    },
    {
        keywords: ["cloudy", "muddy", "brown", "yellow", "dirty", "smell", "odor", "taste", "chlorine", "contaminated", "contamination", "boil", "filter", "purifier"],
        reply: "If tap water looks cloudy, discolored, or has an unusual odor:\n1) Avoid drinking it untreated—boil water for at least 1 minute (or use an RO/UV purifier).\n2) Flush the tap for 2–3 minutes to see if sediment clears.\n3) Report it immediately as 'Contaminated Water' in Mana Neeru with a photo & location so your ward team can inspect the line."
    },
    {
        keywords: ["leak", "leaking", "leakage", "pipe", "burst", "tap", "broken", "damaged", "wastage", "drip", "report"],
        reply: "To report a leaking pipe, damaged tap, or water wastage:\n1) Click 'Submit a complaint' (or 'Get started' to sign in).\n2) Choose 'Water Leakage', add your street/landmark or tap 'Use my current location' for GPS.\n3) Attach up to 3 photos and submit—you'll get a Complaint ID to track repairs."
    },
    {
        keywords: ["track", "complaint", "grievance", "status", "pending", "progress", "resolved", "sla", "overdue"],
        reply: "Every reported issue can be tracked in 'My complaints' (when signed in) to see whether it is Pending, Acknowledged, In Progress, or Resolved, along with authority remarks and SLA timelines."
    },
    {
        keywords: ["save", "saving", "conserve", "conservation", "reduce", "shower", "aerator", "garden", "challenge", "eco", "sustainable", "plastic"],
        reply: "Eco-friendly ways to save water every day:\n• Fit low-flow faucet aerators (saves ~45 L/day)\n• Fix dripping taps (a single drip wastes ~40 L/day)\n• Take 4-minute showers & turn off taps while brushing\n• Reuse vegetable-rinse or RO-reject water for plants & mopping\n• Carry a reusable bottle with safe filtered tap water instead of single-use plastic bottles."
    },
    {
        keywords: ["rainwater", "harvest", "harvesting", "recharge", "monsoon", "groundwater", "borewell", "pit"],
        reply: "Rooftop rainwater harvesting channels clean roof runoff through a first-flush diverter and sand/gravel filter into either a storage tank or a groundwater recharge pit. A 100 sq.m roof in a 700 mm rainfall zone can capture ~55,000+ liters per year!"
    },
    {
        keywords: ["greywater", "ro", "reject", "reuse", "recycle", "washing", "laundry"],
        reply: "Greywater (from RO purifiers, vegetable rinsing, and lightly soapy laundry rinse) can be safely reused for watering ornamental plants, flushing toilets, and cleaning outdoor driveways—cutting freshwater demand by 25–35%."
    },
    {
        keywords: ["pressure", "low pressure", "no water", "supply", "timing", "schedule", "interruption", "maintenance", "ward"],
        reply: "Low pressure or no supply is often caused by scheduled valve maintenance or a main-line leak. Check 'Water status' in your portal to see ward flow rate, TDS, and active supply alerts."
    },
    {
        keywords: ["hard", "hardness", "scale", "calcium", "magnesium", "softener"],
        reply: "Hard water (high calcium & magnesium, typically > 200 mg/L as CaCO3) leaves white scale on kettles and taps. It is generally safe to drink, though boiling/RO reduces hardness for appliances and improves taste."
    },
    {
        keywords: ["mana neeru", "water portal", "water dashboard"],
        reply: "Mana Neeru is a smart civic water governance platform connecting citizens, ward authorities, and administrators to report water issues, track local supply & water quality, and coordinate field response."
    }
]

function hasWholeTerm(text, term) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`\\b${escaped}\\b`, "i").test(text)
}

function generateWaterReply(input) {
    const normalized = input.toLowerCase().trim()
    if (!normalized) {
        return "Please type a water-related question—for example about pH/TDS, leaking pipes, rainwater harvesting, or eco-friendly water saving."
    }

    if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(normalized)) {
        return "Hi there! How can I help you with water quality, leaks, rainwater harvesting, or saving water today?"
    }
    if (/^(thanks|thank you|thx|ok|okay|got it|cool|great)\b/i.test(normalized)) {
        return "You're welcome! Let me know if you have any other water-related questions."
    }

    const isUnknownSpecific = UNKNOWN_WATER_TERMS.some(term => hasWholeTerm(normalized, term))
    const isWaterRelated = WATER_DOMAIN_TERMS.some(term => hasWholeTerm(normalized, term))

    if (!isWaterRelated) {
        return "I can only answer water-related questions and provide eco-friendly solutions for water-related problems only."
    }

    if (isUnknownSpecific) {
        if (hasWholeTerm(normalized, "bottle") && (hasWholeTerm(normalized, "price") || hasWholeTerm(normalized, "cost") || hasWholeTerm(normalized, "rate"))) {
            return "The price of bottled water depends on the place and brand, so I can't give an exact rate. For an eco-friendly and cost-saving choice, consider carrying a reusable bottle filled with safe, filtered tap water!"
        }
        return "I don't know about that—I only know about water-related problems and eco-friendly water solutions."
    }

    let bestMatch = null
    let bestScore = 0

    for (const entry of KNOWLEDGE_BASE) {
        let score = 0
        for (const kw of entry.keywords) {
            if (hasWholeTerm(normalized, kw)) {
                score += kw.includes(" ") ? 3 : 2
            }
        }
        if (score > bestScore) {
            bestScore = score
            bestMatch = entry
        }
    }

    if (bestMatch && bestScore >= 2) {
        return bestMatch.reply
    }

    return "I don't know the answer to that question. I can only answer specific questions about drinking water quality, pipe leaks, supply status, rainwater harvesting, and eco-friendly water conservation."
}

export default function AIWaterAssistant() {
    const { user } = useAuth()
    const userSessionKey = user?._id || user?.id || user?.email || "guest"

    const [open, setOpen] = useState(false)
    const [input, setInput] = useState("")
    const [sending, setSending] = useState(false)
    const [messages, setMessages] = useState([INITIAL_MESSAGE])
    const messagesEndRef = useRef(null)
    const prevSessionKeyRef = useRef(userSessionKey)

    useEffect(() => {
        if (prevSessionKeyRef.current !== userSessionKey) {
            prevSessionKeyRef.current = userSessionKey
            setMessages([INITIAL_MESSAGE])
            setInput("")
            setSending(false)
            setOpen(false)
        }
    }, [userSessionKey])

    useEffect(() => {
        const handleOpen = () => setOpen(true)
        window.addEventListener("open-ai-water-assistant", handleOpen)
        return () => window.removeEventListener("open-ai-water-assistant", handleOpen)
    }, [])

    useEffect(() => {
        if (open) {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
        }
    }, [messages, open])

    const sendMessage = async (text) => {
        const trimmed = text.trim()
        if (!trimmed || sending) return

        const priorHistory = messages.slice(1).slice(-10)
        setMessages(curr => [...curr, { role: "user", text: trimmed }])
        setInput("")
        setSending(true)

        let reply = ""
        try {
            const response = await fetch(apiUrl("/water/assistant"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: trimmed, history: priorHistory })
            })
            if (response.ok) {
                const payload = await response.json()
                if (payload?.reply) {
                    reply = payload.reply
                }
            }
        } catch {
            // Fall back to local water knowledge engine
        }

        if (!reply) {
            reply = generateWaterReply(trimmed)
        }

        setMessages(curr => [...curr, { role: "bot", text: reply }])
        setSending(false)
    }

    const showSuggestions = messages.length === 1

    return (
        <>
            {open && (
                <section className="ai-assistant-panel" role="dialog" aria-label="AI Water Assistant">
                    <div className="ai-assistant-head">
                        <div>
                            <strong style={{ display: "block", fontSize: "13.5px" }}>AI Water Assistant</strong>
                            <span style={{ fontSize: "10.5px", color: "#cde8ea" }}>Eco-friendly water guidance · Demo</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            aria-label="Close AI Water Assistant"
                            style={{
                                width: "28px",
                                height: "28px",
                                borderRadius: "50%",
                                border: "1px solid rgba(255,255,255,0.3)",
                                background: "transparent",
                                color: "#ffffff",
                                fontSize: "16px"
                            }}
                        >
                            ×
                        </button>
                    </div>

                    <div className="ai-assistant-messages">
                        {messages.map((m, idx) => (
                            <div key={idx} className={`ai-msg ${m.role}`} style={{ whiteSpace: "pre-line" }}>
                                {m.text}
                            </div>
                        ))}
                        {sending && (
                            <div className="ai-msg bot" style={{ opacity: 0.75, fontStyle: "italic" }}>
                                Thinking…
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {showSuggestions && (
                        <div className="ai-quick-chips">
                            {QUICK_PROMPTS.map(prompt => (
                                <button key={prompt} type="button" className="ai-chip" onClick={() => sendMessage(prompt)}>
                                    {prompt}
                                </button>
                            ))}
                        </div>
                    )}

                    <form
                        className="ai-input-row"
                        onSubmit={e => { e.preventDefault(); sendMessage(input) }}
                    >
                        <input
                            value={input}
                            onChange={e => setInput(e.target.value)}
                            placeholder="Ask any water-related question…"
                            aria-label="Ask AI Water Assistant"
                            disabled={sending}
                        />
                        <button type="submit" disabled={sending}>{sending ? "…" : "Send"}</button>
                    </form>
                </section>
            )}

            <button
                type="button"
                className="ai-assistant-fab"
                onClick={() => setOpen(v => !v)}
                aria-expanded={open}
            >
                <span aria-hidden="true">💧</span>
                <span>{open ? "Close Assistant" : "AI Water Assistant"}</span>
            </button>
        </>
    )
}
