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

const COLLISION_TARGETS = [
    "a", "button", "input", "select", "textarea", "[role='button']", "[role='link']",
    "[tabindex]", "[contenteditable='true']", "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "label", "li", "td", "th", "[class*='-card']", "[class*='-panel']"
].join(",")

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
    const widgetRootRef = useRef(null)
    const fabRef = useRef(null)
    const flowAnimationRef = useRef(null)
    const collisionScanRef = useRef(null)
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
        const fab = fabRef.current
        if (!fab) return undefined

        let scanFrame = 0
        let disposed = false
        let targetOffset = { x: 0, y: 0 }

        const clamp = (value, min, max) => Math.max(min, Math.min(value, max))
        const makeRect = (left, top, width, height) => ({
            left,
            top,
            right: left + width,
            bottom: top + height
        })
        const overlaps = (rect, obstacle, gap = 8) =>
            rect.left < obstacle.right + gap &&
            rect.right > obstacle.left - gap &&
            rect.top < obstacle.bottom + gap &&
            rect.bottom > obstacle.top - gap

        const getObstacles = () => {
            const root = widgetRootRef.current
            return Array.from(document.querySelectorAll(COLLISION_TARGETS))
                .filter(element => !root?.contains(element) && element.getClientRects().length)
                .map(element => {
                    const style = window.getComputedStyle(element)
                    const bounds = element.getBoundingClientRect()
                    return {
                        element,
                        bounds,
                        visible: style.visibility !== "hidden" && Number(style.opacity) > 0.02 &&
                            bounds.width > 0 && bounds.height > 0
                    }
                })
                .filter(obstacle => obstacle.visible)
        }

        const animateTo = (destination, side) => {
            const currentRect = fab.getBoundingClientRect()
            const width = fab.offsetWidth
            const height = fab.offsetHeight
            const homeLeft = window.innerWidth - width - 22
            const homeTop = window.innerHeight - height - 22
            const startX = currentRect.left + currentRect.width / 2 - (homeLeft + width / 2)
            const startY = currentRect.top + currentRect.height / 2 - (homeTop + height / 2)
            const endX = destination.left - homeLeft
            const endY = destination.top - homeTop

            if (Math.abs(endX - startX) < 2 && Math.abs(endY - startY) < 2) return

            flowAnimationRef.current?.cancel()
            flowAnimationRef.current = null

            const controls = {
                top: { x: (startX + endX) / 2, y: Math.min(startY, endY) - 38 },
                bottom: { x: (startX + endX) / 2, y: Math.max(startY, endY) + 38 },
                left: { x: Math.min(startX, endX) - 38, y: (startY + endY) / 2 },
                right: { x: Math.max(startX, endX) + 38, y: (startY + endY) / 2 },
                home: { x: (startX + endX) / 2, y: (startY + endY) / 2 }
            }
            const control = controls[side] || controls.home
            const translate = (x, y) => `translate3d(${x}px, ${y}px, 0)`

            targetOffset = { x: endX, y: endY }
            const keyframes = [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.82, 0.91, 1]
                .map(offset => {
                    const progress = Math.min(offset / 0.82, 1)
                    const inverse = 1 - progress
                    const x = inverse * inverse * startX +
                        2 * inverse * progress * control.x + progress * progress * endX
                    const y = inverse * inverse * startY +
                        2 * inverse * progress * control.y + progress * progress * endY
                    const deformation = Math.sin(Math.PI * Math.min(offset / 0.95, 1))
                    const radius = offset < 0.12 || offset > 0.9
                        ? "999px"
                        : "47% 53% 61% 39% / 58% 42% 55% 45%"

                    return {
                        offset,
                        transform: `${translate(x, y)} scaleX(${1 + deformation * 0.08}) scaleY(${1 - deformation * 0.08}) rotate(${-3 * deformation}deg)`,
                        borderRadius: radius,
                        easing: "linear"
                    }
                })

            if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                fab.style.transform = translate(endX, endY)
                fab.style.borderRadius = "999px"
                scheduleScan()
                return
            }

            fab.style.willChange = "transform, border-radius"
            const animation = fab.animate(keyframes, {
                duration: 1350,
                easing: "linear",
                fill: "forwards"
            })
            flowAnimationRef.current = animation
            animation.onfinish = () => {
                if (disposed || flowAnimationRef.current !== animation) return
                fab.style.transform = translate(endX, endY)
                fab.style.borderRadius = "999px"
                fab.style.willChange = "auto"
                flowAnimationRef.current = null
                animation.cancel()
                scheduleScan()
            }
        }

        const scanForCollisions = () => {
            if (disposed || flowAnimationRef.current) return

            const width = fab.offsetWidth
            const height = fab.offsetHeight
            const homeLeft = window.innerWidth - width - 22
            const homeTop = window.innerHeight - height - 22
            const current = fab.getBoundingClientRect()
            const obstacles = getObstacles()
            const currentHits = obstacles.filter(obstacle => overlaps(current, obstacle.bounds))
            const home = makeRect(homeLeft, homeTop, width, height)

            if (!currentHits.length) {
                if ((Math.abs(targetOffset.x) > 2 || Math.abs(targetOffset.y) > 2) &&
                    !obstacles.some(obstacle => overlaps(home, obstacle.bounds))) {
                    animateTo(home, "home")
                }
                return
            }

            const minLeft = 14
            const maxLeft = Math.max(minLeft, window.innerWidth - width - 14)
            const minTop = 14
            const maxTop = Math.max(minTop, window.innerHeight - height - 14)
            const candidates = []
            const addCandidate = (left, top, side) => {
                if (left < minLeft || left > maxLeft || top < minTop || top > maxTop) return
                if (candidates.some(candidate => Math.abs(candidate.left - left) < 2 && Math.abs(candidate.top - top) < 2)) return
                candidates.push({ left, top, side, rect: makeRect(left, top, width, height) })
            }

            for (const { bounds } of currentHits) {
                addCandidate(clamp(current.left, minLeft, maxLeft), bounds.top - height - 14, "top")
                addCandidate(clamp(current.left, minLeft, maxLeft), bounds.bottom + 14, "bottom")
                addCandidate(bounds.left - width - 14, clamp(current.top, minTop, maxTop), "left")
                addCandidate(bounds.right + 14, clamp(current.top, minTop, maxTop), "right")
            }

            addCandidate(homeLeft, minTop, "top")
            addCandidate(minLeft, homeTop, "left")
            addCandidate(minLeft, minTop, "left")
            addCandidate(homeLeft, homeTop, "home")

            const safeCandidates = candidates
                .filter(candidate => !obstacles.some(obstacle => overlaps(candidate.rect, obstacle.bounds)))
                .sort((a, b) => {
                    const distance = candidate =>
                        Math.hypot(candidate.left - current.left, candidate.top - current.top)
                    return distance(a) - distance(b)
                })

            if (safeCandidates.length) {
                animateTo(safeCandidates[0].rect, safeCandidates[0].side)
                return
            }

            const gridCandidates = []
            for (let row = 0; row <= 4; row++) {
                for (let column = 0; column <= 4; column++) {
                    const left = minLeft + (maxLeft - minLeft) * column / 4
                    const top = minTop + (maxTop - minTop) * row / 4
                    addCandidate(left, top, row < 2 ? "top" : column < 2 ? "left" : "right")
                    const candidate = candidates[candidates.length - 1]
                    if (candidate && !gridCandidates.some(item => item.left === candidate.left && item.top === candidate.top)) {
                        gridCandidates.push(candidate)
                    }
                }
            }
            const leastBlocked = gridCandidates
                .map(candidate => ({
                    ...candidate,
                    collisions: obstacles.reduce((count, obstacle) =>
                        count + (overlaps(candidate.rect, obstacle.bounds) ? 1 : 0), 0)
                }))
                .sort((a, b) => a.collisions - b.collisions)[0]
            if (leastBlocked) animateTo(leastBlocked.rect, leastBlocked.side)
        }

        const scheduleScan = () => {
            if (scanFrame || disposed) return
            scanFrame = window.requestAnimationFrame(() => {
                scanFrame = 0
                scanForCollisions()
            })
        }
        collisionScanRef.current = scheduleScan

        const observer = new MutationObserver(records => {
            const root = widgetRootRef.current
            if (records.some(record => !root?.contains(record.target))) scheduleScan()
        })
        observer.observe(document.body, { childList: true, subtree: true, characterData: true })

        const resizeObserver = typeof ResizeObserver === "undefined"
            ? null
            : new ResizeObserver(scheduleScan)
        resizeObserver?.observe(document.documentElement)

        window.addEventListener("resize", scheduleScan, { passive: true })
        window.addEventListener("scroll", scheduleScan, { passive: true, capture: true })
        scheduleScan()

        return () => {
            disposed = true
            observer.disconnect()
            resizeObserver?.disconnect()
            window.removeEventListener("resize", scheduleScan)
            window.removeEventListener("scroll", scheduleScan, true)
            if (scanFrame) window.cancelAnimationFrame(scanFrame)
            flowAnimationRef.current?.cancel()
            flowAnimationRef.current = null
            collisionScanRef.current = null
        }
    }, [])

    useEffect(() => {
        collisionScanRef.current?.()
    }, [open])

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
        <div ref={widgetRootRef} className="ai-assistant-root">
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
                ref={fabRef}
                className="ai-assistant-fab"
                onClick={() => setOpen(v => !v)}
                aria-expanded={open}
            >
                <span aria-hidden="true">💧</span>
                <span>{open ? "Close Assistant" : "AI Water Assistant"}</span>
            </button>
        </div>
    )
}
