import { useEffect, useId, useRef, useState } from "react"

const CYCLE_DURATION_MS = 11200

const clamp = (value, min, max) => (value < min ? min : value > max ? max : value)
const lerp = (a, b, t) => a + (b - a) * t
const easeInOutSine = (t) => -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3)
const easeInOutQuad = (t) => {
    const x = clamp(t, 0, 1)
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
}

/**
 * Generates a smooth quadratic-spline SVG path for a fluid surface wave
 * spanning [leftX, rightX] down to bottomY.
 */
function buildWavePath(leftX, rightX, baseY, bottomY, phase, amp1, amp2, tilt = 0) {
    const width = rightX - leftX
    const segments = 14
    const pts = []

    for (let i = 0; i <= segments; i++) {
        const u = i / segments
        const x = leftX + u * width
        const y =
            baseY +
            tilt * (u - 0.5) +
            amp1 * Math.sin(u * Math.PI * 2.4 + phase) +
            amp2 * Math.sin(u * Math.PI * 4.3 - phase * 1.45)
        pts.push({ x, y })
    }

    let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`
    for (let i = 1; i < pts.length - 1; i++) {
        const midX = ((pts[i].x + pts[i + 1].x) * 0.5).toFixed(2)
        const midY = ((pts[i].y + pts[i + 1].y) * 0.5).toFixed(2)
        d += ` Q ${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)} ${midX} ${midY}`
    }
    const last = pts[pts.length - 1]
    d += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`
    const crest = d
    const filled = `${d} L ${rightX.toFixed(2)} ${bottomY.toFixed(2)} L ${leftX.toFixed(2)} ${bottomY.toFixed(2)} Z`

    return { crest, filled }
}

/**
 * Determines discrete semantic cycle phase for the 01-03 status cards.
 */
function getCyclePhase(p) {
    if (p < 0.16) return "supply"
    if (p < 0.245) return "fall"
    if (p < 0.34) return "splash"
    if (p < 0.56) return "fill"
    if (p < 0.70) return "full"
    return "drain"
}

/**
 * Interactive Mananeeru water supply cycle illustration.
 * Visualizes:
 *   01 SUPPLY (droplet formation & gravity fall)
 *   -> Central glass tank (splash, ripples, rising fluid waves & refraction)
 *   -> 02 QUALITY (full-tank shimmer, subtle overflow & quality check)
 *   -> 03 RESPONSE (outlet valve drainage & distribution network flow)
 */
