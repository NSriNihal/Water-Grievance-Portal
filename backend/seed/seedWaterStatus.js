import WaterStatus from "../models/waterStatusModel.js"

export async function seedWaterStatus(wardsByCode) {
    const now = Date.now()
    const specs = [
        {
            wardId: "W01",
            demoKey: "demo-status-W01",
            sensorId: "SIM-ESP32-W01",
            flowLpm: 18.4,
            tdsPpm: 245,
            supplyStatus: "Normal",
            qualityStatus: "Normal",
            updatedAt: new Date(now - 10 * 60 * 1000)
        },
        {
            wardId: "W02",
            demoKey: "demo-status-W02",
            sensorId: "SIM-ESP32-W02",
            flowLpm: 14.2,
            tdsPpm: 685,
            supplyStatus: "Normal",
            qualityStatus: "Needs Review",
            updatedAt: new Date(now - 8 * 60 * 1000)
        },
        {
            wardId: "W03",
            demoKey: "demo-status-W03",
            sensorId: "SIM-ESP32-W03",
            flowLpm: 0,
            tdsPpm: 310,
            supplyStatus: "Disrupted",
            qualityStatus: "Normal",
            updatedAt: new Date(now - 15 * 60 * 1000)
        },
        {
            wardId: "W04",
            demoKey: "demo-status-W04",
            sensorId: "SIM-ESP32-W04",
            flowLpm: 11.5,
            tdsPpm: 420,
            supplyStatus: "Normal",
            qualityStatus: "Normal",
            updatedAt: new Date(now - 3 * 60 * 60 * 1000) // Stale (> 60 min)
        },
        {
            wardId: "W05",
            demoKey: "demo-status-W05",
            sensorId: "SIM-ESP32-W05",
            flowLpm: 16.0,
            tdsPpm: 275,
            supplyStatus: "Normal",
            qualityStatus: "Normal",
            updatedAt: new Date(now - 20 * 60 * 1000)
        }
    ]

    let upserted = 0
    let skippedLive = 0

    for (const item of specs) {
        const ward = wardsByCode[item.wardId]
        if (!ward) continue

        const existing = await WaterStatus.findOne({ ward: ward._id })
        if (existing && existing.source === "esp32" && existing.isSimulated === false) {
            skippedLive += 1
            continue
        }

        if (!existing) {
            await WaterStatus.create({
                ward: ward._id,
                supplyStatus: item.supplyStatus,
                qualityStatus: item.qualityStatus,
                flowLpm: item.flowLpm,
                tdsPpm: item.tdsPpm,
                source: "simulated",
                isSimulated: true,
                sensorId: item.sensorId,
                isDemo: true,
                demoKey: item.demoKey,
                updatedAt: item.updatedAt
            })
            upserted += 1
        }
    }

    console.log(`[Seed:WaterStatus] created=${upserted}, preservedLive=${skippedLive}`)
}
