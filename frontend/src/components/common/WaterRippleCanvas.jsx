import { useEffect, useRef } from "react"

/**
 * Full-viewport interactive water surface overlay.
 *
 * Remains completely invisible and idle (0% animation overhead) until the user
 * moves the pointer or drags on touch. Simulates a thin transparent water layer
 * using a 2D isotropic damped wave heightfield with normal-mapped refraction,
 * directional fluid displacement wakes, and a capped pool of tiny translucent
 * droplets aligned with the MANA NEERU color palette.
 */
function WaterRippleCanvas() {
    const canvasRef = useRef(null)

    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas || typeof window === "undefined") return

        const ctx = canvas.getContext("2d", { alpha: true })
        if (!ctx) return

        const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
        let reducedMotion = reducedMotionQuery.matches

        const offscreen = document.createElement("canvas")
        const offCtx = offscreen.getContext("2d")
        if (!offCtx) return

        // Viewport and simulation state
        let width = window.innerWidth
        let height = window.innerHeight
        let dpr = Math.min(window.devicePixelRatio || 1, 2)
        let cellSize = 6
        let cols = 0
        let rows = 0
        let prev = new Float32Array(0)
        let curr = new Float32Array(0)
        let next = new Float32Array(0)
        let imgData = null
        let pixelBytes = null

        // Pre-allocate small pools to avoid GC churn
        const MAX_DROPLETS = 36
        const MAX_WAKES = 22
        const droplets = []
        const wakes = []

        // Animation & pointer tracking
        let rafId = 0
        let isRunning = false
        let lastFrameTime = 0
        let physicsAccumulator = 0
        const FIXED_STEP = 1 / 60

        let lastPointer = null // { x, y, time }
        let lastWakeTime = 0
        let lastDropTime = 0
        let cursorMotion = { x: 0, y: 0, vx: 0, vy: 0, energy: 0 }
        let hasActiveWaves = false

        // Palette RGB tuples (MANA NEERU: #123344, #168B91, #4CCFC5, #EAF7F5, #FFFFFF)
        const NAVY = [18, 51, 68]
        const TEAL = [22, 139, 145]
        const AQUA = [76, 207, 197]
        const LIGHT_AQUA = [234, 247, 245]
        const WHITE = [255, 255, 255]

        const clamp = (v, min, max) => (v < min ? min : v > max ? max : v)
        const lerp = (a, b, t) => a + (b - a) * t

        const setupDimensions = () => {
            width = Math.max(1, window.innerWidth)
            height = Math.max(1, window.innerHeight)
            dpr = Math.min(window.devicePixelRatio || 1, 2)

            canvas.width = Math.round(width * dpr)
            canvas.height = Math.round(height * dpr)
            canvas.style.width = `${width}px`
            canvas.style.height = `${height}px`
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

            // Cap simulation grid around ~52k cells for smooth 60fps across all viewports
            const targetCells = 52000
            cellSize = Math.max(5, Math.ceil(Math.sqrt((width * height) / targetCells)))
            cols = Math.max(24, Math.ceil(width / cellSize) + 2)
            rows = Math.max(24, Math.ceil(height / cellSize) + 2)

            const total = cols * rows
            prev = new Float32Array(total)
            curr = new Float32Array(total)
            next = new Float32Array(total)

            offscreen.width = cols
            offscreen.height = rows
            imgData = offCtx.createImageData(cols, rows)
            pixelBytes = imgData.data

            droplets.length = 0
            wakes.length = 0
            cursorMotion.energy = 0
            hasActiveWaves = false
            ctx.clearRect(0, 0, width, height)
        }

        const clearAll = () => {
            prev.fill(0)
            curr.fill(0)
            next.fill(0)
            droplets.length = 0
            wakes.length = 0
            cursorMotion.energy = 0
            hasActiveWaves = false
            lastPointer = null
            ctx.clearRect(0, 0, width, height)
            if (rafId) {
                cancelAnimationFrame(rafId)
                rafId = 0
            }
            isRunning = false
        }

        /**
         * Injects a smooth band-limited wave displacement into the heightfield.
         * Uses a gentle negative core with an outer displaced crest to mimic
         * surface water parting around a moving fingertip.
         */
        const injectImpulse = (px, py, strength) => {
            const gx = px / cellSize + 1
            const gy = py / cellSize + 1
            const radius = 3.4
            const minX = Math.max(2, Math.floor(gx - radius))
            const maxX = Math.min(cols - 3, Math.ceil(gx + radius))
            const minY = Math.max(2, Math.floor(gy - radius))
            const maxY = Math.min(rows - 3, Math.ceil(gy + radius))

            for (let y = minY; y <= maxY; y++) {
                const dy = y - gy
                const rowOffset = y * cols
                for (let x = minX; x <= maxX; x++) {
                    const dx = x - gx
                    const dist = Math.hypot(dx, dy)
                    if (dist >= radius) continue

                    const u = dist / radius
                    // Smooth raised-cosine bell with slight outer crest ring
                    const core = Math.cos(u * Math.PI * 0.5)
                    const ring = Math.cos((u - 0.52) * Math.PI) * 0.34
                    const profile = -(core * core) + (u > 0.25 ? Math.max(0, ring) : 0)

                    const idx = rowOffset + x
                    curr[idx] = clamp(curr[idx] + profile * strength, -2.6, 2.6)
                    prev[idx] = clamp(prev[idx] + profile * strength * 0.35, -2.6, 2.6)
                }
            }
            hasActiveWaves = true
        }

        const spawnWake = (x, y, dirX, dirY, speed) => {
            const now = performance.now()
            if (now - lastWakeTime < 26) return
            lastWakeTime = now

            const norm = clamp(speed / 28, 0.2, 1)
            const perpX = -dirY
            const perpY = dirX

            for (const side of [-1, 1]) {
                if (wakes.length >= MAX_WAKES) wakes.shift()
                const angle = Math.atan2(dirY, dirX) + side * (Math.PI * 0.52 + (Math.random() - 0.5) * 0.24)
                wakes.push({
                    x: x - dirX * 5 + perpX * side * (5 + Math.random() * 4),
                    y: y - dirY * 5 + perpY * side * (5 + Math.random() * 4),
                    vx: (perpX * side * 0.85 + dirX * 0.25) * (0.65 + norm * 1.15),
                    vy: (perpY * side * 0.85 + dirY * 0.25) * (0.65 + norm * 1.15),
                    angle,
                    span: 0.72 + Math.random() * 0.45,
                    radius: 12 + Math.random() * 9,
                    growth: 16 + norm * 20,
                    age: 0,
                    maxAge: 0.46 + Math.random() * 0.22,
                    alpha: (0.09 + norm * 0.09) * (0.85 + Math.random() * 0.3),
                    width: 1.0 + norm * 0.7
                })
            }
        }

        const spawnDroplets = (x, y, dirX, dirY, speed) => {
            const now = performance.now()
            if (now - lastDropTime < 34) return
            lastDropTime = now

            const norm = clamp(speed / 32, 0.15, 1)
            const count = norm > 0.6 ? 2 : 1
            const baseAngle = Math.atan2(dirY, dirX)

            for (let i = 0; i < count; i++) {
                if (droplets.length >= MAX_DROPLETS) droplets.shift()
                const side = Math.random() < 0.5 ? -1 : 1
                // Scatter naturally outward to the sides of the cursor path
                const scatterAngle = baseAngle + side * (0.65 + Math.random() * 1.45)
                const cosA = Math.cos(scatterAngle)
                const sinA = Math.sin(scatterAngle)
                const offset = 6 + Math.random() * 10
                const launchSpeed = (0.7 + Math.random() * 1.3) * (0.65 + norm * 1.1)

                const paletteChoice = Math.random()
                const color =
                    paletteChoice < 0.52 ? AQUA : paletteChoice < 0.82 ? TEAL : LIGHT_AQUA

                droplets.push({
                    x: x + cosA * offset,
                    y: y + sinA * offset,
                    vx: cosA * launchSpeed + dirX * 0.25,
                    vy: sinA * launchSpeed + dirY * 0.25,
                    spin: (Math.random() - 0.5) * 0.6,
                    radius: 1.15 + Math.random() * 1.75,
                    age: 0,
                    maxAge: 0.52 + Math.random() * 0.42,
                    alpha: 0.22 + norm * 0.22,
                    color
                })
            }
        }

        const handlePointerMove = (x, y) => {
            if (reducedMotion) return
            const now = performance.now()

            if (!lastPointer) {
                lastPointer = { x, y, time: now }
                injectImpulse(x, y, 0.26)
                cursorMotion.x = x
                cursorMotion.y = y
                cursorMotion.energy = 0.25
                ensureRunning()
                return
            }

            const dx = x - lastPointer.x
            const dy = y - lastPointer.y
            const dist = Math.hypot(dx, dy)
            const dt = now - lastPointer.time

            // Ignore sudden jumps (e.g. re-entering viewport from another edge)
            if (dist < 1.2) return
            if (dist > 260 || dt > 140) {
                lastPointer = { x, y, time: now }
                injectImpulse(x, y, 0.24)
                ensureRunning()
                return
            }

            const dirX = dx / dist
            const dirY = dy / dist
            const speed = clamp(dist / Math.max(dt / 16.67, 0.35), 0, 48)
            const normSpeed = clamp(speed / 28, 0.12, 1)

            // Interpolate along movement path for continuous fluid wake
            const stepSpacing = 11
            const steps = Math.min(10, Math.max(1, Math.ceil(dist / stepSpacing)))
            const strength = (0.16 + normSpeed * 0.34) / Math.sqrt(steps)

            for (let i = 1; i <= steps; i++) {
                const t = i / steps
                injectImpulse(lastPointer.x + dx * t, lastPointer.y + dy * t, strength)
            }

            cursorMotion.x = x
            cursorMotion.y = y
            cursorMotion.vx = dirX * speed
            cursorMotion.vy = dirY * speed
            cursorMotion.energy = clamp(cursorMotion.energy + normSpeed * 0.45, 0, 1)

            if (speed > 1.4) {
                spawnWake(x, y, dirX, dirY, speed)
            }
            if (speed > 2.6) {
                spawnDroplets(x, y, dirX, dirY, speed)
            }

            lastPointer = { x, y, time: now }
            ensureRunning()
        }

        const stepWaveField = () => {
            const k = 0.74
            const damping = 0.966
            const c0 = 2 - 2 * k
            const c1 = 2 * k
            let maxAbs = 0

            for (let y = 1; y < rows - 1; y++) {
                const row = y * cols
                const rowUp = row - cols
                const rowDown = row + cols
                for (let x = 1; x < cols - 1; x++) {
                    const idx = row + x
                    // 8-neighbor isotropic stencil keeps ripples circular instead of diamond-shaped
                    const avg =
                        (curr[idx - 1] + curr[idx + 1] + curr[rowUp + x] + curr[rowDown + x]) * 0.2 +
                        (curr[rowUp + x - 1] + curr[rowUp + x + 1] + curr[rowDown + x - 1] + curr[rowDown + x + 1]) * 0.05

                    let val = (curr[idx] * c0 + avg * c1 - prev[idx]) * damping
                    // Snap tiny numerical tail to exact zero so calm water is 100% invisible
                    if (val > -0.00045 && val < 0.00045) val = 0
                    next[idx] = val

                    const absVal = val < 0 ? -val : val
                    if (absVal > maxAbs) maxAbs = absVal
                }
            }

            // Rotate buffers without allocation
            const tmp = prev
            prev = curr
            curr = next
            next = tmp

            hasActiveWaves = maxAbs > 0.0012
            if (!hasActiveWaves) {
                prev.fill(0)
                curr.fill(0)
                next.fill(0)
            }
        }

        const renderWaveField = () => {
            if (!hasActiveWaves) return
            pixelBytes.fill(0)

            // Top-left directional illumination for crisp specular/refractive relief
            const lightX = -0.68
            const lightY = -0.73

            for (let y = 1; y < rows - 1; y++) {
                const row = y * cols
                const rowUp = row - cols
                const rowDown = row + cols
                for (let x = 1; x < cols - 1; x++) {
                    const idx = row + x
                    const dx = curr[idx + 1] - curr[idx - 1]
                    const dy = curr[rowDown + x] - curr[rowUp + x]
                    const grad = Math.hypot(dx, dy)
                    if (grad < 0.004) continue

                    const dot = dx * lightX + dy * lightY
                    let r, g, b, a

                    if (dot >= 0) {
                        // Specular / caustic crest: Aqua (#4CCFC5) -> Light Aqua (#EAF7F5) -> White
                        const intensity = clamp(dot * 1.45 + grad * 0.35, 0, 1)
                        if (intensity < 0.55) {
                            const t = intensity / 0.55
                            r = lerp(AQUA[0], LIGHT_AQUA[0], t)
                            g = lerp(AQUA[1], LIGHT_AQUA[1], t)
                            b = lerp(AQUA[2], LIGHT_AQUA[2], t)
                        } else {
                            const t = (intensity - 0.55) / 0.45
                            r = lerp(LIGHT_AQUA[0], WHITE[0], t)
                            g = lerp(LIGHT_AQUA[1], WHITE[1], t)
                            b = lerp(LIGHT_AQUA[2], WHITE[2], t)
                        }
                        a = clamp(Math.round(intensity * 78), 0, 82)
                    } else {
                        // Refractive trough: Teal (#168B91) -> Deep Navy (#123344)
                        const intensity = clamp(-dot * 1.3 + grad * 0.25, 0, 1)
                        const t = clamp(intensity * 0.75, 0, 1)
                        r = lerp(TEAL[0], NAVY[0], t)
                        g = lerp(TEAL[1], NAVY[1], t)
                        b = lerp(TEAL[2], NAVY[2], t)
                        a = clamp(Math.round(intensity * 54), 0, 56)
                    }

                    const p = idx * 4
                    pixelBytes[p] = r
                    pixelBytes[p + 1] = g
                    pixelBytes[p + 2] = b
                    pixelBytes[p + 3] = a
                }
            }

            offCtx.putImageData(imgData, 0, 0)
            ctx.save()
            ctx.imageSmoothingEnabled = true
            ctx.imageSmoothingQuality = "high"
            ctx.drawImage(offscreen, 0, 0, width, height)
            ctx.restore()
        }

        const updateAndRenderVectors = (dt) => {
            const dt60 = dt * 60

            // 1. Subtle refractive surface-tension sheen around moving cursor (fades immediately when still)
            if (cursorMotion.energy > 0.01) {
                cursorMotion.energy *= Math.pow(0.84, dt60)
                if (cursorMotion.energy < 0.01) cursorMotion.energy = 0

                if (cursorMotion.energy > 0.015) {
                    const lensRadius = 38 + cursorMotion.energy * 18
                    const lagX = cursorMotion.x - cursorMotion.vx * 0.45
                    const lagY = cursorMotion.y - cursorMotion.vy * 0.45
                    const grad = ctx.createRadialGradient(lagX, lagY, 2, lagX, lagY, lensRadius)
                    const peakAlpha = cursorMotion.energy * 0.085
                    grad.addColorStop(0, `rgba(234, 247, 245, ${(peakAlpha * 0.4).toFixed(4)})`)
                    grad.addColorStop(0.55, `rgba(76, 207, 197, ${peakAlpha.toFixed(4)})`)
                    grad.addColorStop(0.82, `rgba(22, 139, 145, ${(peakAlpha * 0.45).toFixed(4)})`)
                    grad.addColorStop(1, "rgba(76, 207, 197, 0)")

                    ctx.fillStyle = grad
                    ctx.beginPath()
                    ctx.arc(lagX, lagY, lensRadius, 0, Math.PI * 2)
                    ctx.fill()
                }
            }

            // 2. Fluid displacement wake arcs
            for (let i = wakes.length - 1; i >= 0; i--) {
                const w = wakes[i]
                w.age += dt
                if (w.age >= w.maxAge) {
                    wakes.splice(i, 1)
                    continue
                }

                const t = w.age / w.maxAge
                const drag = Math.pow(0.93, dt60)
                w.vx *= drag
                w.vy *= drag
                w.x += w.vx * dt60
                w.y += w.vy * dt60
                w.radius += w.growth * dt

                // Smooth rise and cubic fade
                const fadeIn = Math.min(1, t * 4.5)
                const fadeOut = Math.pow(1 - t, 2.2)
                const alpha = w.alpha * fadeIn * fadeOut
                if (alpha < 0.004) continue

                const startA = w.angle - w.span * 0.5
                const endA = w.angle + w.span * 0.5
                const x1 = w.x + Math.cos(startA) * w.radius
                const y1 = w.y + Math.sin(startA) * w.radius
                const x2 = w.x + Math.cos(endA) * w.radius
                const y2 = w.y + Math.sin(endA) * w.radius

                const strokeGrad = ctx.createLinearGradient(x1, y1, x2, y2)
                strokeGrad.addColorStop(0, "rgba(76, 207, 197, 0)")
                strokeGrad.addColorStop(0.35, `rgba(76, 207, 197, ${alpha.toFixed(4)})`)
                strokeGrad.addColorStop(0.55, `rgba(234, 247, 245, ${(alpha * 1.15).toFixed(4)})`)
                strokeGrad.addColorStop(0.75, `rgba(22, 139, 145, ${(alpha * 0.85).toFixed(4)})`)
                strokeGrad.addColorStop(1, "rgba(22, 139, 145, 0)")

                ctx.strokeStyle = strokeGrad
                ctx.lineWidth = w.width * (1 - t * 0.35)
                ctx.lineCap = "round"
                ctx.beginPath()
                ctx.arc(w.x, w.y, w.radius, startA, endA)
                ctx.stroke()
            }

            // 3. Tiny translucent scattered water droplets
            for (let i = droplets.length - 1; i >= 0; i--) {
                const d = droplets[i]
                d.age += dt
                if (d.age >= d.maxAge) {
                    droplets.splice(i, 1)
                    continue
                }

                const t = d.age / d.maxAge
                const drag = Math.pow(0.915, dt60)
                // Gentle hydrodynamic curl drift
                const curlX = -d.vy * d.spin * dt
                const curlY = d.vx * d.spin * dt
                d.vx = d.vx * drag + curlX
                d.vy = d.vy * drag + curlY
                d.x += d.vx * dt60
                d.y += d.vy * dt60

                const fadeIn = Math.min(1, t * 5)
                const fadeOut = Math.pow(1 - t, 2)
                const alpha = d.alpha * fadeIn * fadeOut
                if (alpha < 0.005) continue

                const speed = Math.hypot(d.vx, d.vy)
                const stretch = 1 + clamp(speed * 0.22, 0, 0.75)
                const angle = Math.atan2(d.vy, d.vx)
                const r = d.radius * (1 - t * 0.2)

                ctx.save()
                ctx.translate(d.x, d.y)
                ctx.rotate(angle)

                // Translucent droplet fill
                ctx.fillStyle = `rgba(${d.color[0]}, ${d.color[1]}, ${d.color[2]}, ${alpha.toFixed(4)})`
                ctx.beginPath()
                ctx.ellipse(0, 0, r * stretch, r / Math.sqrt(stretch), 0, 0, Math.PI * 2)
                ctx.fill()

                // Delicate surface-tension meniscus rim
                ctx.strokeStyle = `rgba(22, 139, 145, ${(alpha * 0.55).toFixed(4)})`
                ctx.lineWidth = 0.6
                ctx.stroke()

                // Pinpoint specular highlight
                ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.65, alpha * 1.4).toFixed(4)})`
                ctx.beginPath()
                ctx.arc(-r * 0.28, -r * 0.25, Math.max(0.45, r * 0.28), 0, Math.PI * 2)
                ctx.fill()

                ctx.restore()
            }
        }

        const tick = (now) => {
            if (!lastFrameTime) lastFrameTime = now
            const dt = Math.min(0.034, Math.max(0.001, (now - lastFrameTime) / 1000))
            lastFrameTime = now

            physicsAccumulator += dt
            let substeps = 0
            while (physicsAccumulator >= FIXED_STEP && substeps < 2) {
                if (hasActiveWaves) {
                    stepWaveField()
                }
                physicsAccumulator -= FIXED_STEP
                substeps++
            }
            if (physicsAccumulator > FIXED_STEP) physicsAccumulator = 0

            ctx.clearRect(0, 0, width, height)
            renderWaveField()
            updateAndRenderVectors(dt)

            const stillActive =
                hasActiveWaves ||
                droplets.length > 0 ||
                wakes.length > 0 ||
                cursorMotion.energy > 0.01

            if (stillActive && !reducedMotion) {
                rafId = requestAnimationFrame(tick)
            } else {
                // Return completely to calm, zero-cost idle state
                ctx.clearRect(0, 0, width, height)
                rafId = 0
                isRunning = false
                lastFrameTime = 0
                physicsAccumulator = 0
            }
        }

        const ensureRunning = () => {
            if (isRunning || reducedMotion) return
            isRunning = true
            lastFrameTime = 0
            physicsAccumulator = 0
            rafId = requestAnimationFrame(tick)
        }

        const onPointerMove = (e) => {
            if (e.pointerType === "touch") return
            handlePointerMove(e.clientX, e.clientY)
        }

        const onTouchStart = (e) => {
            if (reducedMotion || e.touches.length !== 1) return
            const touch = e.touches[0]
            lastPointer = { x: touch.clientX, y: touch.clientY, time: performance.now() }
            injectImpulse(touch.clientX, touch.clientY, 0.22)
            ensureRunning()
        }

        const onTouchMove = (e) => {
            if (reducedMotion || e.touches.length !== 1) return
            const touch = e.touches[0]
            handlePointerMove(touch.clientX, touch.clientY)
        }

        const onPointerLeave = () => {
            lastPointer = null
        }

        const onResize = () => {
            setupDimensions()
        }

        const onVisibilityChange = () => {
            if (document.hidden) {
                clearAll()
            }
        }

        const onReducedMotionChange = (e) => {
            reducedMotion = e.matches
            if (reducedMotion) {
                clearAll()
            }
        }

        setupDimensions()

        window.addEventListener("pointermove", onPointerMove, { passive: true })
        window.addEventListener("touchstart", onTouchStart, { passive: true })
        window.addEventListener("touchmove", onTouchMove, { passive: true })
        document.addEventListener("mouseleave", onPointerLeave, { passive: true })
        window.addEventListener("blur", onPointerLeave, { passive: true })
        window.addEventListener("resize", onResize, { passive: true })
        document.addEventListener("visibilitychange", onVisibilityChange)
        reducedMotionQuery.addEventListener("change", onReducedMotionChange)

        return () => {
            clearAll()
            window.removeEventListener("pointermove", onPointerMove)
            window.removeEventListener("touchstart", onTouchStart)
            window.removeEventListener("touchmove", onTouchMove)
            document.removeEventListener("mouseleave", onPointerLeave)
            window.removeEventListener("blur", onPointerLeave)
            window.removeEventListener("resize", onResize)
            document.removeEventListener("visibilitychange", onVisibilityChange)
            reducedMotionQuery.removeEventListener("change", onReducedMotionChange)
        }
    }, [])

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            style={{
                position: "fixed",
                inset: 0,
                width: "100%",
                height: "100%",
                pointerEvents: "none",
                zIndex: 50
            }}
        />
    )
}

export default WaterRippleCanvas