function WaterSupplyCycle() {
    const uid = useId().replace(/:/g, "")
    const containerRef = useRef(null)
    const topNodeRef = useRef(null)
    const leftNodeRef = useRef(null)
    const rightNodeRef = useRef(null)

    const [phase, setPhase] = useState("supply")
    const phaseRef = useRef("supply")
    const [reducedMotion, setReducedMotion] = useState(() =>
        typeof window !== "undefined"
            ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
            : false
    )

    // Measured responsive stage geometry
    const [geo, setGeo] = useState({
        w: 540,
        h: 356,
        supplyX: 270,
        supplyY: 74,
        qualityX: 162,
        qualityY: 238,
        responseX: 378,
        responseY: 234,
        cx: 270,
        tankTop: 184,
        tankBottom: 310,
        tw: 112,
        th: 126,
        rx: 20,
        rimRy: 9,
        scale: 1,
        dropStartY: 98,
    })

    // Single root ref for SVG element queries inside useEffect
    const svgRootRef = useRef(null)

    // Measure card & container bounding boxes on resize
    useEffect(() => {
        const container = containerRef.current
        if (!container) return

        const measure = () => {
            const cRect = container.getBoundingClientRect()
            const w = Math.max(240, cRect.width)
            const h = Math.max(220, cRect.height)

            const relBox = (el, fallback) => {
                if (!el) return fallback
                const r = el.getBoundingClientRect()
                return {
                    left: r.left - cRect.left,
                    right: r.right - cRect.left,
                    top: r.top - cRect.top,
                    bottom: r.bottom - cRect.top,
                    width: r.width,
                    height: r.height,
                }
            }

            const topBox = relBox(topNodeRef.current, {
                left: w * 0.5 - 64,
                right: w * 0.5 + 64,
                top: h * 0.04,
                bottom: h * 0.04 + 62,
                width: 128,
                height: 62,
            })
            const leftBox = relBox(leftNodeRef.current, {
                left: w * 0.04,
                right: w * 0.04 + 126,
                top: h * 0.62,
                bottom: h * 0.62 + 64,
                width: 126,
                height: 64,
            })
            const rightBox = relBox(rightNodeRef.current, {
                left: w * 0.96 - 126,
                right: w * 0.96,
                top: h * 0.60,
                bottom: h * 0.60 + 64,
                width: 126,
                height: 64,
            })

            const cx = w * 0.5
            const supplyX = topBox.left + topBox.width * 0.5
            const supplyY = topBox.bottom
            const qualityX = leftBox.right
            const qualityY = leftBox.top + leftBox.height * 0.48
            const responseX = rightBox.left
            const responseY = rightBox.top + rightBox.height * 0.48

            const innerGap = Math.max(56, rightBox.left - leftBox.right)
            const availH = Math.max(140, h - supplyY)
            const scale = clamp(Math.min((innerGap - 18) / 134, availH / 236), 0.44, 1.04)

            const tw = 112 * scale
            const th = 126 * scale
            const rx = 20 * scale
            const rimRy = 9 * scale

            const dropStartY = supplyY + 22 * scale
            const minBottom = supplyY + th + 62 * scale
            const maxBottom = h - 12 * scale
            const tankBottom = clamp(Math.max(minBottom, h * 0.88), minBottom, Math.max(minBottom, maxBottom))
            const tankTop = tankBottom - th

            setGeo({
                w,
                h,
                supplyX,
                supplyY,
                qualityX,
                qualityY,
                responseX,
                responseY,
                cx,
                tankTop,
                tankBottom,
                tw,
                th,
                rx,
                rimRy,
                scale,
                dropStartY,
            })
        }

        measure()
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null
        if (observer) {
            observer.observe(container)
            if (topNodeRef.current) observer.observe(topNodeRef.current)
            if (leftNodeRef.current) observer.observe(leftNodeRef.current)
            if (rightNodeRef.current) observer.observe(rightNodeRef.current)
        }
        window.addEventListener("resize", measure)
        return () => {
            if (observer) observer.disconnect()
            window.removeEventListener("resize", measure)
        }
    }, [])

    // Listen to prefers-reduced-motion
    useEffect(() => {
        if (typeof window === "undefined") return
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
        const onChange = (e) => setReducedMotion(e.matches)
        mq.addEventListener("change", onChange)
        return () => mq.removeEventListener("change", onChange)
    }, [])

    // Build SVG connector path geometry strings from measured coordinates
    const {
        w,
        h,
        supplyX,
        supplyY,
        qualityX,
        qualityY,
        responseX,
        responseY,
        cx,
        tankTop,
        tankBottom,
        tw,
        th,
        rx,
        rimRy,
        scale,
        dropStartY,
    } = geo

    const tankLeft = cx - tw * 0.5
    const tankRight = cx + tw * 0.5
    const tankInnerLeft = tankLeft + 2.5 * scale
    const tankInnerRight = tankRight - 2.5 * scale
    const tankInnerBottom = tankBottom - 2.5 * scale
    const tankInnerTop = tankTop + rimRy * 0.55
    const usableWaterH = tankInnerBottom - (tankTop + 14 * scale)

    // Connector paths
    const supplyPathD = `M ${supplyX.toFixed(1)} ${(supplyY + 2).toFixed(1)} L ${cx.toFixed(1)} ${(tankTop - 3 * scale).toFixed(1)}`

    const qualityStartX = tankLeft - 3 * scale
    const qualityStartY = tankTop + th * 0.48
    const qualityCtrl1X = lerp(qualityStartX, qualityX, 0.42)
    const qualityCtrl1Y = qualityStartY - 12 * scale
    const qualityCtrl2X = lerp(qualityStartX, qualityX, 0.65)
    const qualityCtrl2Y = qualityY + 4 * scale
    const qualityPathD = `M ${qualityStartX.toFixed(1)} ${qualityStartY.toFixed(1)} C ${qualityCtrl1X.toFixed(1)} ${qualityCtrl1Y.toFixed(1)}, ${qualityCtrl2X.toFixed(1)} ${qualityCtrl2Y.toFixed(1)}, ${(qualityX + 2).toFixed(1)} ${qualityY.toFixed(1)}`

    const outletX = tankRight + 1 * scale
    const outletY = tankBottom - 19 * scale
    const pipeMidX = lerp(outletX, responseX, 0.48)
    const pipeCtrl1X = outletX + 18 * scale
    const pipeCtrl1Y = outletY + 8 * scale
    const pipeCtrl2X = pipeMidX - 8 * scale
    const pipeCtrl2Y = responseY + 14 * scale
    const responsePathD = `M ${outletX.toFixed(1)} ${outletY.toFixed(1)} C ${pipeCtrl1X.toFixed(1)} ${pipeCtrl1Y.toFixed(1)}, ${pipeCtrl2X.toFixed(1)} ${pipeCtrl2Y.toFixed(1)}, ${(responseX - 2).toFixed(1)} ${responseY.toFixed(1)}`

    // Outlet glass pipe spans ~62% of the route toward 03 RESPONSE, then transitions cleanly into dotted telemetry flow
    const drainPipeEndX = lerp(outletX, responseX, 0.62)
    const drainPipeEndY = lerp(outletY + 6 * scale, responseY, 0.72)
    const drainPipeD = `M ${outletX.toFixed(1)} ${outletY.toFixed(1)} C ${(outletX + 16 * scale).toFixed(1)} ${(outletY + 4 * scale).toFixed(1)}, ${(drainPipeEndX - 18 * scale).toFixed(1)} ${(drainPipeEndY + 8 * scale).toFixed(1)}, ${drainPipeEndX.toFixed(1)} ${drainPipeEndY.toFixed(1)}`

    // Main RAF animation loop
    useEffect(() => {
        const svgRoot = svgRootRef.current
        if (!svgRoot) return

        const el = (name) => svgRoot.querySelector(`[data-anim="${name}"]`)
        const refs = {
            dropletGroup: el("dropletGroup"),
            supplyNeck: el("supplyNeck"),
            dropTrail: el("dropTrail"),
            fillStream: el("fillStream"),
            waterGroup: el("waterGroup"),
            waterBackWave: el("waterBackWave"),
            waterFrontWave: el("waterFrontWave"),
            waterCrest: el("waterCrest"),
            waterMeniscus: el("waterMeniscus"),
            causticGroup: el("causticGroup"),
            bottomCaustic: el("bottomCaustic"),
            qualityScan: el("qualityScan"),
            splashGroup: el("splashGroup"),
            splashCrown: el("splashCrown"),
            splashDrop0: el("splashDrop0"),
            splashDrop1: el("splashDrop1"),
            splashDrop2: el("splashDrop2"),
            splashDrop3: el("splashDrop3"),
            splashDrop4: el("splashDrop4"),
            ripple0: el("ripple0"),
            ripple1: el("ripple1"),
            ripple2: el("ripple2"),
            fullEffectsGroup: el("fullEffectsGroup"),
            fullRipple: el("fullRipple"),
            overflowFilm: el("overflowFilm"),
            overflowBead: el("overflowBead"),
            valveRing: el("valveRing"),
            drainPipePath: el("drainPipePath"),
            drainStream: el("drainStream"),
            drainFlowOverlay: el("drainFlowOverlay"),
            connSupplyPath: el("connSupplyPath"),
            connQualityPath: el("connQualityPath"),
            connResponsePath: el("connResponsePath"),
            pSupply0: el("pSupply0"),
            pSupply1: el("pSupply1"),
            pQuality0: el("pQuality0"),
            pQuality1: el("pQuality1"),
            pQuality2: el("pQuality2"),
            pResponse0: el("pResponse0"),
            pResponse1: el("pResponse1"),
            pResponse2: el("pResponse2"),
        }

        const applyFrame = (p, elapsedSec, notifyPhase = true) => {
            // 1. Droplet formation, fall & trail
            const impactY = tankInnerBottom - 6 * scale
            let dropY = dropStartY
            let dropScaleX = 1
            let dropScaleY = 1
            let dropOpacity = 0
            let trailOpacity = 0
            let trailLen = 0
            let neckOpacity = 0

            if (p < 0.16) {
                // Supply phase: droplet swells smoothly beneath 01 SUPPLY
                const u = p / 0.16
                const swell = easeOutCubic(u)
                dropScaleX = lerp(0.15, 0.98, swell)
                dropScaleY = lerp(0.15, 1.04 + (0.06 * Math.max(0, u - 0.6)) / 0.4, swell)
                dropY = lerp(supplyY + 6 * scale, dropStartY + 2 * scale, swell)
                dropOpacity = clamp(u * 3.5, 0, 1)
                neckOpacity = clamp(1 - Math.max(0, u - 0.78) / 0.22, 0, 0.85) * clamp(u * 2.5, 0, 1)
            } else if (p < 0.245) {
                // Falling phase: gravity acceleration + elongation + translucent trail
                const u = (p - 0.16) / 0.085
                const grav = Math.pow(u, 2.05)
                dropY = lerp(dropStartY + 2 * scale, impactY, grav)
                const stretch = Math.sin(u * Math.PI * 0.85)
                dropScaleY = 1 + 0.24 * stretch
                dropScaleX = 1 / Math.sqrt(dropScaleY)
                dropOpacity = u > 0.88 ? clamp(1 - (u - 0.88) / 0.12, 0, 1) : 1
                trailOpacity = Math.sin(u * Math.PI) * 0.5
                trailLen = (14 + 46 * u) * scale
            }

            if (refs.dropletGroup) {
                refs.dropletGroup.setAttribute(
                    "transform",
                    `translate(${cx.toFixed(2)}, ${dropY.toFixed(2)}) scale(${(dropScaleX * scale).toFixed(3)}, ${(dropScaleY * scale).toFixed(3)})`
                )
                refs.dropletGroup.setAttribute("opacity", dropOpacity.toFixed(3))
            }

            if (refs.supplyNeck) {
                const neckH = Math.max(2, dropY - supplyY - 12 * scale)
                refs.supplyNeck.setAttribute(
                    "d",
                    `M ${(cx - 5 * scale).toFixed(1)} ${supplyY.toFixed(1)} Q ${cx.toFixed(1)} ${(supplyY + neckH * 0.55).toFixed(1)} ${(cx - 1.5 * scale).toFixed(1)} ${(supplyY + neckH).toFixed(1)} L ${(cx + 1.5 * scale).toFixed(1)} ${(supplyY + neckH).toFixed(1)} Q ${cx.toFixed(1)} ${(supplyY + neckH * 0.55).toFixed(1)} ${(cx + 5 * scale).toFixed(1)} ${supplyY.toFixed(1)} Z`
                )
                refs.supplyNeck.setAttribute("opacity", neckOpacity.toFixed(3))
            }

            if (refs.dropTrail) {
                if (trailOpacity > 0.01) {
                    const topTailY = Math.max(supplyY + 2, dropY - 22 * scale - trailLen)
                    const botTailY = dropY - 10 * scale
                    refs.dropTrail.setAttribute(
                        "d",
                        `M ${cx.toFixed(1)} ${topTailY.toFixed(1)} Q ${(cx - 3.6 * scale).toFixed(1)} ${((topTailY + botTailY) * 0.55).toFixed(1)} ${(cx - 4.2 * scale).toFixed(1)} ${botTailY.toFixed(1)} L ${(cx + 4.2 * scale).toFixed(1)} ${botTailY.toFixed(1)} Q ${(cx + 3.6 * scale).toFixed(1)} ${((topTailY + botTailY) * 0.55).toFixed(1)} ${cx.toFixed(1)} ${topTailY.toFixed(1)} Z`
                    )
                    refs.dropTrail.setAttribute("opacity", trailOpacity.toFixed(3))
                } else {
                    refs.dropTrail.setAttribute("opacity", "0")
                }
            }

            // Secondary gentle supply trickle during filling (0.28 -> 0.54) so rising water feels physically fed
            if (refs.fillStream) {
                if (p >= 0.27 && p <= 0.55) {
                    const u = (p - 0.27) / 0.28
                    const streamFade = Math.sin(u * Math.PI)
                    const streamTop = supplyY + 3 * scale
                    const streamBot = tankInnerBottom - usableWaterH * (0.14 + 0.76 * easeInOutSine(u))
                    refs.fillStream.setAttribute("x1", cx.toFixed(1))
                    refs.fillStream.setAttribute("y1", streamTop.toFixed(1))
                    refs.fillStream.setAttribute("x2", cx.toFixed(1))
                    refs.fillStream.setAttribute("y2", Math.max(streamTop + 10, streamBot).toFixed(1))
                    refs.fillStream.setAttribute("stroke-dashoffset", (-(elapsedSec * 48)).toFixed(1))
                    refs.fillStream.setAttribute("opacity", (streamFade * 0.42).toFixed(3))
                } else {
                    refs.fillStream.setAttribute("opacity", "0")
                }
            }

            // 2. Water level inside tank (0 -> 0.90 -> 0)
            let fillLevel = 0
            if (p >= 0.24 && p < 0.28) {
                const u = (p - 0.24) / 0.04
                fillLevel = lerp(0, 0.14, easeOutCubic(u))
            } else if (p >= 0.28 && p < 0.56) {
                const u = (p - 0.28) / 0.28
                fillLevel = lerp(0.14, 0.9, easeInOutSine(u))
            } else if (p >= 0.56 && p < 0.70) {
                fillLevel = 0.9
            } else if (p >= 0.70 && p < 0.94) {
                const u = (p - 0.70) / 0.24
                fillLevel = lerp(0.9, 0, easeInOutQuad(u))
            }

            const waterY = tankInnerBottom - fillLevel * usableWaterH
            const waveTime = elapsedSec * 3.1
            const impactDt = p >= 0.245 ? (p - 0.245) * (CYCLE_DURATION_MS / 1000) : 99
            const fullDt = p >= 0.56 ? (p - 0.56) * (CYCLE_DURATION_MS / 1000) : 99
            const impactAmp = Math.exp(-impactDt * 2.8) * 4.2 * scale
            const fullRippleAmp = Math.exp(-fullDt * 2.4) * 2.1 * scale
            const drainActive = p >= 0.70 && p <= 0.94 ? Math.sin(((p - 0.70) / 0.24) * Math.PI) : 0
            const baseAmp = fillLevel > 0.01 ? (1.25 + 0.7 * drainActive) * scale : 0
            const amp1 = baseAmp + impactAmp + fullRippleAmp
            const amp2 = amp1 * 0.45
            const tilt = drainActive * 2.2 * scale

            const waterVisible = fillLevel > 0.008
            if (refs.waterGroup) {
                refs.waterGroup.setAttribute("opacity", waterVisible ? clamp(fillLevel * 12, 0.15, 1).toFixed(3) : "0")
            }

            if (waterVisible) {
                const frontWave = buildWavePath(
                    tankInnerLeft - 3,
                    tankInnerRight + 3,
                    waterY,
                    tankInnerBottom + 4,
                    waveTime,
                    amp1,
                    amp2,
                    tilt
                )
                const backWave = buildWavePath(
                    tankInnerLeft - 3,
                    tankInnerRight + 3,
                    waterY + 1.4 * scale,
                    tankInnerBottom + 4,
                    waveTime + 2.1,
                    amp1 * 0.75,
                    amp2 * 0.75,
                    -tilt * 0.4
                )
                if (refs.waterBackWave) refs.waterBackWave.setAttribute("d", backWave.filled)
                if (refs.waterFrontWave) refs.waterFrontWave.setAttribute("d", frontWave.filled)
                if (refs.waterCrest) refs.waterCrest.setAttribute("d", frontWave.crest)

                if (refs.waterMeniscus) {
                    refs.waterMeniscus.setAttribute("cx", cx.toFixed(1))
                    refs.waterMeniscus.setAttribute("cy", waterY.toFixed(1))
                    refs.waterMeniscus.setAttribute("rx", ((tw - 10 * scale) * 0.47).toFixed(1))
                    refs.waterMeniscus.setAttribute("ry", (rimRy * 0.56).toFixed(1))
                }

                // Subtle internal refraction caustic beams swaying gently
                if (refs.causticGroup) {
                    const sway = Math.sin(elapsedSec * 1.45) * 6 * scale
                    refs.causticGroup.setAttribute("transform", `translate(${sway.toFixed(2)}, 0)`)
                    refs.causticGroup.setAttribute("opacity", clamp(fillLevel * 0.9, 0, 0.75).toFixed(3))
                }

                if (refs.bottomCaustic) {
                    refs.bottomCaustic.setAttribute("opacity", (0.28 + 0.14 * Math.sin(elapsedSec * 2.2)).toFixed(3))
                }
            }

            // 3. Impact splash & expanding elliptical ripples (0.245 -> 0.36)
            const splashU = p >= 0.245 && p <= 0.36 ? (p - 0.245) / 0.115 : -1
            if (refs.splashGroup) {
                if (splashU >= 0) {
                    refs.splashGroup.setAttribute("opacity", "1")
                    const splashBaseY = waterY
                    // Crown cup
                    if (refs.splashCrown) {
                        const crownH = Math.sin(clamp(splashU * 1.8, 0, 1) * Math.PI) * 14 * scale
                        const crownW = lerp(8, 22, splashU) * scale
                        const crownOp = splashU < 0.6 ? Math.sin((splashU / 0.6) * Math.PI) * 0.78 : 0
                        refs.splashCrown.setAttribute(
                            "d",
                            `M ${(cx - crownW).toFixed(1)} ${splashBaseY.toFixed(1)} Q ${(cx - crownW * 0.55).toFixed(1)} ${(splashBaseY - crownH).toFixed(1)} ${cx.toFixed(1)} ${(splashBaseY - crownH * 0.45).toFixed(1)} Q ${(cx + crownW * 0.55).toFixed(1)} ${(splashBaseY - crownH).toFixed(1)} ${(cx + crownW).toFixed(1)} ${splashBaseY.toFixed(1)}`
                        )
                        refs.splashCrown.setAttribute("opacity", crownOp.toFixed(3))
                    }

                    // 5 parabolic splash droplets
                    const specs = [
                        { vx: -22, vy: -34 },
                        { vx: -10, vy: -44 },
                        { vx: 2, vy: -48 },
                        { vx: 13, vy: -40 },
                        { vx: 24, vy: -30 },
                    ]
                    specs.forEach((sp, idx) => {
                        const dEl = refs[`splashDrop${idx}`]
                        if (!dEl) return
                        const t = splashU
                        const dx = sp.vx * t * scale
                        const dy = (sp.vy * t + 56 * t * t) * scale
                        const op = t < 0.85 ? Math.sin((t / 0.85) * Math.PI) * 0.9 : 0
                        const r = lerp(2.6, 1.3, t) * scale
                        dEl.setAttribute("cx", (cx + dx).toFixed(1))
                        dEl.setAttribute("cy", (splashBaseY + dy).toFixed(1))
                        dEl.setAttribute("r", r.toFixed(2))
                        dEl.setAttribute("opacity", op.toFixed(3))
                    })

                    // 3 staggered elliptical surface ripples
                    for (let i = 0; i < 3; i++) {
                        const rEl = refs[`ripple${i}`]
                        if (!rEl) continue
                        const ru = clamp((splashU - i * 0.16) / 0.72, 0, 1)
                        if (ru > 0 && ru < 1) {
                            const rxR = lerp(5 * scale, tw * 0.45, easeOutCubic(ru))
                            const ryR = rxR * 0.28
                            rEl.setAttribute("cx", cx.toFixed(1))
                            rEl.setAttribute("cy", splashBaseY.toFixed(1))
                            rEl.setAttribute("rx", rxR.toFixed(1))
                            rEl.setAttribute("ry", ryR.toFixed(1))
                            rEl.setAttribute("opacity", ((1 - ru) * 0.75).toFixed(3))
                        } else {
                            rEl.setAttribute("opacity", "0")
                        }
                    }
                } else {
                    refs.splashGroup.setAttribute("opacity", "0")
                }
            }

            // 4. Full-tank ripple, quality scan & subtle rim overflow (0.56 -> 0.70)
            const fullU = p >= 0.56 && p <= 0.70 ? (p - 0.56) / 0.14 : -1
            if (refs.fullEffectsGroup) {
                if (fullU >= 0) {
                    refs.fullEffectsGroup.setAttribute("opacity", "1")
                    if (refs.fullRipple) {
                        const rProg = clamp(fullU / 0.65, 0, 1)
                        const rxF = lerp(8 * scale, tw * 0.46, easeOutCubic(rProg))
                        refs.fullRipple.setAttribute("cx", cx.toFixed(1))
                        refs.fullRipple.setAttribute("cy", waterY.toFixed(1))
                        refs.fullRipple.setAttribute("rx", rxF.toFixed(1))
                        refs.fullRipple.setAttribute("ry", (rxF * 0.28).toFixed(1))
                        refs.fullRipple.setAttribute("opacity", ((1 - rProg) * 0.85).toFixed(3))
                    }
                    if (refs.overflowFilm) {
                        const ovU = clamp((fullU - 0.08) / 0.72, 0, 1)
                        const ovOp = ovU > 0 && ovU < 1 ? Math.sin(ovU * Math.PI) * 0.72 : 0
                        const spillLen = lerp(4, 28, easeOutCubic(ovU)) * scale
                        const lipX = tankRight - 1.5 * scale
                        const lipY = tankTop + rimRy * 0.65
                        refs.overflowFilm.setAttribute(
                            "d",
                            `M ${(lipX - 4 * scale).toFixed(1)} ${lipY.toFixed(1)} Q ${(lipX + 3.5 * scale).toFixed(1)} ${(lipY + 2 * scale).toFixed(1)} ${(lipX + 2.5 * scale).toFixed(1)} ${(lipY + spillLen).toFixed(1)}`
                        )
                        refs.overflowFilm.setAttribute("opacity", ovOp.toFixed(3))
                    }
                    if (refs.overflowBead) {
                        const bU = clamp((fullU - 0.18) / 0.65, 0, 1)
                        const bOp = bU > 0 && bU < 1 ? Math.sin(bU * Math.PI) * 0.85 : 0
                        refs.overflowBead.setAttribute("cx", (tankRight + 1.2 * scale).toFixed(1))
                        refs.overflowBead.setAttribute("cy", (tankTop + rimRy + lerp(4, 34, bU) * scale).toFixed(1))
                        refs.overflowBead.setAttribute("opacity", bOp.toFixed(3))
                    }
                    if (refs.qualityScan) {
                        const sU = clamp((fullU - 0.15) / 0.7, 0, 1)
                        const scanY = lerp(waterY + 4 * scale, tankInnerBottom - 8 * scale, Math.sin(sU * Math.PI))
                        const scanOp = sU > 0 && sU < 1 ? Math.sin(sU * Math.PI) * 0.6 : 0
                        refs.qualityScan.setAttribute("y1", scanY.toFixed(1))
                        refs.qualityScan.setAttribute("y2", scanY.toFixed(1))
                        refs.qualityScan.setAttribute("opacity", scanOp.toFixed(3))
                    }
                } else {
                    refs.fullEffectsGroup.setAttribute("opacity", "0")
                }
            }

            // 5. Outlet valve & visible drainage water stream (0.70 -> 0.96)
            const drainU = p >= 0.69 && p <= 0.96 ? (p - 0.69) / 0.27 : -1
            if (refs.valveRing) {
                const openAmt =
                    drainU >= 0
                        ? drainU < 0.12
                            ? easeOutCubic(drainU / 0.12)
                            : drainU > 0.88
                              ? 1 - easeInOutSine((drainU - 0.88) / 0.12)
                              : 1
                        : 0
                refs.valveRing.setAttribute("fill", openAmt > 0.25 ? "#45b9bd" : "#c7e1e4")
                refs.valveRing.setAttribute("transform", `translate(0, ${(-openAmt * 4 * scale).toFixed(2)})`)
            }

            if (refs.drainStream && refs.drainPipePath) {
                if (drainU > 0.04) {
                    const totalLen = refs.drainPipePath.getTotalLength()
                    const enter = clamp((drainU - 0.04) / 0.16, 0, 1)
                    const exit = clamp((drainU - 0.82) / 0.18, 0, 1)
                    const visibleStart = exit * totalLen
                    const visibleEnd = enter * totalLen
                    const segLen = Math.max(0, visibleEnd - visibleStart)
                    refs.drainStream.setAttribute("stroke-dasharray", `${segLen.toFixed(1)} ${(totalLen + 10).toFixed(1)}`)
                    refs.drainStream.setAttribute("stroke-dashoffset", (-visibleStart).toFixed(1))
                    refs.drainStream.setAttribute("opacity", (segLen > 1 ? 0.88 : 0).toFixed(3))

                    if (refs.drainFlowOverlay) {
                        refs.drainFlowOverlay.setAttribute("stroke-dashoffset", (-(elapsedSec * 72)).toFixed(1))
                        refs.drainFlowOverlay.setAttribute("opacity", (enter * (1 - exit) * 0.55).toFixed(3))
                    }
                } else {
                    refs.drainStream.setAttribute("opacity", "0")
                    if (refs.drainFlowOverlay) refs.drainFlowOverlay.setAttribute("opacity", "0")
                }
            }

            // 6. Travelling turquoise particles along the three dotted connector paths
            const animateParticles = (pathEl, particleEls, speed, activeBoost, count) => {
                if (!pathEl) return
                const len = pathEl.getTotalLength()
                if (len <= 1) return
                for (let i = 0; i < count; i++) {
                    const dot = particleEls[i]
                    if (!dot) continue
                    const t = (elapsedSec * speed + i / count) % 1
                    const pt = pathEl.getPointAtLength(t * len)
                    const edgeFade = Math.sin(t * Math.PI)
                    const r = (2.1 + activeBoost * 0.7) * scale
                    dot.setAttribute("cx", pt.x.toFixed(1))
                    dot.setAttribute("cy", pt.y.toFixed(1))
                    dot.setAttribute("r", r.toFixed(2))
                    dot.setAttribute("opacity", (edgeFade * (0.45 + 0.48 * activeBoost)).toFixed(3))
                }
            }

            const supplyActive = p < 0.25 || (p >= 0.27 && p <= 0.55) ? 1 : 0.25
            const qualityActive = p >= 0.32 && p <= 0.72 ? 1 : 0.25
            const responseActive = p >= 0.70 && p <= 0.96 ? 1 : 0.25

            animateParticles(
                refs.connSupplyPath,
                [refs.pSupply0, refs.pSupply1],
                supplyActive > 0.5 ? 0.42 : 0.22,
                supplyActive,
                2
            )
            animateParticles(
                refs.connQualityPath,
                [refs.pQuality0, refs.pQuality1, refs.pQuality2],
                qualityActive > 0.5 ? 0.36 : 0.18,
                qualityActive,
                3
            )
            animateParticles(
                refs.connResponsePath,
                [refs.pResponse0, refs.pResponse1, refs.pResponse2],
                responseActive > 0.5 ? 0.45 : 0.19,
                responseActive,
                3
            )

            // Update discrete phase state only on transitions
            if (notifyPhase) {
                const nextPhase = getCyclePhase(p)
                if (nextPhase !== phaseRef.current) {
                    phaseRef.current = nextPhase
                    setPhase(nextPhase)
                }
            }
        }

        if (reducedMotion) {
            // Static serene mid-cycle snapshot (tank ~65% filled, droplet poised beneath 01 SUPPLY)
            applyFrame(0.47, 0.5, false)
            return
        }

        let rafId = 0
        let lastTs = 0
        let simTimeMs = 0
        let isInView = true

        const observer =
            typeof IntersectionObserver !== "undefined"
                ? new IntersectionObserver(
                      (entries) => {
                          isInView = entries[0]?.isIntersecting ?? true
                      },
                      { threshold: 0.05 }
                  )
                : null
        if (observer && containerRef.current) observer.observe(containerRef.current)

        const tick = (ts) => {
            if (!lastTs) lastTs = ts
            const dt = Math.min(ts - lastTs, 64)
            lastTs = ts

            if (isInView && !document.hidden) {
                simTimeMs += dt
                const p = (simTimeMs % CYCLE_DURATION_MS) / CYCLE_DURATION_MS
                applyFrame(p, simTimeMs / 1000, true)
            }
            rafId = window.requestAnimationFrame(tick)
        }

        rafId = window.requestAnimationFrame(tick)
        return () => {
            window.cancelAnimationFrame(rafId)
            if (observer) observer.disconnect()
        }
    }, [
        reducedMotion,
        cx,
        supplyY,
        dropStartY,
        tankInnerBottom,
        tankInnerLeft,
        tankInnerRight,
        tankTop,
        tankRight,
        tw,
        rimRy,
        scale,
        usableWaterH,
    ])

    // Tank glass outline path (rounded bottom, crisp cylindrical vessel)
    const tankGlassD = [
        `M ${tankLeft.toFixed(1)} ${(tankTop + rimRy * 0.45).toFixed(1)}`,
        `L ${tankLeft.toFixed(1)} ${(tankBottom - rx).toFixed(1)}`,
        `Q ${tankLeft.toFixed(1)} ${tankBottom.toFixed(1)} ${(tankLeft + rx).toFixed(1)} ${tankBottom.toFixed(1)}`,
        `L ${(tankRight - rx).toFixed(1)} ${tankBottom.toFixed(1)}`,
        `Q ${tankRight.toFixed(1)} ${tankBottom.toFixed(1)} ${tankRight.toFixed(1)} ${(tankBottom - rx).toFixed(1)}`,
        `L ${tankRight.toFixed(1)} ${(tankTop + rimRy * 0.45).toFixed(1)}`,
    ].join(" ")

    const tankClipD = [
        `M ${tankInnerLeft.toFixed(1)} ${tankInnerTop.toFixed(1)}`,
        `L ${tankInnerLeft.toFixed(1)} ${(tankInnerBottom - rx * 0.88).toFixed(1)}`,
        `Q ${tankInnerLeft.toFixed(1)} ${tankInnerBottom.toFixed(1)} ${(tankInnerLeft + rx * 0.88).toFixed(1)} ${tankInnerBottom.toFixed(1)}`,
        `L ${(tankInnerRight - rx * 0.88).toFixed(1)} ${tankInnerBottom.toFixed(1)}`,
        `Q ${tankInnerRight.toFixed(1)} ${tankInnerBottom.toFixed(1)} ${tankInnerRight.toFixed(1)} ${(tankInnerBottom - rx * 0.88).toFixed(1)}`,
        `L ${tankInnerRight.toFixed(1)} ${tankInnerTop.toFixed(1)}`,
        "Z",
    ].join(" ")

    const activePhase = reducedMotion ? "full" : phase

    const ids = {
        dropGrad: `mn-drop-${uid}`,
        trailGrad: `mn-trail-${uid}`,
        waterFrontGrad: `mn-water-front-${uid}`,
        waterBackGrad: `mn-water-back-${uid}`,
        glassGrad: `mn-glass-${uid}`,
        glassHighlight: `mn-glass-hi-${uid}`,
        causticGrad: `mn-caustic-${uid}`,
        bottomGlow: `mn-bottom-glow-${uid}`,
        pipeStreamGrad: `mn-pipe-stream-${uid}`,
        tankClip: `mn-tank-clip-${uid}`,
    }

    return (
        <div className="water-illustration" ref={containerRef}>
            <div className="water-orbit orbit-one" />
            <div className="water-orbit orbit-two" />

            <svg
                ref={svgRootRef}
                className="water-cycle-svg"
                viewBox={`0 0 ${w} ${h}`}
                preserveAspectRatio="none"
                aria-hidden="true"
            >
                <defs>
                    <linearGradient id={ids.dropGrad} x1="25%" y1="5%" x2="82%" y2="95%">
                        <stop offset="0%" stopColor="#65E2DC" />
                        <stop offset="48%" stopColor="#35BAC2" />
                        <stop offset="100%" stopColor="#146E9D" />
                    </linearGradient>

                    <linearGradient id={ids.trailGrad} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#6AE3DD" stopOpacity="0" />
                        <stop offset="55%" stopColor="#4CC9CA" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#2FA5BC" stopOpacity="0.62" />
                    </linearGradient>

                    <linearGradient id={ids.waterFrontGrad} x1="0%" y1="0%" x2="10%" y2="100%">
                        <stop offset="0%" stopColor="#66E2DC" stopOpacity="0.82" />
                        <stop offset="45%" stopColor="#2FB7C1" stopOpacity="0.86" />
                        <stop offset="100%" stopColor="#146F9C" stopOpacity="0.92" />
                    </linearGradient>

                    <linearGradient id={ids.waterBackGrad} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#3DAFC0" stopOpacity="0.46" />
                        <stop offset="100%" stopColor="#0E567B" stopOpacity="0.58" />
                    </linearGradient>

                    <linearGradient id={ids.glassGrad} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
                        <stop offset="55%" stopColor="#E6F5F6" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#CFEAEC" stopOpacity="0.34" />
                    </linearGradient>

                    <linearGradient id={ids.glassHighlight} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
                        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                    </linearGradient>

                    <linearGradient id={ids.causticGrad} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.26" />
                        <stop offset="60%" stopColor="#A6F5F0" stopOpacity="0.1" />
                        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                    </linearGradient>

                    <radialGradient id={ids.bottomGlow} cx="50%" cy="85%" r="55%">
                        <stop offset="0%" stopColor="#7DF0EA" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#1675A5" stopOpacity="0" />
                    </radialGradient>

                    <linearGradient id={ids.pipeStreamGrad} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#2EAEC0" />
                        <stop offset="65%" stopColor="#52D4D0" />
                        <stop offset="100%" stopColor="#7EE8E3" />
                    </linearGradient>

                    <clipPath id={ids.tankClip}>
                        <path d={tankClipD} />
                    </clipPath>
                </defs>

                {/* Animated dotted network connectors */}
                <g className="network-connectors">
                    <path
                        data-anim="connSupplyPath"
                        d={supplyPathD}
                        fill="none"
                        stroke="#8EC8CD"
                        strokeWidth={1.35 * scale}
                        strokeDasharray={`${2.5 * scale} ${5.2 * scale}`}
                        strokeLinecap="round"
                        opacity="0.75"
                    />
                    <path
                        data-anim="connQualityPath"
                        d={qualityPathD}
                        fill="none"
                        stroke="#8EC8CD"
                        strokeWidth={1.35 * scale}
                        strokeDasharray={`${2.5 * scale} ${5.2 * scale}`}
                        strokeLinecap="round"
                        opacity="0.75"
                    />
                    <path
                        data-anim="connResponsePath"
                        d={responsePathD}
                        fill="none"
                        stroke="#8EC8CD"
                        strokeWidth={1.35 * scale}
                        strokeDasharray={`${2.5 * scale} ${5.2 * scale}`}
                        strokeLinecap="round"
                        opacity="0.75"
                    />

                    {/* Travelling turquoise network particles */}
                    <circle data-anim="pSupply0" r={2.2 * scale} fill="#3BBEC0" opacity="0" />
                    <circle data-anim="pSupply1" r={2.2 * scale} fill="#1E8BA8" opacity="0" />
                    <circle data-anim="pQuality0" r={2.2 * scale} fill="#3BBEC0" opacity="0" />
                    <circle data-anim="pQuality1" r={2.2 * scale} fill="#1E8BA8" opacity="0" />
                    <circle data-anim="pQuality2" r={2.2 * scale} fill="#56D8D4" opacity="0" />
                    <circle data-anim="pResponse0" r={2.2 * scale} fill="#3BBEC0" opacity="0" />
                    <circle data-anim="pResponse1" r={2.2 * scale} fill="#1E8BA8" opacity="0" />
                    <circle data-anim="pResponse2" r={2.2 * scale} fill="#56D8D4" opacity="0" />
                </g>

                {/* Tank soft ambient shadow */}
                <ellipse
                    cx={cx}
                    cy={tankBottom + 7 * scale}
                    rx={tw * 0.44}
                    ry={5.5 * scale}
                    fill="#165C73"
                    opacity="0.1"
                />

                {/* Visible outlet pipe leading from lower-right tank port */}
                <g className="tank-outlet-pipe">
                    <path
                        d={drainPipeD}
                        fill="none"
                        stroke="#BCE0E3"
                        strokeWidth={7 * scale}
                        strokeLinecap="round"
                        opacity="0.7"
                    />
                    <path
                        d={drainPipeD}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={4.6 * scale}
                        strokeLinecap="round"
                        opacity="0.72"
                    />
                    <path
                        data-anim="drainPipePath"
                        d={drainPipeD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={3.5 * scale}
                    />
                    <path
                        data-anim="drainStream"
                        d={drainPipeD}
                        fill="none"
                        stroke={`url(#${ids.pipeStreamGrad})`}
                        strokeWidth={3.4 * scale}
                        strokeLinecap="round"
                        opacity="0"
                    />
                    <path
                        data-anim="drainFlowOverlay"
                        d={drainPipeD}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={1.3 * scale}
                        strokeDasharray={`${5 * scale} ${10 * scale}`}
                        strokeLinecap="round"
                        opacity="0"
                    />
                </g>

                {/* Tank back glass wall & top opening */}
                <ellipse
                    cx={cx}
                    cy={tankTop + rimRy * 0.45}
                    rx={tw * 0.5}
                    ry={rimRy}
                    fill="#E9F6F7"
                    fillOpacity="0.65"
                    stroke="#ABD6DA"
                    strokeWidth={1.2 * scale}
                />
                <path
                    d={tankGlassD}
                    fill={`url(#${ids.glassGrad})`}
                    stroke="#A6D3D8"
                    strokeWidth={1.4 * scale}
                />

                {/* Subtle secondary supply trickle during filling */}
                <line
                    data-anim="fillStream"
                    x1={cx}
                    y1={supplyY}
                    x2={cx}
                    y2={tankTop}
                    stroke="#52D4D0"
                    strokeWidth={1.8 * scale}
                    strokeDasharray={`${6 * scale} ${5 * scale}`}
                    strokeLinecap="round"
                    opacity="0"
                />

                {/* Clipped fluid body inside transparent glass tank */}
                <g data-anim="waterGroup" clipPath={`url(#${ids.tankClip})`} opacity="0">
                    {/* Back wave layer for 3D depth */}
                    <path data-anim="waterBackWave" fill={`url(#${ids.waterBackGrad})`} />

                    {/* Front wave layer */}
                    <path data-anim="waterFrontWave" fill={`url(#${ids.waterFrontGrad})`} />

                    {/* Soft underwater caustic glow */}
                    <ellipse
                        data-anim="bottomCaustic"
                        cx={cx}
                        cy={tankInnerBottom - 6 * scale}
                        rx={tw * 0.42}
                        ry={18 * scale}
                        fill={`url(#${ids.bottomGlow})`}
                    />

                    {/* Diagonal refraction light shafts */}
                    <g data-anim="causticGroup">
                        <polygon
                            points={`${(cx - tw * 0.24).toFixed(1)},${tankTop.toFixed(1)} ${(cx - tw * 0.1).toFixed(1)},${tankTop.toFixed(1)} ${(cx + tw * 0.08).toFixed(1)},${tankBottom.toFixed(1)} ${(cx - tw * 0.08).toFixed(1)},${tankBottom.toFixed(1)}`}
                            fill={`url(#${ids.causticGrad})`}
                        />
                        <polygon
                            points={`${(cx + tw * 0.06).toFixed(1)},${tankTop.toFixed(1)} ${(cx + tw * 0.15).toFixed(1)},${tankTop.toFixed(1)} ${(cx + tw * 0.32).toFixed(1)},${tankBottom.toFixed(1)} ${(cx + tw * 0.21).toFixed(1)},${tankBottom.toFixed(1)}`}
                            fill={`url(#${ids.causticGrad})`}
                        />
                    </g>

                    {/* Surface meniscus & bright specular crest */}
                    <ellipse
                        data-anim="waterMeniscus"
                        cx={cx}
                        cy={tankBottom}
                        rx={tw * 0.44}
                        ry={rimRy * 0.56}
                        fill="#B9F5F2"
                        fillOpacity="0.28"
                    />
                    <path
                        data-anim="waterCrest"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeOpacity="0.78"
                        strokeWidth={1.6 * scale}
                        strokeLinecap="round"
                    />

                    {/* Subtle full-tank quality scan shimmer */}
                    <line
                        data-anim="qualityScan"
                        x1={tankInnerLeft}
                        x2={tankInnerRight}
                        y1={tankTop}
                        y2={tankTop}
                        stroke="#FFFFFF"
                        strokeWidth={2 * scale}
                        strokeOpacity="0.65"
                        opacity="0"
                    />
                </g>

                {/* Splash droplets, crown & expanding surface ripples */}
                <g data-anim="splashGroup" opacity="0">
                    <ellipse
                        data-anim="ripple0"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={1.5 * scale}
                    />
                    <ellipse
                        data-anim="ripple1"
                        fill="none"
                        stroke="#8DF0EB"
                        strokeWidth={1.25 * scale}
                    />
                    <ellipse
                        data-anim="ripple2"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={1.0 * scale}
                    />
                    <path
                        data-anim="splashCrown"
                        fill="none"
                        stroke="#8BEAE5"
                        strokeWidth={1.8 * scale}
                        strokeLinecap="round"
                    />
                    <circle data-anim="splashDrop0" fill="#56D8D3" />
                    <circle data-anim="splashDrop1" fill="#7CE9E3" />
                    <circle data-anim="splashDrop2" fill="#52D4D0" />
                    <circle data-anim="splashDrop3" fill="#7CE9E3" />
                    <circle data-anim="splashDrop4" fill="#3AB4C0" />
                </g>

                {/* Tank full ripple + subtle rim overflow */}
                <g data-anim="fullEffectsGroup" opacity="0">
                    <ellipse
                        data-anim="fullRipple"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={1.6 * scale}
                    />
                    <path
                        data-anim="overflowFilm"
                        fill="none"
                        stroke="#6BE0DA"
                        strokeWidth={2.2 * scale}
                        strokeLinecap="round"
                    />
                    <circle
                        data-anim="overflowBead"
                        r={2 * scale}
                        fill="#7DEBE6"
                    />
                </g>

                {/* Translucent water trail behind falling droplet */}
                <path data-anim="dropTrail" fill={`url(#${ids.trailGrad})`} opacity="0" />

                {/* Subtle meniscus neck under 01 SUPPLY nozzle */}
                <path data-anim="supplyNeck" fill="#45C8CC" opacity="0" />

                {/* Supply orifice cap beneath 01 SUPPLY */}
                <path
                    d={`M ${(cx - 9 * scale).toFixed(1)} ${(supplyY - 0.5).toFixed(1)} Q ${cx.toFixed(1)} ${(supplyY + 5 * scale).toFixed(1)} ${(cx + 9 * scale).toFixed(1)} ${(supplyY - 0.5).toFixed(1)}`}
                    fill="#D2ECEE"
                    stroke="#8AC7CC"
                    strokeWidth={1.1 * scale}
                />

                {/* Large Turquoise Water Droplet */}
                <g data-anim="dropletGroup" opacity="0">
                    <path
                        d="M 0 -22 C -7 -11 -17 1 -17 11 A 17 17 0 0 0 17 11 C 17 1 7 -11 0 -22 Z"
                        fill={`url(#${ids.dropGrad})`}
                    />
                    <path
                        d="M -8.5 11.5 C -7.2 15.8 -4.1 18.2 0.8 18.7"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeOpacity="0.82"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                    />
                    <circle cx="-5.5" cy="4.5" r="1.6" fill="#FFFFFF" fillOpacity="0.55" />
                </g>

                {/* Glass front highlights, measurement ticks & front rim */}
                <g className="tank-glass-front" pointerEvents="none">
                    {/* Left glass specular reflection */}
                    <path
                        d={`M ${(tankLeft + 5 * scale).toFixed(1)} ${(tankTop + rimRy + 6 * scale).toFixed(1)} L ${(tankLeft + 5 * scale).toFixed(1)} ${(tankBottom - rx * 0.95).toFixed(1)} Q ${(tankLeft + 5 * scale).toFixed(1)} ${(tankBottom - 7 * scale).toFixed(1)} ${(tankLeft + 14 * scale).toFixed(1)} ${(tankBottom - 6 * scale).toFixed(1)}`}
                        fill="none"
                        stroke={`url(#${ids.glassHighlight})`}
                        strokeWidth={4.5 * scale}
                        strokeLinecap="round"
                    />
                    {/* Right thin glass rim reflection */}
                    <line
                        x1={tankRight - 4 * scale}
                        y1={tankTop + rimRy + 8 * scale}
                        x2={tankRight - 4 * scale}
                        y2={tankBottom - rx}
                        stroke="#FFFFFF"
                        strokeOpacity="0.48"
                        strokeWidth={1.6 * scale}
                        strokeLinecap="round"
                    />

                    {/* Subtle smart-dashboard capacity graduation marks */}
                    {[0.25, 0.5, 0.75, 0.9].map((mark, idx) => {
                        const my = tankInnerBottom - mark * usableWaterH
                        const tickW = idx === 3 ? 8 * scale : 5 * scale
                        return (
                            <line
                                key={mark}
                                x1={tankLeft + 4 * scale}
                                y1={my}
                                x2={tankLeft + 4 * scale + tickW}
                                y2={my}
                                stroke="#7CB4BC"
                                strokeOpacity={idx === 3 ? "0.65" : "0.42"}
                                strokeWidth={1 * scale}
                                strokeLinecap="round"
                            />
                        )
                    })}

                    {/* Front rim arc so falling droplet visually enters inside the opening */}
                    <path
                        d={`M ${tankLeft.toFixed(1)} ${(tankTop + rimRy * 0.45).toFixed(1)} A ${(tw * 0.5).toFixed(1)} ${rimRy.toFixed(1)} 0 0 0 ${tankRight.toFixed(1)} ${(tankTop + rimRy * 0.45).toFixed(1)}`}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeOpacity="0.88"
                        strokeWidth={1.6 * scale}
                    />
                    <path
                        d={`M ${tankLeft.toFixed(1)} ${(tankTop + rimRy * 0.45).toFixed(1)} A ${(tw * 0.5).toFixed(1)} ${rimRy.toFixed(1)} 0 0 0 ${tankRight.toFixed(1)} ${(tankTop + rimRy * 0.45).toFixed(1)}`}
                        fill="none"
                        stroke="#A8D4D9"
                        strokeOpacity="0.7"
                        strokeWidth={0.9 * scale}
                    />

                    {/* Minimalist outlet valve housing */}
                    <rect
                        x={tankRight - 2.5 * scale}
                        y={outletY - 5 * scale}
                        width={7 * scale}
                        height={10 * scale}
                        rx={2 * scale}
                        fill="#EAF6F7"
                        stroke="#8FC5CA"
                        strokeWidth={1.1 * scale}
                    />
                    <circle
                        data-anim="valveRing"
                        cx={tankRight + 1 * scale}
                        cy={outletY}
                        r={2.2 * scale}
                        fill="#C7E1E4"
                    />
                </g>
            </svg>

            {/* Three thematic network cards */}
            <div
                ref={topNodeRef}
                className={`art-node node-top ${activePhase === "supply" || activePhase === "fall" ? "is-active" : ""}`}
            >
                <div className="node-head">
                    <span>01</span>
                    <em className={`node-pulse ${activePhase === "supply" || activePhase === "fall" ? "on" : ""}`} />
                </div>
                <strong>SUPPLY</strong>
                <small>Ward visibility</small>
            </div>

            <div
                ref={leftNodeRef}
                className={`art-node node-left ${activePhase === "fill" || activePhase === "full" ? "is-active" : ""}`}
            >
                <div className="node-head">
                    <span>02</span>
                    <span className={`quality-check-badge ${activePhase === "full" ? "is-verified" : ""}`}>
                        ✓ OK
                    </span>
                </div>
                <strong>QUALITY</strong>
                <small>Water readings</small>
            </div>

            <div
                ref={rightNodeRef}
                className={`art-node node-right ${activePhase === "drain" ? "is-active" : ""}`}
            >
                <div className="node-head">
                    <span>03</span>
                    <em className={`node-pulse ${activePhase === "drain" ? "on" : ""}`} />
                </div>
                <strong>RESPONSE</strong>
                <small>Grievance tracking</small>
            </div>
        </div>
    )
}

export default WaterSupplyCycle
